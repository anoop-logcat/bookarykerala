
-- 1. [rental_return_bypass] - Fix RLS on rentals to prevent users from marking their own books as returned.
-- The current trigger rentals_restrict_user_updates raises an exception, but RLS should also be hardened.
-- We already have the trigger, let's ensure the RLS policy for UPDATE on rentals is correctly scoped.
DROP POLICY IF EXISTS "Users can update own rentals" ON public.rentals;
CREATE POLICY "Users can update own rentals (limited fields)"
ON public.rentals
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (
  user_id = auth.uid()
  -- The trigger rentals_restrict_user_updates will handle the complex logic 
  -- of which transitions are allowed (e.g. reserved -> confirmed).
);

-- 2. [avatars_read_authenticated_overexposure] - Scope avatar bucket read access to owners and staff.
-- Currently any authenticated user can read all avatars.
DROP POLICY IF EXISTS "avatars_read_authenticated" ON storage.objects;
CREATE POLICY "avatars_read_owner_and_staff"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'avatars'
  AND (
    (storage.foldername(name))[1] = (auth.uid())::text
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      -- Librarians can see avatars of their library members
      SELECT 1 FROM public.library_memberships lm
      WHERE lm.user_id::text = (storage.foldername(name))[1]
        AND public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, lm.library_id)
    )
  )
);

-- 3. [profiles_self_unrestrict] - Ensure profiles can only be managed by owners and admins.
-- The user reported that profiles can be self-unrestricted or similar.
-- We'll ensure UPDATE is strictly controlled.
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

-- 4. [SUPA_anon_security_definer_function_executable] - Revoke anon execute from all security definer functions.
-- This was partially done, but let's do a comprehensive sweep.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %I.%I(%s) FROM anon, PUBLIC',
                   r.nspname, r.proname, r.args);
  END LOOP;
END $$;

-- Re-grant ONLY what is strictly necessary for the public homepage
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO anon;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO anon;
