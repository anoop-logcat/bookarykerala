
CREATE OR REPLACE FUNCTION public.rentals_sync_book_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Mark book rented only when delivered
  IF TG_OP = 'UPDATE'
     AND NEW.tracking_status = 'delivered'
     AND (OLD.tracking_status IS DISTINCT FROM 'delivered')
     AND NEW.returned_at IS NULL THEN
    UPDATE public.books
       SET availability = 'rented'
     WHERE id = NEW.book_id AND COALESCE(availability,'available') <> 'out_of_stock';
  END IF;

  -- On return, restore availability (unless permanently out_of_stock)
  IF TG_OP = 'UPDATE'
     AND NEW.returned_at IS NOT NULL
     AND OLD.returned_at IS NULL THEN
    UPDATE public.books
       SET availability = 'available'
     WHERE id = NEW.book_id AND COALESCE(availability,'available') <> 'out_of_stock';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rentals_sync_book_availability ON public.rentals;
CREATE TRIGGER trg_rentals_sync_book_availability
AFTER UPDATE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.rentals_sync_book_availability();

-- Fanout a distinct notification to staff on new rental requests
CREATE OR REPLACE FUNCTION public.notify_staff_new_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE bmeta record; requester text;
BEGIN
  IF NEW.tracking_status = 'reserved' THEN
    RETURN NEW;
  END IF;
  SELECT title, library_id INTO bmeta FROM public.books WHERE id = NEW.book_id;
  requester := public._actor_name(NEW.user_id);
  PERFORM public._fanout_staff_notify(
    bmeta.library_id,
    'rental_request',
    'New book request: ' || COALESCE(bmeta.title,'book'),
    requester || ' requested "' || COALESCE(bmeta.title,'book') || '". Confirm and mark as delivered when handed over.',
    NEW.book_id,
    '/admin'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_staff_new_request ON public.rentals;
CREATE TRIGGER trg_notify_staff_new_request
AFTER INSERT ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.notify_staff_new_request();

-- Reconcile existing rows: any book with an active delivered rental → rented
UPDATE public.books b SET availability = 'rented'
WHERE COALESCE(availability,'available') <> 'out_of_stock'
  AND EXISTS (
    SELECT 1 FROM public.rentals r
    WHERE r.book_id = b.id AND r.returned_at IS NULL AND r.tracking_status = 'delivered'
  );

-- Any book currently marked 'rented' with no delivered active rental → available
UPDATE public.books b SET availability = 'available'
WHERE availability = 'rented'
  AND NOT EXISTS (
    SELECT 1 FROM public.rentals r
    WHERE r.book_id = b.id AND r.returned_at IS NULL AND r.tracking_status = 'delivered'
  );
