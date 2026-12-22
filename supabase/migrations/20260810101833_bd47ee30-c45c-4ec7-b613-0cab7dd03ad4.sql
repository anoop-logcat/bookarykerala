REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;

-- Grant EXECUTE back to authenticated/service_role for safe/needed functions.
-- For SECURITY DEFINER functions, we MUST be selective.

-- Auth & Role checks
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated, service_role;

-- User Profile & Membership
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_profile_view(uuid, text) TO authenticated, service_role;

-- Book & Rental User Actions
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reading_insights(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO authenticated, service_role;

-- Staff Actions (These should have internal role checks)
GRANT EXECUTE ON FUNCTION public.my_staff_libraries() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.librarian_set_return(uuid, timestamp with time zone) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) TO authenticated, service_role;

-- Admin Actions
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian_for_library(text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_visitor_stats(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ad_stats(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.adsense_stats(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_data_snapshot() TO authenticated, service_role;

-- Trigger/Internal functions (Grant to service_role and authenticated if they trigger from app)
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_book_availability_from_rental() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rentals_reset_dates_on_delivered() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_title_profile(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.books_sync_title_profile() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reviews_sync_title_profile() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rentals_sync_book_availability() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.books_inherit_universal_fields() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_role_change() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_book_change() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_rental_change() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_waitlist_change() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.touch_credit_usage_log() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prevent_admin_role_escalation() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expire_stale_reservations() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_next_waitlist() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.notify_rental_created() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.notify_rental_status() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_my_due_reminders() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.top_up_wallet(numeric) TO authenticated, service_role;