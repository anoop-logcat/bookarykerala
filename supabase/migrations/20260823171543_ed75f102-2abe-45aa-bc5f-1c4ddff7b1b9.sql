REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_staff_for_library(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_user_restricted(uuid) FROM anon;