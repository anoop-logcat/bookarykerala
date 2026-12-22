-- Apply to each deployment's database. No existing rental data is changed.
CREATE OR REPLACE FUNCTION public.librarian_mark_rented(_rental_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.rentals%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'librarian')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT rentals.* INTO r FROM public.rentals rentals JOIN public.books b ON b.id = rentals.book_id
    WHERE rentals.id = _rental_id AND public.is_staff_for_library(b.library_id) FOR UPDATE OF rentals;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Rental not found'; END IF;
  IF r.user_id = auth.uid() AND NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Another staff member must manage your rental'; END IF;
  IF r.returned_at IS NOT NULL OR r.tracking_status NOT IN ('requested', 'approved', 'confirmed') OR r.tracking_status IS NULL THEN
    RAISE EXCEPTION 'Rental cannot be approved in its current state';
  END IF;
  PERFORM 1 FROM public.books WHERE id = r.book_id FOR UPDATE;
  -- Only a real loan in someone else's hands blocks delivery; the book's status label can be stale.
  IF EXISTS (SELECT 1 FROM public.rentals WHERE book_id = r.book_id AND id <> r.id AND returned_at IS NULL AND tracking_status = 'delivered') THEN
    RAISE EXCEPTION 'Book is already lent to another member';
  END IF;
  UPDATE public.rentals SET tracking_status = 'delivered', returned_at = NULL WHERE id = r.id;
  UPDATE public.books SET availability = 'rented', updated_at = now() WHERE id = r.book_id AND COALESCE(availability, 'available') <> 'out_of_stock';
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.librarian_mark_returned(_rental_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.rentals%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'librarian')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT rentals.* INTO r FROM public.rentals rentals JOIN public.books b ON b.id = rentals.book_id
    WHERE rentals.id = _rental_id AND public.is_staff_for_library(b.library_id) FOR UPDATE OF rentals;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Rental not found'; END IF;
  IF r.user_id = auth.uid() AND NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Another staff member must manage your rental'; END IF;
  IF r.returned_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Already returned'); END IF;
  IF r.tracking_status IS DISTINCT FROM 'delivered' THEN RAISE EXCEPTION 'Only an active loan can be returned'; END IF;
  PERFORM 1 FROM public.books WHERE id = r.book_id FOR UPDATE;
  UPDATE public.rentals SET returned_at = now(), fine_amount = 0, tracking_status = 'returned' WHERE id = r.id;
  UPDATE public.books SET availability = 'available', updated_at = now() WHERE id = r.book_id AND availability = 'rented';
  RETURN jsonb_build_object('ok', true, 'fine', 0, 'days_over', 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.librarian_log_rental(_user_id uuid, _book_id uuid, _rented_at timestamptz DEFAULT now(), _due_at timestamptz DEFAULT NULL, _returned_at timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid; due timestamptz; b public.books%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'librarian')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF _user_id IS NULL OR (_user_id = auth.uid() AND NOT public.has_role(auth.uid(), 'admin'::public.app_role)) THEN RAISE EXCEPTION 'Another staff member must manage your rental'; END IF;
  SELECT * INTO b FROM public.books WHERE id = _book_id AND public.is_staff_for_library(library_id) FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Book not found'; END IF;
  IF _rented_at IS NULL OR (_due_at IS NOT NULL AND _due_at < _rented_at) OR (_returned_at IS NOT NULL AND _returned_at < _rented_at) THEN
    RAISE EXCEPTION 'Invalid rental dates';
  END IF;
  IF _returned_at IS NULL AND EXISTS (
    SELECT 1 FROM public.rentals WHERE book_id = b.id AND returned_at IS NULL AND tracking_status = 'delivered'
  ) THEN RAISE EXCEPTION 'Book is already lent to another member'; END IF;
  due := COALESCE(_due_at, _rented_at + interval '30 days');
  INSERT INTO public.rentals (user_id, book_id, price_paid, fine_amount, tracking_status, rented_at, due_at, returned_at)
    VALUES (_user_id, _book_id, 0, 0, CASE WHEN _returned_at IS NULL THEN 'delivered' ELSE 'returned' END, _rented_at, due, _returned_at) RETURNING id INTO new_id;
  IF _returned_at IS NULL THEN
    UPDATE public.books SET availability = 'rented', updated_at = now() WHERE id = _book_id AND COALESCE(availability, 'available') <> 'out_of_stock';
  END IF;
  INSERT INTO public.library_memberships (user_id, library_id) VALUES (_user_id, b.library_id) ON CONFLICT (user_id, library_id) DO NOTHING;
  RETURN jsonb_build_object('ok', true, 'rental_id', new_id);
END;
$$;

-- Direct writes cannot bypass independent staff approval. Reader return requests
-- and reservation confirmation/cancellation remain allowed.
CREATE OR REPLACE FUNCTION public.prevent_staff_self_rental_management()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id = auth.uid() AND (NEW.tracking_status IN ('approved', 'delivered', 'returned') OR NEW.returned_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Another staff member must manage your rental';
    END IF;
    RETURN NEW;
  END IF;
  IF current_setting('bookary.owner_cancel', true) = 'on'
     AND OLD.user_id = auth.uid() AND NEW.tracking_status = 'cancelled' THEN
    RETURN NEW;
  END IF;
  IF OLD.user_id = auth.uid() OR NEW.user_id = auth.uid() THEN
    IF (to_jsonb(NEW) - 'return_requested_at' - 'tracking_status') IS DISTINCT FROM (to_jsonb(OLD) - 'return_requested_at' - 'tracking_status')
       OR (NEW.tracking_status IS DISTINCT FROM OLD.tracking_status AND NOT (OLD.tracking_status = 'reserved' AND NEW.tracking_status IN ('confirmed', 'cancelled'))) THEN
      RAISE EXCEPTION 'Another staff member must manage your rental';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS prevent_staff_self_rental_management ON public.rentals;
CREATE TRIGGER prevent_staff_self_rental_management BEFORE INSERT OR UPDATE ON public.rentals FOR EACH ROW EXECUTE FUNCTION public.prevent_staff_self_rental_management();
REVOKE ALL ON FUNCTION public.prevent_staff_self_rental_management() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.librarian_mark_rented(uuid), public.librarian_mark_returned(uuid), public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid), public.librarian_mark_returned(uuid), public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) TO authenticated;
-- Changing a return date: same independence rule, and reopening a loan must not double-book.
CREATE OR REPLACE FUNCTION public.librarian_set_return(_rental_id uuid, _returned_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.rentals%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'librarian')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT rentals.* INTO r FROM public.rentals rentals JOIN public.books b ON b.id = rentals.book_id
    WHERE rentals.id = _rental_id AND public.is_staff_for_library(b.library_id) FOR UPDATE OF rentals;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Rental not found'; END IF;
  IF r.user_id = auth.uid() AND NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'Another staff member must manage your rental'; END IF;
  IF _returned_at IS NOT NULL AND r.rented_at IS NOT NULL AND _returned_at < r.rented_at THEN RAISE EXCEPTION 'Invalid rental dates'; END IF;
  PERFORM 1 FROM public.books WHERE id = r.book_id FOR UPDATE;
  IF _returned_at IS NULL AND r.returned_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.rentals WHERE book_id = r.book_id AND id <> r.id AND returned_at IS NULL AND tracking_status = 'delivered'
  ) THEN RAISE EXCEPTION 'Book is already lent to another member'; END IF;
  UPDATE public.rentals SET returned_at = _returned_at, fine_amount = 0,
    tracking_status = CASE WHEN _returned_at IS NULL THEN 'delivered' ELSE 'returned' END WHERE id = r.id;
  UPDATE public.books SET availability = CASE WHEN _returned_at IS NULL THEN 'rented' ELSE 'available' END, updated_at = now()
    WHERE id = r.book_id AND COALESCE(availability, 'available') <> 'out_of_stock' AND (_returned_at IS NULL OR availability = 'rented');
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.librarian_set_return(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.librarian_set_return(uuid, timestamptz) TO authenticated;
