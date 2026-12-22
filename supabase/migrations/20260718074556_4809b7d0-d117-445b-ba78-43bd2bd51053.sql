
CREATE OR REPLACE FUNCTION public.staff_users_by_ids(_ids uuid[])
RETURNS TABLE(user_id uuid, email text, display_name text, phone text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE libs uuid[];
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR EXISTS (SELECT 1 FROM public.user_roles ur
                     WHERE ur.user_id = auth.uid() AND ur.role = 'librarian'::app_role)) THEN
    RAISE EXCEPTION 'Staff only';
  END IF;
  libs := public.my_staff_libraries();
  RETURN QUERY
    SELECT u.id, u.email::text, p.display_name, p.phone
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE u.id = ANY(_ids)
      AND (
        libs IS NULL
        OR EXISTS (
          SELECT 1 FROM public.rentals r
          JOIN public.books b ON b.id = r.book_id
          WHERE r.user_id = u.id AND b.library_id = ANY(libs)
        )
        OR EXISTS (
          SELECT 1 FROM public.library_memberships m
          WHERE m.user_id = u.id AND m.library_id = ANY(libs)
        )
        OR EXISTS (
          SELECT 1 FROM public.waitlist w
          JOIN public.books b ON b.id = w.book_id
          WHERE w.user_id = u.id AND b.library_id = ANY(libs)
        )
      );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_users_by_ids(uuid[]) TO authenticated;
