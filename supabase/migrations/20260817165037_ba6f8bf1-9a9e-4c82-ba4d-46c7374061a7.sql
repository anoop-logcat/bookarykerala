-- Hardening the app by addressing identified security vulnerabilities

-- 1. Secure SECURITY DEFINER functions
DO $$ 
DECLARE 
    func_record RECORD;
BEGIN 
    FOR func_record IN 
        SELECT n.nspname as schema_name, p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args
        FROM pg_proc p 
        JOIN pg_namespace n ON p.pronamespace = n.oid 
        WHERE n.nspname = 'public' AND p.prosecdef = true
    LOOP 
        EXECUTE format('REVOKE ALL ON FUNCTION %I.%I(%s) FROM PUBLIC, anon, authenticated', 
            func_record.schema_name, func_record.function_name, func_record.args);
    END LOOP;
END $$;

-- Explicitly re-grant necessary access to functions that must be authenticated
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO authenticated;

-- Reader-facing actions
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;

-- 2. Hardened Profile Security
DROP POLICY IF EXISTS "Users can update own profile fields" ON public.profiles;
CREATE POLICY "Users can update own profile fields"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (
    auth.uid() = id AND 
    (
        public.has_role(auth.uid(), 'admin'::public.app_role) OR 
        (
            restricted_at IS NOT DISTINCT FROM (SELECT p.restricted_at FROM public.profiles p WHERE p.id = auth.uid()) AND
            restricted_reason IS NOT DISTINCT FROM (SELECT p.restricted_reason FROM public.profiles p WHERE p.id = auth.uid()) AND
            restricted_by IS NOT DISTINCT FROM (SELECT p.restricted_by FROM public.profiles p WHERE p.id = auth.uid()) AND
            wallet_balance IS NOT DISTINCT FROM (SELECT p.wallet_balance FROM public.profiles p WHERE p.id = auth.uid())
        )
    )
);

-- 3. Prevent Rental Logic Bypasses
DROP POLICY IF EXISTS "Users can only request returns" ON public.rentals;
CREATE POLICY "Users can only request returns"
ON public.rentals
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (
    user_id = auth.uid() AND 
    tracking_status = 'return_requested' AND
    returned_at IS NOT DISTINCT FROM (SELECT r.returned_at FROM public.rentals r WHERE r.id = rentals.id) AND
    due_at IS NOT DISTINCT FROM (SELECT r.due_at FROM public.rentals r WHERE r.id = rentals.id) AND
    rented_at IS NOT DISTINCT FROM (SELECT r.rented_at FROM public.rentals r WHERE r.id = rentals.id) AND
    price_paid IS NOT DISTINCT FROM (SELECT r.price_paid FROM public.rentals r WHERE r.id = rentals.id)
);

-- 4. Membership Enrollment Fix (Privilege Escalation)
DROP POLICY IF EXISTS "Users can join libraries" ON public.library_memberships;
CREATE POLICY "Users can join libraries"
ON public.library_memberships
FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id AND 
    membership_number IS NULL
);

-- 5. Harden credit logs
ALTER TABLE public.credit_usage_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.credit_usage_log TO authenticated;
GRANT ALL ON public.credit_usage_log TO service_role;

DROP POLICY IF EXISTS "Admins view all logs" ON public.credit_usage_log;
CREATE POLICY "Admins view all logs"
ON public.credit_usage_log
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Ensure Correct Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rentals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.library_memberships TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT ALL ON public.rentals TO service_role;
GRANT ALL ON public.library_memberships TO service_role;
