
CREATE TABLE IF NOT EXISTS public.library_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  library_id uuid NOT NULL REFERENCES public.libraries(id) ON DELETE CASCADE,
  membership_number text,
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, library_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS library_memberships_number_unique
  ON public.library_memberships (library_id, membership_number)
  WHERE membership_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS library_memberships_library_idx ON public.library_memberships (library_id);
CREATE INDEX IF NOT EXISTS library_memberships_user_idx ON public.library_memberships (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.library_memberships TO authenticated;
GRANT ALL ON public.library_memberships TO service_role;

ALTER TABLE public.library_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member reads own" ON public.library_memberships;
CREATE POLICY "member reads own"
  ON public.library_memberships FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_for_library(library_id));

DROP POLICY IF EXISTS "member inserts own" ON public.library_memberships;
CREATE POLICY "member inserts own"
  ON public.library_memberships FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.is_staff_for_library(library_id));

DROP POLICY IF EXISTS "member updates own number" ON public.library_memberships;
CREATE POLICY "member updates own number"
  ON public.library_memberships FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_staff_for_library(library_id))
  WITH CHECK (user_id = auth.uid() OR public.is_staff_for_library(library_id));

DROP POLICY IF EXISTS "staff deletes in scope" ON public.library_memberships;
CREATE POLICY "staff deletes in scope"
  ON public.library_memberships FOR DELETE
  TO authenticated
  USING (public.is_staff_for_library(library_id));

DROP TRIGGER IF EXISTS trg_library_memberships_updated_at ON public.library_memberships;
CREATE TRIGGER trg_library_memberships_updated_at
  BEFORE UPDATE ON public.library_memberships
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.join_library_membership(_library_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE row_id uuid; existed boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF _library_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'No library'); END IF;
  SELECT id INTO row_id FROM public.library_memberships
   WHERE user_id = auth.uid() AND library_id = _library_id;
  existed := row_id IS NOT NULL;
  IF NOT existed THEN
    INSERT INTO public.library_memberships (user_id, library_id)
    VALUES (auth.uid(), _library_id)
    RETURNING id INTO row_id;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', row_id, 'existed', existed);
END; $$;
REVOKE EXECUTE ON FUNCTION public.join_library_membership(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_my_membership_number(_library_id uuid, _number text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE clean text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  clean := NULLIF(trim(COALESCE(_number,'')), '');
  INSERT INTO public.library_memberships (user_id, library_id, membership_number)
  VALUES (auth.uid(), _library_id, clean)
  ON CONFLICT (user_id, library_id) DO UPDATE
    SET membership_number = EXCLUDED.membership_number, updated_at = now();
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('ok', false, 'error', 'That membership number is already used in this library.');
END; $$;
REVOKE EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_set_membership_number(_user_id uuid, _library_id uuid, _number text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE clean text;
BEGIN
  IF NOT public.is_staff_for_library(_library_id) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  clean := NULLIF(trim(COALESCE(_number,'')), '');
  INSERT INTO public.library_memberships (user_id, library_id, membership_number)
  VALUES (_user_id, _library_id, clean)
  ON CONFLICT (user_id, library_id) DO UPDATE
    SET membership_number = EXCLUDED.membership_number, updated_at = now();
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('ok', false, 'error', 'That membership number is already used in this library.');
END; $$;
REVOKE EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_memberships()
RETURNS TABLE(library_id uuid, library_slug text, library_name text, library_name_ml text,
              membership_number text, joined_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id, l.slug, l.name, l.name_ml, m.membership_number, m.joined_at
    FROM public.library_memberships m
    JOIN public.libraries l ON l.id = m.library_id
   WHERE m.user_id = auth.uid()
   ORDER BY m.joined_at DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.my_memberships() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;

DROP FUNCTION IF EXISTS public.library_members(uuid);
CREATE OR REPLACE FUNCTION public.library_members(_library_id uuid)
RETURNS TABLE(user_id uuid, display_name text, email text, phone text,
              rental_count bigint, last_rental timestamptz,
              membership_number text, joined_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR public.has_role_in_library(auth.uid(),'librarian'::app_role, _library_id)) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  RETURN QUERY
    WITH rent AS (
      SELECT r.user_id, count(*) AS rental_count, max(r.rented_at) AS last_rental
        FROM public.rentals r
        JOIN public.books b ON b.id = r.book_id AND b.library_id = _library_id
       GROUP BY r.user_id
    ),
    memb AS (
      SELECT m.user_id, m.membership_number, m.joined_at
        FROM public.library_memberships m WHERE m.library_id = _library_id
    ),
    all_users AS (
      SELECT user_id FROM rent
      UNION SELECT user_id FROM memb
    )
    SELECT au.user_id, p.display_name, u.email::text, p.phone,
           COALESCE(rent.rental_count, 0), rent.last_rental,
           memb.membership_number, memb.joined_at
      FROM all_users au
      LEFT JOIN rent ON rent.user_id = au.user_id
      LEFT JOIN memb ON memb.user_id = au.user_id
      LEFT JOIN public.profiles p ON p.id = au.user_id
      LEFT JOIN auth.users u ON u.id = au.user_id
     ORDER BY memb.joined_at DESC NULLS LAST, rent.last_rental DESC NULLS LAST;
END; $$;
