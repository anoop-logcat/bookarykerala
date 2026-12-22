REVOKE ALL ON FUNCTION public.sync_title_profile(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_title_profile(text) TO service_role;