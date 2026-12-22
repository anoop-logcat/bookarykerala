
CREATE OR REPLACE FUNCTION public.librarian_add_member(_email text, _display_name text DEFAULT NULL::text, _phone text DEFAULT NULL::text, _address text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  target_id uuid;
  is_admin boolean;
  is_librarian boolean;
  target_has_affiliation boolean;
  shared_library boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  is_librarian := EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'librarian'::app_role
  );

  IF NOT (is_admin OR is_librarian) THEN
    RAISE EXCEPTION 'Staff only';
  END IF;

  SELECT id INTO target_id
  FROM auth.users
  WHERE lower(email) = lower(trim(_email))
  LIMIT 1;

  IF target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'User has not signed in yet. Ask them to sign in once with this email first.');
  END IF;

  -- Non-admin librarians must own a library the target already belongs to,
  -- or the target must have no library affiliation at all (brand-new member).
  IF NOT is_admin THEN
    SELECT EXISTS (
      SELECT 1 FROM public.memberships m WHERE m.user_id = target_id
      UNION ALL
      SELECT 1 FROM public.rentals r WHERE r.user_id = target_id
    ) INTO target_has_affiliation;

    IF target_has_affiliation THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.memberships m
        JOIN public.user_roles ur
          ON ur.library_id = m.library_id
         AND ur.user_id = auth.uid()
         AND ur.role = 'librarian'::app_role
        WHERE m.user_id = target_id
        UNION
        SELECT 1
        FROM public.rentals r
        JOIN public.books b ON b.id = r.book_id
        JOIN public.user_roles ur
          ON ur.library_id = b.library_id
         AND ur.user_id = auth.uid()
         AND ur.role = 'librarian'::app_role
        WHERE r.user_id = target_id
      ) INTO shared_library;

      IF NOT shared_library THEN
        RAISE EXCEPTION 'This member belongs to another library';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.profiles (id, display_name, phone, address, wallet_balance)
  VALUES (
    target_id,
    COALESCE(NULLIF(trim(_display_name), ''), split_part(_email, '@', 1)),
    NULLIF(trim(_phone), ''),
    NULLIF(trim(_address), ''),
    0
  )
  ON CONFLICT (id) DO UPDATE
    SET display_name = COALESCE(NULLIF(trim(EXCLUDED.display_name), ''), public.profiles.display_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        address = COALESCE(EXCLUDED.address, public.profiles.address),
        updated_at = now();

  RETURN jsonb_build_object('ok', true, 'user_id', target_id);
END;
$function$;
