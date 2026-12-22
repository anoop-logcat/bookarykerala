INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'admin'::public.app_role FROM auth.users u
WHERE lower(u.email) = 'anirudhpkndl@gmail.com'
  AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'admin'::public.app_role);

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'librarian'::public.app_role FROM auth.users u
WHERE lower(u.email) = 'anirudhpkndl@gmail.com'
  AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'librarian'::public.app_role);