DROP POLICY IF EXISTS "Users can update own safe profile fields" ON public.profiles;

REVOKE EXECUTE ON FUNCTION public.profiles_guard_sensitive_fields() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_profile_card() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.profiles_guard_sensitive_fields() TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_profile_card() TO service_role;