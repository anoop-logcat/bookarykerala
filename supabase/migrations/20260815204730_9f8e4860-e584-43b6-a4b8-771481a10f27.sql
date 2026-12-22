-- Revoke EXECUTE from PUBLIC for sensitive SECURITY DEFINER functions
-- This addresses the 'Public Can Execute SECURITY DEFINER Function' linter warnings.

-- Librarian/Staff functions
REVOKE EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.librarian_set_return(uuid, timestamp with time zone) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.staff_search_members(text, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.staff_user_summary(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.library_members(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_grant_librarian_for_library(text, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_revoke_librarian_for_library(text, uuid) FROM PUBLIC;

-- Admin/Analytics functions
REVOKE EXECUTE ON FUNCTION public.ad_stats(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.adsense_stats(integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.library_inventory_overview() FROM PUBLIC;

-- User specific/Internal functions
REVOKE EXECUTE ON FUNCTION public.set_my_phone(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.top_up_wallet(numeric) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.request_return(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;

-- Explicitly grant to authenticated for those that check ownership or are safe for any user
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon; -- Required for guest landing

-- Re-verify that critical internal functions are restricted
REVOKE EXECUTE ON FUNCTION public.is_user_restricted(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;
