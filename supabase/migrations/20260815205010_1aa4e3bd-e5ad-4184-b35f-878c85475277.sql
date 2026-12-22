-- Final security hardening for public schema functions
-- Revoking all public execution rights for internal and privileged security definer functions

-- Staff / Internal Notification & System functions
REVOKE ALL ON FUNCTION public.notify_staff_new_request() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._book_meta(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rentals_reset_dates_on_delivered() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_stale_reservations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_next_waitlist() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_rental_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_rental_created() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rentals_restrict_user_updates() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_profile_card() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._actor_name(uuid) FROM PUBLIC, anon, authenticated;

-- Role & Membership checks (Grant to Authenticated)
REVOKE ALL ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_staff_for_library(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_profile_visible_to_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) TO authenticated;

-- Library public data (Grant to Anon/Authenticated)
REVOKE ALL ON FUNCTION public.library_top_readers(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.join_library_membership(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;

-- Ensure merge_book_copies is fully restricted
REVOKE ALL ON FUNCTION public.merge_book_copies(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.merge_book_copies(uuid[], jsonb) FROM PUBLIC, anon, authenticated;
