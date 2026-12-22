DROP POLICY IF EXISTS "Authenticated Upload Access" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated upload to app-assets" ON storage.objects;

CREATE POLICY "Staff can upload app assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'app-assets'
  AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'librarian'::app_role))
);