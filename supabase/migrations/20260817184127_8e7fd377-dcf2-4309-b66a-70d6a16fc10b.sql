
-- Security Hardening v2
-- 1. Revoke public/authenticated access to SECURITY DEFINER functions and re-grant selectively

-- First, revoke all public execution
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;

-- Re-grant access to safe reader functions
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;

-- Staff/Admin specific re-grants
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;

-- 2. Profiles RLS Hardening: Prevent self-modification of restricted fields
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (
  auth.uid() = id AND
  (
    -- Non-admins cannot change restricted fields or wallet
    (
      NOT public.has_role(auth.uid(), 'admin') AND
      (
        (restricted_at IS NOT DISTINCT FROM (SELECT restricted_at FROM public.profiles WHERE id = auth.uid())) AND
        (restricted_reason IS NOT DISTINCT FROM (SELECT restricted_reason FROM public.profiles WHERE id = auth.uid())) AND
        (restricted_by IS NOT DISTINCT FROM (SELECT restricted_by FROM public.profiles WHERE id = auth.uid())) AND
        (wallet_balance IS NOT DISTINCT FROM (SELECT wallet_balance FROM public.profiles WHERE id = auth.uid()))
      )
    )
    OR
    -- Admins can change anything
    public.has_role(auth.uid(), 'admin')
  )
);

-- 3. Rentals RLS Hardening: Restrict user updates to tracking_status
DROP POLICY IF EXISTS "Users can update own rentals" ON public.rentals;
CREATE POLICY "Users can update own rentals"
ON public.rentals
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (
  auth.uid() = user_id AND
  (
    -- Only allow changing tracking_status to 'return_requested'
    (
      tracking_status = 'return_requested' AND
      (returned_at IS NOT DISTINCT FROM (SELECT returned_at FROM public.rentals WHERE id = rentals.id)) AND
      (due_at IS NOT DISTINCT FROM (SELECT due_at FROM public.rentals WHERE id = rentals.id)) AND
      (rented_at IS NOT DISTINCT FROM (SELECT rented_at FROM public.rentals WHERE id = rentals.id)) AND
      (price_paid IS NOT DISTINCT FROM (SELECT price_paid FROM public.rentals WHERE id = rentals.id))
    )
    OR
    -- Staff can update rentals
    EXISTS (
        SELECT 1 FROM public.books 
        WHERE id = rentals.book_id 
        AND public.is_staff_for_library(library_id)
    )
  )
);

-- 4. Library Memberships: Block self-assignment of membership_number
DROP POLICY IF EXISTS "member self enrolls without number" ON public.library_memberships;
CREATE POLICY "member self enrolls without number"
ON public.library_memberships
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id AND
  membership_number IS NULL
);

-- 5. Credit Usage Log: Strict admin-only RLS
ALTER TABLE public.credit_usage_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins only for credit logs" ON public.credit_usage_log;
CREATE POLICY "Admins only for credit logs"
ON public.credit_usage_log
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

GRANT ALL ON public.credit_usage_log TO authenticated;
GRANT ALL ON public.credit_usage_log TO service_role;
