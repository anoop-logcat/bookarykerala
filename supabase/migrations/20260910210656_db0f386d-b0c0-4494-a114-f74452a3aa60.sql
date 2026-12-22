CREATE POLICY "Librarians view onboarding requests"
ON public.book_suggestions
FOR SELECT
TO authenticated
USING (
  (author = 'Library Onboarding' OR note ILIKE '%[NEW LIBRARY ONBOARDING SUGGESTION]%')
  AND public.has_role(auth.uid(), 'librarian'::app_role)
);