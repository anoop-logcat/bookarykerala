DROP POLICY IF EXISTS "auth read settings" ON public.app_settings;
CREATE POLICY "Staff read settings" ON public.app_settings
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'librarian'::public.app_role));