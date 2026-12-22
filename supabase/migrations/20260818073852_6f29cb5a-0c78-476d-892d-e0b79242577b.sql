-- 1. Storage RLS for app-assets bucket
DROP POLICY IF EXISTS "Public Read Access" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Upload Access" ON storage.objects;
DROP POLICY IF EXISTS "Staff Update/Delete Access" ON storage.objects;

CREATE POLICY "Public Read Access" ON storage.objects
FOR SELECT TO public
USING (bucket_id = 'app-assets');

CREATE POLICY "Authenticated Upload Access" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'app-assets');

CREATE POLICY "Staff Update/Delete Access" ON storage.objects
FOR ALL TO authenticated
USING (
  bucket_id = 'app-assets' AND 
  (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'librarian'))
);

-- 2. Restrict Security Definer Functions
REVOKE EXECUTE ON FUNCTION public.admin_data_snapshot() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_data_snapshot() TO service_role;

REVOKE EXECUTE ON FUNCTION public.admin_growth_series() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO service_role;

-- Revoke all variants of merge_book_copies
REVOKE EXECUTE ON FUNCTION public.merge_book_copies(uuid[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[]) TO service_role;

REVOKE EXECUTE ON FUNCTION public.merge_book_copies(uuid[], jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[], jsonb) TO service_role;

-- 3. Secure comment deletion
DROP POLICY IF EXISTS "Users can delete their own comments or staff can delete any" ON public.library_post_comments;
CREATE POLICY "Users can delete their own comments or staff can delete any"
ON public.library_post_comments
FOR DELETE
TO authenticated
USING (
  auth.uid() = user_id OR 
  public.has_role(auth.uid(), 'admin') OR 
  public.has_role(auth.uid(), 'librarian')
);
