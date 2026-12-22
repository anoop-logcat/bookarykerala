
CREATE OR REPLACE FUNCTION public.is_profile_visible_to_staff(_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.library_memberships lm
    WHERE lm.user_id = _profile_id
      AND public.has_role_in_library(auth.uid(), 'librarian'::app_role, lm.library_id)
  ) OR EXISTS (
    SELECT 1 FROM public.rentals r
    JOIN public.books b ON b.id = r.book_id
    WHERE r.user_id = _profile_id
      AND b.library_id IS NOT NULL
      AND public.has_role_in_library(auth.uid(), 'librarian'::app_role, b.library_id)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) FROM anon;

DROP POLICY IF EXISTS "Librarians view all profiles" ON public.profiles;

CREATE POLICY "Librarians view profiles in their libraries"
ON public.profiles FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'librarian'::app_role)
  AND public.is_profile_visible_to_staff(id)
);
