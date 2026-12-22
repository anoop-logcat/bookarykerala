REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) FROM anon;

-- Explicitly grant to authenticated and service_role to ensure no breakage
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated, service_role;