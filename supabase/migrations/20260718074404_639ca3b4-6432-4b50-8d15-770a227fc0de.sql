
CREATE OR REPLACE FUNCTION public.library_members(_library_id uuid)
RETURNS TABLE(user_id uuid, display_name text, email text, phone text,
              rental_count bigint, last_rental timestamptz,
              membership_number text, joined_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR public.has_role_in_library(auth.uid(),'librarian'::app_role, _library_id)) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  RETURN QUERY
    WITH rent AS (
      SELECT r.user_id AS uid, count(*)::bigint AS rental_count, max(r.rented_at) AS last_rental
        FROM public.rentals r
        JOIN public.books b ON b.id = r.book_id AND b.library_id = _library_id
       GROUP BY r.user_id
    ),
    memb AS (
      SELECT m.user_id AS uid, m.membership_number, m.joined_at
        FROM public.library_memberships m WHERE m.library_id = _library_id
    ),
    all_users AS (
      SELECT rent.uid AS uid FROM rent
      UNION
      SELECT memb.uid AS uid FROM memb
    )
    SELECT au.uid,
           p.display_name,
           u.email::text,
           p.phone,
           COALESCE(rent.rental_count, 0)::bigint,
           rent.last_rental,
           memb.membership_number,
           memb.joined_at
      FROM all_users au
      LEFT JOIN rent ON rent.uid = au.uid
      LEFT JOIN memb ON memb.uid = au.uid
      LEFT JOIN public.profiles p ON p.id = au.uid
      LEFT JOIN auth.users u ON u.id = au.uid
     ORDER BY memb.joined_at DESC NULLS LAST, rent.last_rental DESC NULLS LAST;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.library_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;
