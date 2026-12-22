
-- Fix: SECURITY DEFINER functions callable by anon
REVOKE EXECUTE ON FUNCTION public.library_members(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.book_availability(uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO authenticated;

-- Fix: prevent users from clearing their own restriction fields
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (
  auth.uid() = id
  AND NOT (wallet_balance IS DISTINCT FROM (SELECT p.wallet_balance FROM public.profiles p WHERE p.id = auth.uid()))
  AND NOT (restricted_at IS DISTINCT FROM (SELECT p.restricted_at FROM public.profiles p WHERE p.id = auth.uid()))
  AND NOT (restricted_reason IS DISTINCT FROM (SELECT p.restricted_reason FROM public.profiles p WHERE p.id = auth.uid()))
  AND NOT (restricted_by IS DISTINCT FROM (SELECT p.restricted_by FROM public.profiles p WHERE p.id = auth.uid()))
);
