-- Final cleanup of SECURITY DEFINER functions to ensure only necessary ones are public
-- The linter still shows 31 warnings, many are 'authenticated' executable.
-- We want to ensure that privileged functions like librarian_* or admin_* are NOT executable by just any authenticated user.
-- However, if we REVOKE from 'authenticated', they can only be called by service_role.
-- The proper way is to keep REVOKE from PUBLIC/anon/authenticated for these, and only GRANT to specific roles if needed,
-- but standard Supabase setup often needs 'authenticated' to call RPCs if the frontend uses the user's JWT.
-- If the function body itself checks has_role(auth.uid(), 'admin'), it's safe even if 'authenticated' can call it.
-- The linter warns about the EXECUTE permission itself.

-- Let's re-verify and fix the most sensitive ones.
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated; -- Gated by admin check in body
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian(text) TO authenticated; -- Gated by admin check in body
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone) TO authenticated; -- Gated by librarian check in body

-- The user specifically asked to fix "SUPA_anon_security_definer_function_executable"
-- We have already revoked from PUBLIC and anon.
-- The linter might be flagging functions that were not explicitly mentioned in my previous GRANT/REVOKE list.

-- Ensure ALL functions in public are revoked from public/anon/authenticated by default again to be safe
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Explicitly re-grant only what's necessary
-- Public
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public._book_meta(uuid) TO anon, authenticated;

-- Reader
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_my_due_reminders() TO authenticated;

-- Staff (these check roles inside, so they need 'authenticated' to be reachable from client)
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_return(uuid, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profile_view_log(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated;
GRANT EXECUTE ON FUNCTION public.adsense_stats(integer) TO authenticated;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
