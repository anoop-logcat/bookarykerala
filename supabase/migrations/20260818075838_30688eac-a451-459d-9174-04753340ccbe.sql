-- 1. Redundant Policy Cleanup (library_post_comments)
DROP POLICY IF EXISTS "Comments deletion policy" ON public.library_post_comments;
DROP POLICY IF EXISTS "Users can delete their own comments or staff can delete any" ON public.library_post_comments;
DROP POLICY IF EXISTS "Users delete own comment or staff" ON public.library_post_comments;

CREATE POLICY "Users and staff can delete comments"
ON public.library_post_comments FOR DELETE
TO authenticated
USING (
  (auth.uid() = user_id) OR 
  public.has_role(auth.uid(), 'admin') OR 
  public.has_role(auth.uid(), 'librarian')
);

-- 2. Redundant Policy Cleanup (library_memberships)
DROP POLICY IF EXISTS "Users join library" ON public.library_memberships;
DROP POLICY IF EXISTS "authenticated_can_enroll_no_number" ON public.library_memberships;
DROP POLICY IF EXISTS "member self enrolls without number" ON public.library_memberships;
DROP POLICY IF EXISTS "Users can join libraries" ON public.library_memberships;

CREATE POLICY "Users can join libraries"
ON public.library_memberships FOR INSERT
TO authenticated
WITH CHECK (
  (user_id = auth.uid()) AND (membership_number IS NULL)
);

-- 3. Redundant Policy Cleanup (profiles)
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile fields" ON public.profiles;

CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (
  (auth.uid() = id) AND (
    public.has_role(auth.uid(), 'admin') OR (
      (wallet_balance IS NOT DISTINCT FROM (SELECT p.wallet_balance FROM public.profiles p WHERE p.id = auth.uid())) AND
      (restricted_at IS NOT DISTINCT FROM (SELECT p.restricted_at FROM public.profiles p WHERE p.id = auth.uid())) AND
      (restricted_reason IS NOT DISTINCT FROM (SELECT p.restricted_reason FROM public.profiles p WHERE p.id = auth.uid())) AND
      (restricted_by IS NOT DISTINCT FROM (SELECT p.restricted_by FROM public.profiles p WHERE p.id = auth.uid()))
    )
  )
);

-- 4. Storage Security Hardening (avatars)
DROP POLICY IF EXISTS "Avatar owner access" ON storage.objects;
DROP POLICY IF EXISTS "avatars_read_self_and_staff" ON storage.objects;

CREATE POLICY "Avatars are readable by owner and staff"
ON storage.objects FOR SELECT
TO authenticated
USING (
  (bucket_id = 'avatars') AND (
    (storage.foldername(name))[1] = (auth.uid())::text OR 
    public.has_role(auth.uid(), 'admin') OR
    EXISTS (
      SELECT 1 FROM public.library_memberships lm
      WHERE (lm.user_id)::text = (storage.foldername(objects.name))[1]
      AND public.is_staff_for_library(lm.library_id)
    )
  )
);

-- 5. Internal Function Lockdown
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Explicitly re-grant necessary public functions
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO anon, authenticated;

-- Re-grant authenticated user functions
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;

-- Re-grant staff functions
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;
