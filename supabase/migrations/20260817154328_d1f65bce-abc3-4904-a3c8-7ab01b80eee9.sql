
-- 1. Fix SUPA_authenticated_security_definer_function_executable
-- Revoke execute rights from sensitive staff/admin functions
REVOKE EXECUTE ON FUNCTION public.admin_list_librarians() FROM public, authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.staff_user_summary(uuid) FROM public, authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.staff_search_members(text, integer) FROM public, authenticated, anon;

-- 2. Fix PRIVILEGE_ESCALATION in library_memberships
DROP POLICY IF EXISTS "member self enrolls without number" ON public.library_memberships;
DROP POLICY IF EXISTS "Members can enroll themselves" ON public.library_memberships;

CREATE POLICY "authenticated_can_enroll"
ON public.library_memberships
FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id 
    AND membership_number IS NULL
);

-- 3. Harden credit_usage_log
ALTER TABLE public.credit_usage_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can manage credit logs" ON public.credit_usage_log;
CREATE POLICY "Admins can manage credit logs"
ON public.credit_usage_log
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 4. Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.library_memberships TO authenticated;
GRANT ALL ON public.library_memberships TO service_role;
GRANT SELECT, INSERT ON public.credit_usage_log TO authenticated;
GRANT ALL ON public.credit_usage_log TO service_role;
