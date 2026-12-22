CREATE OR REPLACE FUNCTION public.rentals_restrict_user_updates()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('bookary.owner_cancel', true) = 'on' THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'librarian'::app_role) THEN
    RETURN NEW;
  END IF;
  IF NEW.fine_amount IS DISTINCT FROM OLD.fine_amount
     OR NEW.price_paid IS DISTINCT FROM OLD.price_paid
     OR NEW.delivery_address IS DISTINCT FROM OLD.delivery_address
     OR NEW.reminder_sent_at IS DISTINCT FROM OLD.reminder_sent_at
     OR NEW.delivered_notified_at IS DISTINCT FROM OLD.delivered_notified_at
     OR NEW.last_reminder_days IS DISTINCT FROM OLD.last_reminder_days
     OR NEW.reserved_until IS DISTINCT FROM OLD.reserved_until
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.book_id IS DISTINCT FROM OLD.book_id THEN
    RAISE EXCEPTION 'Only staff can modify rental status, fees, or dates';
  END IF;
  IF OLD.tracking_status = 'reserved'
     AND NEW.tracking_status IN ('confirmed','cancelled')
     AND NEW.returned_at IS NOT DISTINCT FROM OLD.returned_at
     AND NEW.due_at IS NOT DISTINCT FROM OLD.due_at
     AND NEW.rented_at IS NOT DISTINCT FROM OLD.rented_at THEN
    RETURN NEW;
  END IF;
  IF OLD.return_requested_at IS NULL
     AND NEW.return_requested_at IS NOT NULL
     AND NEW.tracking_status IS NOT DISTINCT FROM OLD.tracking_status
     AND NEW.returned_at IS NOT DISTINCT FROM OLD.returned_at
     AND NEW.due_at IS NOT DISTINCT FROM OLD.due_at
     AND NEW.rented_at IS NOT DISTINCT FROM OLD.rented_at THEN
    RETURN NEW;
  END IF;
  IF NEW.tracking_status IS DISTINCT FROM OLD.tracking_status
     OR NEW.returned_at IS DISTINCT FROM OLD.returned_at
     OR NEW.due_at IS DISTINCT FROM OLD.due_at
     OR NEW.rented_at IS DISTINCT FROM OLD.rented_at
     OR NEW.return_requested_at IS DISTINCT FROM OLD.return_requested_at THEN
    RAISE EXCEPTION 'Only staff can modify rental status, fees, or dates';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.prevent_staff_self_rental_management()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.cancel_rental_request(_rental_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r public.rentals%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO r FROM public.rentals WHERE id = _rental_id FOR UPDATE;
  IF r.id IS NULL OR r.user_id <> auth.uid() THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF r.returned_at IS NOT NULL OR r.tracking_status NOT IN ('requested', 'approved') THEN
    RAISE EXCEPTION 'This request can no longer be cancelled';
  END IF;
  PERFORM set_config('bookary.owner_cancel', 'on', true);
  UPDATE public.rentals SET tracking_status = 'cancelled', returned_at = now() WHERE id = _rental_id;
  PERFORM set_config('bookary.owner_cancel', 'off', true);
  RETURN jsonb_build_object('ok', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.decline_reservation(_rental_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r public.rentals%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO r FROM public.rentals WHERE id = _rental_id FOR UPDATE;
  IF r.id IS NULL OR r.user_id <> auth.uid() THEN RAISE EXCEPTION 'Reservation not found'; END IF;
  IF r.tracking_status <> 'reserved' THEN RAISE EXCEPTION 'Reservation already handled'; END IF;
  PERFORM set_config('bookary.owner_cancel', 'on', true);
  UPDATE public.rentals SET tracking_status = 'cancelled', returned_at = now() WHERE id = _rental_id;
  PERFORM set_config('bookary.owner_cancel', 'off', true);
  RETURN jsonb_build_object('ok', true);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.cancel_rental_request(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cancel_rental_request(uuid) TO authenticated, service_role;