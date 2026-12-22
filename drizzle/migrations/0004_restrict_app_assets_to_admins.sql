DROP POLICY IF EXISTS "Staff Update/Delete Access" ON storage.objects;
DROP POLICY IF EXISTS "Staff can manage app assets" ON storage.objects;
DROP POLICY IF EXISTS "Staff can upload app assets" ON storage.objects;

CREATE POLICY "Admins can manage app assets"
ON storage.objects
FOR ALL
TO authenticated
USING (bucket_id = 'app-assets' AND has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (bucket_id = 'app-assets' AND has_role(auth.uid(), 'admin'::app_role));