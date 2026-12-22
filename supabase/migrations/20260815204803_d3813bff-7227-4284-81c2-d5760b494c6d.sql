-- Final sweep to ensure PRIVILEGED security definer functions are NOT executable by PUBLIC (anon).
-- Linter flags these as SUPA_anon_security_definer_function_executable.

REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_user_role(text, public.app_role, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_revoke_librarian(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_grant_librarian(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_data_snapshot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_growth_series() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_user_restriction(text, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_librarians() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_profile_view_log(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.librarian_mark_rented(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.librarian_mark_returned(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.librarian_set_availability(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.librarian_set_return(uuid, timestamp with time zone) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_search_members(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_user_summary(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_users_by_ids(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.library_members(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_grant_librarian_for_library(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_revoke_librarian_for_library(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ad_stats(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.adsense_stats(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.library_inventory_overview() FROM PUBLIC, anon, authenticated;

-- Grant to service_role specifically (always safe)
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(text, public.app_role, boolean) TO service_role;
-- etc. (Supabase service_role usually has X by default, but explicit is safer)

-- Functions that MUST be available to signed-in users (but NOT anon)
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

REVOKE ALL ON FUNCTION public.is_user_restricted(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.set_my_phone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;

REVOKE ALL ON FUNCTION public.request_return(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;

-- Public functions that are explicitly allowed for anon (e.g. guest home page)
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
