ALTER VIEW public.book_works SET (security_invoker = on);

DROP POLICY IF EXISTS "member inserts own" ON public.library_memberships;
DROP POLICY IF EXISTS "member updates own number" ON public.library_memberships;

CREATE POLICY "member self enrolls without number"
ON public.library_memberships
FOR INSERT TO authenticated
WITH CHECK (
  is_staff_for_library(library_id)
  OR (user_id = auth.uid() AND membership_number IS NULL)
);

CREATE POLICY "staff updates memberships"
ON public.library_memberships
FOR UPDATE TO authenticated
USING (is_staff_for_library(library_id))
WITH CHECK (is_staff_for_library(library_id));