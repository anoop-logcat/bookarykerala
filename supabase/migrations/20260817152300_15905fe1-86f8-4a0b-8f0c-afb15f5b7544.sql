
-- Security Hardening Migration

-- 1. SECURITY DEFINER Hardening
-- Revoke all public execution rights from all functions in the public schema
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;

-- Explicitly re-grant only reader-facing functions
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public._book_meta(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reading_insights(uuid) TO anon, authenticated;

-- Grant standard reader functions
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_my_due_reminders() TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_reservations() TO authenticated;

-- Grant staff/admin functions (internal has_role checks provide secondary security)
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_return(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_libraries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profile_view_log(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated;
GRANT EXECUTE ON FUNCTION public.adsense_stats(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(text, public.app_role, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_librarians() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_staff_roles() TO authenticated;

-- Always grant to service_role
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- 2. profiles_self_unrestrict Hardening
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid() 
    AND (
      (restricted_at IS NOT DISTINCT FROM (SELECT p.restricted_at FROM public.profiles p WHERE p.id = auth.uid()))
      AND (restricted_reason IS NOT DISTINCT FROM (SELECT p.restricted_reason FROM public.profiles p WHERE p.id = auth.uid()))
    )
  );

-- 3. rental_return_bypass Hardening
DROP POLICY IF EXISTS "Users can only update status to return_requested" ON public.rentals;
CREATE POLICY "Users can only update status to return_requested"
  ON public.rentals FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid() 
    AND tracking_status = 'return_requested'
    AND (
      (returned_at IS NOT DISTINCT FROM (SELECT r.returned_at FROM public.rentals r WHERE r.id = rentals.id))
      AND (due_at IS NOT DISTINCT FROM (SELECT r.due_at FROM public.rentals r WHERE r.id = rentals.id))
      AND (rented_at IS NOT DISTINCT FROM (SELECT r.rented_at FROM public.rentals r WHERE r.id = rentals.id))
    )
  );

-- 4. avatars_read_authenticated_overexposure Hardening
-- Drop broad storage policies
DROP POLICY IF EXISTS "avatars_read_self_and_staff" ON storage.objects;
DROP POLICY IF EXISTS "Avatar Public Read" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can read avatars" ON storage.objects;
DROP POLICY IF EXISTS "authenticated_avatar_read" ON storage.objects;

CREATE POLICY "avatars_read_self_and_staff"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'avatars' 
    AND (
      -- Owner access (path usually starts with user ID)
      (storage.foldername(name))[1] = auth.uid()::text
      -- Staff access via has_role
      OR public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.library_memberships lm
        WHERE (lm.user_id)::text = (storage.foldername(objects.name))[1]
        AND public.is_staff_for_library(lm.library_id)
      )
    )
  );
