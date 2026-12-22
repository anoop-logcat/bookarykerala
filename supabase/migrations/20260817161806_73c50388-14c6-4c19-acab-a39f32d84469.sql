-- 1. Fix SUPA_anon_security_definer_function_executable & SUPA_authenticated_security_definer_function_executable
-- Revoke all by default, then grant selectively
REVOKE ALL ON FUNCTION public.is_user_restricted(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.home_data(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.book_availability(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_staff_for_library(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_memberships() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._actor_name(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_librarians() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.genre_facets(uuid) FROM PUBLIC, anon, authenticated;

-- Grant to appropriate roles
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated;

-- 2. Fix profiles_self_unrestrict
-- Drop existing problematic policies
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;

CREATE POLICY "Users can update own profile fields"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (
  (auth.uid() = id) AND 
  (
    -- Non-admins cannot touch administrative fields
    has_role(auth.uid(), 'admin') OR 
    (
      restricted_at IS NOT DISTINCT FROM (SELECT restricted_at FROM public.profiles WHERE id = auth.uid()) AND
      restricted_reason IS NOT DISTINCT FROM (SELECT restricted_reason FROM public.profiles WHERE id = auth.uid()) AND
      restricted_by IS NOT DISTINCT FROM (SELECT restricted_by FROM public.profiles WHERE id = auth.uid()) AND
      wallet_balance IS NOT DISTINCT FROM (SELECT wallet_balance FROM public.profiles WHERE id = auth.uid())
    )
  )
);

-- 3. Fix rental_return_bypass
DROP POLICY IF EXISTS "Users can only update status to return_requested" ON public.rentals;
DROP POLICY IF EXISTS "Users can update their own rentals" ON public.rentals;

CREATE POLICY "Users can only request returns"
ON public.rentals
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (
  (user_id = auth.uid()) AND
  (tracking_status = 'return_requested') AND
  (
    -- Ensure other fields are NOT changed
    returned_at IS NOT DISTINCT FROM (SELECT returned_at FROM public.rentals WHERE id = rentals.id) AND
    due_at IS NOT DISTINCT FROM (SELECT due_at FROM public.rentals WHERE id = rentals.id) AND
    rented_at IS NOT DISTINCT FROM (SELECT rented_at FROM public.rentals WHERE id = rentals.id) AND
    price_paid IS NOT DISTINCT FROM (SELECT price_paid FROM public.rentals WHERE id = rentals.id)
  )
);

-- 4. Fix PRIVILEGE_ESCALATION (library_memberships)
DROP POLICY IF EXISTS "authenticated_can_enroll" ON public.library_memberships;

-- Only allow enrollment if membership_number is NULL, but we should probably 
-- even restrict this further to specific status if we had one. 
-- For now, hardening the existing logic.
CREATE POLICY "authenticated_can_enroll_no_number"
ON public.library_memberships
FOR INSERT
TO authenticated
WITH CHECK (
  (auth.uid() = user_id) AND 
  (membership_number IS NULL)
);

-- 5. Fix MISSING_RLS_PROTECTION for profile_cards (optional hardening)
-- If we want to restrict profile cards to only those who are members of same library 
-- or staff, we'd add that here. The prompt implies fixing the "selected" issues.
-- The scan results for profile_cards said "this matches the documented public-profile design",
-- so I will leave it for now unless specific restriction is requested.
