CREATE OR REPLACE FUNCTION public.is_profile_visible_to_staff(_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  ) OR (auth.uid() = _profile_id) OR EXISTS (
    -- librarian must be staff for a library the target profile is a member of
    SELECT 1
    FROM public.library_memberships lm
    WHERE lm.user_id = _profile_id
      AND public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, lm.library_id)
  );
$function$;

REVOKE EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) TO authenticated;