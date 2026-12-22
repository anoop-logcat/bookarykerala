
-- Tighten storage policies so librarians can only touch files belonging to
-- libraries they actually manage. Admins retain full access.

-- ============ book-covers: path = {library_id}/{book_id}-...
DROP POLICY IF EXISTS "book_covers_staff_write" ON storage.objects;

CREATE POLICY "book_covers_staff_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'book-covers'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
);

CREATE POLICY "book_covers_staff_update" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
)
WITH CHECK (
  bucket_id = 'book-covers'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
);

CREATE POLICY "book_covers_staff_delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'book-covers'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
);

-- ============ library-posts: path = {library_id}/...
DROP POLICY IF EXISTS "Staff can upload library post photos" ON storage.objects;
DROP POLICY IF EXISTS "Staff can update library post photos" ON storage.objects;
DROP POLICY IF EXISTS "Staff can delete library post photos" ON storage.objects;

CREATE POLICY "library_posts_staff_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'library-posts'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
);

CREATE POLICY "library_posts_staff_update" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'library-posts'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
)
WITH CHECK (
  bucket_id = 'library-posts'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
);

CREATE POLICY "library_posts_staff_delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'library-posts'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role_in_library(
         auth.uid(),
         'librarian'::public.app_role,
         NULLIF((storage.foldername(name))[1], '')::uuid
       )
  )
);

-- ============ ads: path = {uid}/...
-- Ad images aren't stored under a library folder, so we scope UPDATE/DELETE by
-- joining public.advertisements and checking has_role_in_library for whichever
-- ad row references this object. INSERT is restricted to the librarian's own
-- uid folder (admins may write anywhere); attaching the object to an ad row is
-- separately gated by the advertisements table RLS, which is already
-- library-scoped.

DROP POLICY IF EXISTS "Staff can upload ad images" ON storage.objects;
DROP POLICY IF EXISTS "Staff can update ad images" ON storage.objects;
DROP POLICY IF EXISTS "Staff can delete ad images" ON storage.objects;

CREATE POLICY "ads_staff_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'ads'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.has_role(auth.uid(), 'librarian'::public.app_role)
      AND (storage.foldername(name))[1] = auth.uid()::text
    )
  )
);

CREATE POLICY "ads_staff_update" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'ads'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.advertisements a
      WHERE (a.image_path = storage.objects.name
             OR a.popup_image_path = storage.objects.name
             OR a.banner_image_path = storage.objects.name)
        AND public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, a.library_id)
    )
  )
)
WITH CHECK (
  bucket_id = 'ads'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.advertisements a
      WHERE (a.image_path = storage.objects.name
             OR a.popup_image_path = storage.objects.name
             OR a.banner_image_path = storage.objects.name)
        AND public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, a.library_id)
    )
  )
);

CREATE POLICY "ads_staff_delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'ads'
  AND (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.advertisements a
      WHERE (a.image_path = storage.objects.name
             OR a.popup_image_path = storage.objects.name
             OR a.banner_image_path = storage.objects.name)
        AND public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, a.library_id)
    )
    OR (
      -- allow the uploader to remove their own orphan uploads before attaching
      public.has_role(auth.uid(), 'librarian'::public.app_role)
      AND (storage.foldername(name))[1] = auth.uid()::text
      AND NOT EXISTS (
        SELECT 1 FROM public.advertisements a2
        WHERE a2.image_path = storage.objects.name
           OR a2.popup_image_path = storage.objects.name
           OR a2.banner_image_path = storage.objects.name
      )
    )
  )
);
