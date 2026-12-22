-- expire_stale_reservations: maintenance only, restrict to admins
CREATE OR REPLACE FUNCTION public.expire_stale_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE n int := 0; r record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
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

-- is_user_restricted: only self, admins, or staff of a shared library
CREATE OR REPLACE FUNCTION public.is_user_restricted(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN auth.uid() = _user_id
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.is_profile_visible_to_staff(_user_id)
    THEN EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = _user_id AND restricted_at IS NOT NULL
    )
    ELSE false
  END;
$function$;

-- my_librarian_library_ids: only self or admins may resolve staff library ids
CREATE OR REPLACE FUNCTION public.my_librarian_library_ids(_user_id uuid)
RETURNS TABLE(library_id uuid)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT library_id FROM public.user_roles
  WHERE user_id = _user_id
    AND role = 'librarian'::public.app_role
    AND (auth.uid() = _user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
$function$;