DO $migration$
DECLARE
  signature text;
  definition text;
  previous_guard text;
  admin_guard text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.librarian_mark_rented(uuid)',
    'public.librarian_mark_returned(uuid)',
    'public.librarian_set_return(uuid,timestamp with time zone)',
    'public.librarian_log_rental(uuid,uuid,timestamp with time zone,timestamp with time zone,timestamp with time zone)'
  ] LOOP
    SELECT pg_get_functiondef(signature::regprocedure) INTO definition;
    IF signature LIKE 'public.librarian_log_rental(%' THEN
      previous_guard := 'IF _user_id IS NULL OR _user_id = auth.uid() THEN';
      admin_guard := 'IF _user_id IS NULL OR (_user_id = auth.uid() AND NOT public.has_role(auth.uid(), ''admin''::public.app_role)) THEN';
    ELSE
      previous_guard := 'IF r.user_id = auth.uid() THEN';
      admin_guard := 'IF r.user_id = auth.uid() AND NOT public.has_role(auth.uid(), ''admin''::public.app_role) THEN';
    END IF;
    IF position(previous_guard IN definition) > 0 THEN
      EXECUTE replace(definition, previous_guard, admin_guard);
    ELSIF position(admin_guard IN definition) = 0 THEN
      RAISE EXCEPTION 'Unexpected rental guard in %; no changes applied', signature;
    END IF;
  END LOOP;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.prevent_staff_self_rental_management()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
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