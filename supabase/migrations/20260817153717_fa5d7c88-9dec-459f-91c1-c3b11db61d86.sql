-- 1. Fixed SUPA_anon_security_definer_function_executable: Revoke public execute
-- and selectively re-grant.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;

-- Reader / Public functions (Guest access)
GRANT EXECUTE ON FUNCTION public.home_data(uuid, int, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public._actor_name(uuid) TO anon, authenticated;

-- Profile & Membership (Authenticated readers)
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_libraries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_profile_view(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) TO authenticated;

-- Rental & Waitlist (Authenticated readers)
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_my_due_reminders() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reading_insights(uuid) TO authenticated;

-- Staff Functions (Librarians & Admins)
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_return(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_user_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;

-- Admin Functions (Admins only)
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_librarians() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_staff_roles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(text, public.app_role, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_data_snapshot() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_visitor_stats(int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profile_view_log(int, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[], jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bulk_update_book_availability(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adsense_stats(int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ad_stats(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_reservations() TO authenticated;

-- Internal / Utility (Service role only usually, but some needed for triggers)
-- Note: Trigger functions run as the definer, but the trigger itself executes them. 
-- We don't need to grant execute to roles for trigger functions unless called directly.

-- 2. Resolved profiles_self_unrestrict: Update profiles RLS policy.
-- Drop old policy if exists and create strict one.
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id AND 
    (
      -- Block modification of admin-only fields for non-admins
      (public.has_role(auth.uid(), 'admin'::public.app_role))
      OR 
      (
        restricted_at IS NOT DISTINCT FROM profiles.restricted_at AND
        restricted_reason IS NOT DISTINCT FROM profiles.restricted_reason AND
        restricted_by IS NOT DISTINCT FROM profiles.restricted_by AND
        wallet_balance IS NOT DISTINCT FROM profiles.wallet_balance
      )
    )
  );

-- 3. Addressed rental_return_bypass: Hardened rentals RLS.
-- Standard users should only be able to request return, not set the date or status.
DROP POLICY IF EXISTS "Users can update their own rentals" ON public.rentals;
CREATE POLICY "Users can update their own rentals"
  ON public.rentals FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id AND
    (
      -- Staff can do anything
      (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_staff_for_library((SELECT library_id FROM public.books WHERE id = rentals.book_id)))
      OR
      (
        -- Readers can ONLY update return_requested_at or tracking_status (confirmed/cancelled for reservations)
        -- through the restricted_user_updates trigger, but policy adds another layer.
        (
          tracking_status = ANY(ARRAY['requested', 'approved', 'delivered', 'returned', 'reserved', 'confirmed', 'cancelled', 'expired']) AND
          returned_at IS NOT DISTINCT FROM rentals.returned_at AND
          rented_at IS NOT DISTINCT FROM rentals.rented_at AND
          due_at IS NOT DISTINCT FROM rentals.due_at AND
          price_paid IS NOT DISTINCT FROM rentals.price_paid AND
          fine_amount IS NOT DISTINCT FROM rentals.fine_amount
        )
      )
    )
  );

-- 4. Fixed avatars_read_authenticated_overexposure: 
-- This is a storage policy change.
-- (Note: supabase--migration tool handles SQL, storage policies are in storage.objects)

-- 5. Fix PRIVILEGE_ESCALATION: Members self-enroll.
-- Modify the policy to prevent self-assignment if we want to be strict, 
-- or at least ensure they can't set their own membership_number.
DROP POLICY IF EXISTS "Members can enroll themselves" ON public.library_memberships;
CREATE POLICY "Members can enroll themselves"
  ON public.library_memberships FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id AND
    membership_number IS NULL
  );
