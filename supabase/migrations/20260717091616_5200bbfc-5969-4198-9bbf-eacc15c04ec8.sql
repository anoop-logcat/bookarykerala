
-- Staff can upload/update/delete files in the book-covers bucket
CREATE POLICY "book_covers_staff_write" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'book-covers' AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'librarian')))
  WITH CHECK (bucket_id = 'book-covers' AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'librarian')));

-- Anyone can read cover images
CREATE POLICY "book_covers_public_read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'book-covers');
