
ALTER TABLE public.rentals ADD COLUMN IF NOT EXISTS return_requested_at timestamptz;

-- Also allow the owner-update trigger to accept this column being set by request_return()
CREATE OR REPLACE FUNCTION public.request_return(_rental_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.rentals%ROWTYPE; bmeta record; requester text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO r FROM public.rentals WHERE id = _rental_id;
  IF r.id IS NULL OR r.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Rental not found';
  END IF;
  IF r.returned_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Already returned');
  END IF;
  UPDATE public.rentals SET return_requested_at = now() WHERE id = _rental_id;
  SELECT title, library_id INTO bmeta FROM public.books WHERE id = r.book_id;
  requester := public._actor_name(auth.uid());
  PERFORM public._fanout_staff_notify(
    bmeta.library_id,
    'return_requested',
    'Return requested: ' || COALESCE(bmeta.title,'book'),
    requester || ' is ready to return "' || COALESCE(bmeta.title,'book') || '". Arrange pickup and mark it returned.',
    r.book_id,
    '/admin'
  );
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- Allow owner to set return_requested_at without triggering the "staff only" guard
CREATE OR REPLACE FUNCTION public.rentals_restrict_user_updates()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'librarian'::app_role) THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id = OLD.user_id
     AND OLD.tracking_status = 'reserved'
     AND NEW.tracking_status IN ('confirmed','cancelled')
     AND NEW.book_id = OLD.book_id THEN
    RETURN NEW;
  END IF;
  -- Owner may set return_requested_at on their own delivered rental
  IF NEW.user_id = OLD.user_id
     AND OLD.return_requested_at IS NULL
     AND NEW.return_requested_at IS NOT NULL
     AND NEW.book_id = OLD.book_id
     AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
     AND NEW.price_paid IS NOT DISTINCT FROM OLD.price_paid
     AND NEW.tracking_status IS NOT DISTINCT FROM OLD.tracking_status
     AND NEW.returned_at IS NOT DISTINCT FROM OLD.returned_at
     AND NEW.due_at IS NOT DISTINCT FROM OLD.due_at
     AND NEW.rented_at IS NOT DISTINCT FROM OLD.rented_at THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.book_id IS DISTINCT FROM OLD.book_id
     OR NEW.price_paid IS DISTINCT FROM OLD.price_paid
     OR NEW.tracking_status IS DISTINCT FROM OLD.tracking_status
     OR NEW.returned_at IS DISTINCT FROM OLD.returned_at
     OR NEW.due_at IS DISTINCT FROM OLD.due_at
     OR NEW.rented_at IS DISTINCT FROM OLD.rented_at THEN
    RAISE EXCEPTION 'Only staff can modify rental status, price, or dates';
  END IF;
  RETURN NEW;
END;
$function$;
