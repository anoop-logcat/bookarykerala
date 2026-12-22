
-- 1. Global Function Lockdown
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- 2. Granular Grants for Safe Reader Functions
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.sync_profile_card() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;

-- 3. Granular Grants for Staff Functions
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_user_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated;

-- 4. Granular Grants for Admin Functions
GRANT EXECUTE ON FUNCTION public.admin_visitor_stats(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_librarians() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_staff_roles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_data_snapshot() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_librarian_for_library(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_librarian(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(text, public.app_role, boolean) TO authenticated;

-- 5. Hardened Profiles RLS
DROP POLICY IF EXISTS "Users can update own profile fields" ON public.profiles;
CREATE POLICY "Users can update own profile fields" ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id AND
    (
      SELECT (
        p.wallet_balance = profiles.wallet_balance AND
        p.restricted_at IS NOT DISTINCT FROM profiles.restricted_at AND
        p.restricted_reason IS NOT DISTINCT FROM profiles.restricted_reason AND
        p.restricted_by IS NOT DISTINCT FROM profiles.restricted_by
      )
      FROM public.profiles p
      WHERE p.id = auth.uid()
    )
  );

-- 6. Hardened Rentals RLS
DROP POLICY IF EXISTS "Users can only request returns" ON public.rentals;
CREATE POLICY "Users can only request returns" ON public.rentals
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id AND
    (
      SELECT (
        r.rented_at = rentals.rented_at AND
        r.due_at = rentals.due_at AND
        r.returned_at IS NOT DISTINCT FROM rentals.returned_at AND
        r.price_paid = rentals.price_paid AND
        r.fine_amount = rentals.fine_amount AND
        rentals.tracking_status = 'return_requested'
      )
      FROM public.rentals r
      WHERE r.id = rentals.id
    )
  );

-- 7. Membership Protection
DROP POLICY IF EXISTS "member self enrolls without number" ON public.library_memberships;
CREATE POLICY "member self enrolls without number" ON public.library_memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id AND
    membership_number IS NULL
  );

-- 8. Storage RLS
DROP POLICY IF EXISTS "App assets are publicly readable" ON storage.objects;
CREATE POLICY "App assets are publicly readable" ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'app-assets');

DROP POLICY IF EXISTS "Staff can manage app assets" ON storage.objects;
CREATE POLICY "Staff can manage app assets" ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'app-assets' AND
    (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'librarian'))
  );
