-- Revoke public execution for sensitive Security Definer functions
-- Fix for SUPA_anon_security_definer_function_executable and SUPA_authenticated_security_definer_function_executable

-- 1. Revoke from public (which includes anon and authenticated)
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

-- 2. Grant back to authenticated for specific user-facing functions
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_libraries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reading_insights(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_profile_view(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;

-- 3. Grant to anon for truly public functions
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO anon;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon;

-- 4. Librarian/Staff functions - ONLY authenticated, and they check roles internally
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_user_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_return(uuid, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[], jsonb) TO authenticated;

-- 5. Admin functions - ONLY authenticated, and they check roles internally
GRANT EXECUTE ON FUNCTION public.admin_data_snapshot() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_librarians() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_staff_roles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profile_view_log(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(text, app_role, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_visitor_stats(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adsense_stats(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ad_stats(uuid) TO authenticated;
