DROP POLICY IF EXISTS "Librarians view onboarding requests" ON public.book_suggestions;
DROP POLICY IF EXISTS "Staff view suggestions" ON public.book_suggestions;
CREATE POLICY "Staff view suggestions"
ON public.book_suggestions
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR (
    author IS DISTINCT FROM 'Library Onboarding'
    AND COALESCE(note, '') NOT ILIKE '%[NEW LIBRARY ONBOARDING SUGGESTION]%'
    AND public.has_role(auth.uid(), 'librarian'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.library_memberships lm
      WHERE lm.user_id = book_suggestions.user_id
        AND public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, lm.library_id)
    )
  )
);

DROP POLICY IF EXISTS "Readers can view library post photos" ON storage.objects;
CREATE POLICY "Signed in readers can view library post photos"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'library-posts');

DROP POLICY IF EXISTS "Users can only request returns" ON public.rentals;
CREATE POLICY "Users can only request returns"
ON public.rentals
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (
  auth.uid() = user_id
  AND (
    SELECT
      r.rented_at = rentals.rented_at
      AND r.due_at = rentals.due_at
      AND NOT (r.returned_at IS DISTINCT FROM rentals.returned_at)
      AND r.price_paid = rentals.price_paid
      AND r.fine_amount = rentals.fine_amount
      AND NOT (r.delivery_address IS DISTINCT FROM rentals.delivery_address)
      AND rentals.tracking_status = 'return_requested'
    FROM public.rentals r
    WHERE r.id = rentals.id
  )
);