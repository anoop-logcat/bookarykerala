CREATE OR REPLACE FUNCTION public.rentals_restrict_user_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'librarian'::app_role) THEN
    RETURN NEW;
  END IF;

  -- Financial / operational fields are never user-editable
  IF NEW.fine_amount IS DISTINCT FROM OLD.fine_amount
     OR NEW.price_paid IS DISTINCT FROM OLD.price_paid
     OR NEW.reminder_sent_at IS DISTINCT FROM OLD.reminder_sent_at
     OR NEW.delivered_notified_at IS DISTINCT FROM OLD.delivered_notified_at
     OR NEW.last_reminder_days IS DISTINCT FROM OLD.last_reminder_days
     OR NEW.reserved_until IS DISTINCT FROM OLD.reserved_until
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.book_id IS DISTINCT FROM OLD.book_id THEN
    RAISE EXCEPTION 'Only staff can modify rental status, fees, or dates';
  END IF;

  -- Owner may confirm/cancel their own reservation
  IF OLD.tracking_status = 'reserved'
     AND NEW.tracking_status IN ('confirmed','cancelled')
     AND NEW.returned_at IS NOT DISTINCT FROM OLD.returned_at
     AND NEW.due_at IS NOT DISTINCT FROM OLD.due_at
     AND NEW.rented_at IS NOT DISTINCT FROM OLD.rented_at THEN
    RETURN NEW;
  END IF;

  -- Owner may request a return on their own rental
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
$$;

DROP POLICY IF EXISTS "anyone can log adsense events" ON public.adsense_events;
CREATE POLICY "anyone can log adsense events"
ON public.adsense_events
FOR INSERT
WITH CHECK (user_id IS NULL OR user_id = auth.uid());