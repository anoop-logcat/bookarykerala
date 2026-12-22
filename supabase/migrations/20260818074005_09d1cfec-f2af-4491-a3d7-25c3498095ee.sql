-- Revoke EXECUTE from public (anon + authenticated) for all identified functions
-- and selectively GRANT back only where necessary.

-- 1. Functions that should be totally internal (service_role only)
REVOKE EXECUTE ON FUNCTION public.admin_visitor_stats(integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_visitor_stats(integer) TO service_role;

REVOKE EXECUTE ON FUNCTION public.admin_set_user_role(text, app_role, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(text, app_role, boolean) TO service_role;

REVOKE EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) TO service_role;

-- 2. Staff-specific functions (authenticated, but checked inside)
-- We grant EXECUTE to authenticated so the Data API can reach them,
-- but the function body MUST check roles.
-- For safety, we'll keep them restricted to authenticated.

REVOKE EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.library_inventory_overview() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.staff_user_summary(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_user_summary(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.staff_search_members(text, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.library_members(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;

-- 3. Publicly accessible functions (read-only / non-sensitive)
-- These are intended to be callable by anyone (anon/authenticated) to drive the main UI.

REVOKE EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.genre_facets(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.book_availability(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;

-- 4. User-action functions (authenticated)
REVOKE EXECUTE ON FUNCTION public.rent_book(uuid, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.request_return(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.claim_reservation(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.my_memberships() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.sync_profile_card() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_profile_card() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.set_my_phone(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.waitlist_position(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
