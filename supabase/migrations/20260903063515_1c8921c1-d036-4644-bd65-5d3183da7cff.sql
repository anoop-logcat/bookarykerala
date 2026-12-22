CREATE OR REPLACE FUNCTION public.expire_stale_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE n int := 0; r record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  FOR r IN SELECT id FROM public.rentals
            WHERE tracking_status = 'reserved'
              AND reserved_until IS NOT NULL
              AND reserved_until < now()
              AND returned_at IS NULL
  LOOP
    UPDATE public.rentals SET tracking_status = 'expired', returned_at = now() WHERE id = r.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$function$;

REVOKE ALL ON FUNCTION public.expire_stale_reservations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_stale_reservations() TO authenticated, service_role;