
-- Helper: staff-for-library check (admin OR librarian scoped to that library)
CREATE OR REPLACE FUNCTION public.is_staff_for_library(_library_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(),'admin'::app_role)
      OR (_library_id IS NOT NULL
          AND public.has_role_in_library(auth.uid(),'librarian'::app_role, _library_id));
$$;

-- Helper: does the current librarian caller have ANY librarian grant?
-- Returns array of library ids the caller is librarian for; admins get NULL (means all).
CREATE OR REPLACE FUNCTION public.my_staff_libraries()
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT CASE
    WHEN public.has_role(auth.uid(),'admin'::app_role) THEN NULL
    ELSE COALESCE(array_agg(library_id) FILTER (WHERE library_id IS NOT NULL), ARRAY[]::uuid[])
  END
  FROM public.user_roles
  WHERE user_id = auth.uid() AND role = 'librarian'::app_role;
$$;

-- ==========================================================================
-- RLS policy rewrites: scope staff access to the target library
-- ==========================================================================

-- rentals
DROP POLICY IF EXISTS "Staff view all rentals" ON public.rentals;
CREATE POLICY "Staff view all rentals" ON public.rentals
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = rentals.book_id
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, b.library_id)
  )
);

DROP POLICY IF EXISTS "Staff update rentals" ON public.rentals;
CREATE POLICY "Staff update rentals" ON public.rentals
FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = rentals.book_id
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, b.library_id)
  )
)
WITH CHECK (
  public.has_role(auth.uid(),'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = rentals.book_id
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, b.library_id)
  )
);

-- waitlist
DROP POLICY IF EXISTS "Staff view all waitlist" ON public.waitlist;
CREATE POLICY "Staff view all waitlist" ON public.waitlist
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = waitlist.book_id
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, b.library_id)
  )
);

DROP POLICY IF EXISTS "Staff manage waitlist" ON public.waitlist;
CREATE POLICY "Staff manage waitlist" ON public.waitlist
FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR EXISTS (
    SELECT 1 FROM public.books b
    WHERE b.id = waitlist.book_id
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, b.library_id)
  )
);

-- books
DROP POLICY IF EXISTS "Staff manage books" ON public.books;
CREATE POLICY "Staff manage books" ON public.books
FOR ALL TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR public.has_role_in_library(auth.uid(),'librarian'::app_role, library_id)
)
WITH CHECK (
  public.has_role(auth.uid(),'admin'::app_role)
  OR public.has_role_in_library(auth.uid(),'librarian'::app_role, library_id)
);

-- transaction_log
DROP POLICY IF EXISTS "Staff can read transaction log" ON public.transaction_log;
CREATE POLICY "Staff can read transaction log" ON public.transaction_log
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR (library_id IS NOT NULL
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, library_id))
);

-- advertisements INSERT/UPDATE/DELETE
DROP POLICY IF EXISTS "Staff can insert ads" ON public.advertisements;
CREATE POLICY "Staff can insert ads" ON public.advertisements
FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(),'admin'::app_role)
  OR (library_id IS NOT NULL
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, library_id))
);

DROP POLICY IF EXISTS "Staff can update ads" ON public.advertisements;
CREATE POLICY "Staff can update ads" ON public.advertisements
FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR (library_id IS NOT NULL
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, library_id))
)
WITH CHECK (
  public.has_role(auth.uid(),'admin'::app_role)
  OR (library_id IS NOT NULL
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, library_id))
);

DROP POLICY IF EXISTS "Staff can delete ads" ON public.advertisements;
CREATE POLICY "Staff can delete ads" ON public.advertisements
FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(),'admin'::app_role)
  OR (library_id IS NOT NULL
      AND public.has_role_in_library(auth.uid(),'librarian'::app_role, library_id))
);

-- ==========================================================================
-- RPC rewrites: enforce per-library scope
-- ==========================================================================

-- librarian_mark_returned: derive library from the rental's book
CREATE OR REPLACE FUNCTION public.librarian_mark_returned(_rental_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  r public.rentals%ROWTYPE;
  lib uuid;
BEGIN
  SELECT * INTO r FROM public.rentals WHERE id = _rental_id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Rental not found'; END IF;
  SELECT library_id INTO lib FROM public.books WHERE id = r.book_id;
  IF NOT public.is_staff_for_library(lib) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  IF r.returned_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Already returned'); END IF;

  UPDATE public.rentals
     SET returned_at = now(), fine_amount = 0, tracking_status = 'returned'
   WHERE id = _rental_id;

  RETURN jsonb_build_object('ok', true, 'fine', 0, 'days_over', 0);
END;
$function$;

-- librarian_set_return
CREATE OR REPLACE FUNCTION public.librarian_set_return(_rental_id uuid, _returned_at timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE lib uuid;
BEGIN
  SELECT b.library_id INTO lib
    FROM public.rentals r JOIN public.books b ON b.id = r.book_id
   WHERE r.id = _rental_id;
  IF NOT public.is_staff_for_library(lib) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  UPDATE public.rentals SET returned_at = _returned_at,
                            fine_amount = 0,
                            tracking_status = CASE WHEN _returned_at IS NULL THEN 'delivered' ELSE 'returned' END
   WHERE id = _rental_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- librarian_mark_rented
CREATE OR REPLACE FUNCTION public.librarian_mark_rented(_rental_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE lib uuid;
BEGIN
  SELECT b.library_id INTO lib
    FROM public.rentals r JOIN public.books b ON b.id = r.book_id
   WHERE r.id = _rental_id;
  IF NOT public.is_staff_for_library(lib) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  UPDATE public.rentals
     SET tracking_status = 'rented',
         returned_at = NULL
   WHERE id = _rental_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- librarian_log_rental
CREATE OR REPLACE FUNCTION public.librarian_log_rental(_user_id uuid, _book_id uuid, _rented_at timestamp with time zone DEFAULT now(), _due_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _returned_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE new_id uuid; due timestamptz; lib uuid;
BEGIN
  SELECT library_id INTO lib FROM public.books WHERE id = _book_id;
  IF NOT public.is_staff_for_library(lib) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  due := COALESCE(_due_at, _rented_at + interval '30 days');
  INSERT INTO public.rentals (user_id, book_id, price_paid, fine_amount, tracking_status, rented_at, due_at, returned_at)
  VALUES (_user_id, _book_id, 0, 0, CASE WHEN _returned_at IS NOT NULL THEN 'returned' ELSE 'delivered' END, _rented_at, due, _returned_at)
  RETURNING id INTO new_id;
  RETURN jsonb_build_object('ok', true, 'rental_id', new_id);
END;
$function$;

-- librarian_add_member: require the caller be admin or librarian somewhere
CREATE OR REPLACE FUNCTION public.librarian_add_member(_email text, _display_name text DEFAULT NULL::text, _phone text DEFAULT NULL::text, _address text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE target_id uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR EXISTS (SELECT 1 FROM public.user_roles
                     WHERE user_id = auth.uid() AND role = 'librarian'::app_role)) THEN
    RAISE EXCEPTION 'Staff only';
  END IF;
  SELECT id INTO target_id FROM auth.users WHERE lower(email) = lower(trim(_email)) LIMIT 1;
  IF target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'User has not signed in yet. Ask them to sign in once with this email first.');
  END IF;
  INSERT INTO public.profiles (id, display_name, phone, address, wallet_balance)
  VALUES (target_id, COALESCE(NULLIF(trim(_display_name),''), split_part(_email,'@',1)), NULLIF(trim(_phone),''), NULLIF(trim(_address),''), 0)
  ON CONFLICT (id) DO UPDATE
    SET display_name = COALESCE(NULLIF(trim(EXCLUDED.display_name),''), public.profiles.display_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        address = COALESCE(EXCLUDED.address, public.profiles.address),
        wallet_balance = 0,
        updated_at = now();
  RETURN jsonb_build_object('ok', true, 'user_id', target_id);
END;
$function$;

-- staff_search_members: restrict non-admin librarians to members with activity in their library
CREATE OR REPLACE FUNCTION public.staff_search_members(_query text, _limit integer DEFAULT 8)
RETURNS TABLE(user_id uuid, email text, display_name text, phone text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $function$
DECLARE libs uuid[];
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR EXISTS (SELECT 1 FROM public.user_roles
                     WHERE user_id = auth.uid() AND role = 'librarian'::app_role)) THEN
    RAISE EXCEPTION 'Staff only';
  END IF;
  libs := public.my_staff_libraries();
  RETURN QUERY
    SELECT u.id, u.email::text, p.display_name, p.phone
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE (
      libs IS NULL
      OR EXISTS (
        SELECT 1 FROM public.rentals r
        JOIN public.books b ON b.id = r.book_id
        WHERE r.user_id = u.id AND b.library_id = ANY(libs)
      )
    )
    AND (_query IS NULL OR trim(_query) = ''
       OR p.display_name ILIKE '%' || _query || '%'
       OR u.email ILIKE '%' || _query || '%')
    ORDER BY p.display_name NULLS LAST
    LIMIT COALESCE(_limit, 8);
END;
$function$;

-- staff_users_by_ids: same scoping
CREATE OR REPLACE FUNCTION public.staff_users_by_ids(_ids uuid[])
RETURNS TABLE(user_id uuid, email text, display_name text, phone text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $function$
DECLARE libs uuid[];
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR EXISTS (SELECT 1 FROM public.user_roles
                     WHERE user_id = auth.uid() AND role = 'librarian'::app_role)) THEN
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
      );
END;
$function$;

-- staff_user_summary: only allow if caller is admin OR the target has activity in caller's library.
-- Scoped subqueries also restrict what data is exposed to the caller's libraries.
CREATE OR REPLACE FUNCTION public.staff_user_summary(_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE result jsonb; libs uuid[]; allowed boolean;
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR EXISTS (SELECT 1 FROM public.user_roles
                     WHERE user_id = auth.uid() AND role = 'librarian'::app_role)) THEN
    RAISE EXCEPTION 'Staff only';
  END IF;
  libs := public.my_staff_libraries();
  IF libs IS NULL THEN
    allowed := true;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.rentals r
      JOIN public.books b ON b.id = r.book_id
      WHERE r.user_id = _user_id AND b.library_id = ANY(libs)
    ) INTO allowed;
  END IF;
  IF NOT allowed THEN
    RAISE EXCEPTION 'Not authorized for this member';
  END IF;

  SELECT jsonb_build_object(
    'profile', (SELECT to_jsonb(p) FROM public.profiles p WHERE p.id = _user_id),
    'email', (SELECT u.email FROM auth.users u WHERE u.id = _user_id),
    'active_rentals', (SELECT COALESCE(jsonb_agg(to_jsonb(r) || jsonb_build_object('book', to_jsonb(b))), '[]'::jsonb)
                       FROM public.rentals r LEFT JOIN public.books b ON b.id=r.book_id
                       WHERE r.user_id = _user_id AND r.returned_at IS NULL
                         AND (libs IS NULL OR b.library_id = ANY(libs))),
    'past_rentals_count', (SELECT count(*) FROM public.rentals r LEFT JOIN public.books b ON b.id=r.book_id
                            WHERE r.user_id = _user_id AND r.returned_at IS NOT NULL
                              AND (libs IS NULL OR b.library_id = ANY(libs))),
    'waitlist', (SELECT COALESCE(jsonb_agg(to_jsonb(w) || jsonb_build_object('book', to_jsonb(b))), '[]'::jsonb)
                 FROM public.waitlist w LEFT JOIN public.books b ON b.id=w.book_id
                 WHERE w.user_id = _user_id
                   AND (libs IS NULL OR b.library_id = ANY(libs))),
    'reviews_count', (SELECT count(*) FROM public.reviews rw LEFT JOIN public.books b ON b.id=rw.book_id
                       WHERE rw.user_id=_user_id
                         AND (libs IS NULL OR b.library_id = ANY(libs))),
    'diary_count', (SELECT count(*) FROM public.reading_diary d LEFT JOIN public.books b ON b.id=d.book_id
                     WHERE d.user_id=_user_id
                       AND (libs IS NULL OR b.library_id = ANY(libs)))
  ) INTO result;
  RETURN result;
END;
$function$;

-- user_rental_history: enforce library scope
CREATE OR REPLACE FUNCTION public.user_rental_history(_user_id uuid, _library_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $function$
DECLARE result jsonb; libs uuid[]; scope_id uuid;
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR EXISTS (SELECT 1 FROM public.user_roles
                     WHERE user_id = auth.uid() AND role = 'librarian'::app_role)) THEN
    RAISE EXCEPTION 'Staff only';
  END IF;
  libs := public.my_staff_libraries();

  -- Admins: any library or all. Librarians: must specify a library they manage,
  -- otherwise auto-scope to their granted libraries.
  IF libs IS NOT NULL THEN
    IF _library_id IS NOT NULL AND NOT (_library_id = ANY(libs)) THEN
      RAISE EXCEPTION 'Not authorized for this library';
    END IF;
  END IF;
  scope_id := _library_id;

  SELECT jsonb_build_object(
    'rentals', COALESCE(jsonb_agg(to_jsonb(r) || jsonb_build_object('book', to_jsonb(b)) ORDER BY r.rented_at DESC), '[]'::jsonb),
    'stats', (
      SELECT jsonb_build_object(
        'total', count(*),
        'active', count(*) FILTER (WHERE r2.returned_at IS NULL),
        'returned', count(*) FILTER (WHERE r2.returned_at IS NOT NULL),
        'reviews', (SELECT count(*) FROM public.reviews rv LEFT JOIN public.books rb ON rb.id=rv.book_id
                    WHERE rv.user_id=_user_id
                      AND (scope_id IS NULL OR rb.library_id = scope_id)
                      AND (libs IS NULL OR rb.library_id = ANY(libs))),
        'books_read', (SELECT count(*) FROM public.reading_diary d LEFT JOIN public.books db ON db.id=d.book_id
                       WHERE d.user_id=_user_id AND d.status='read'
                         AND (scope_id IS NULL OR db.library_id = scope_id)
                         AND (libs IS NULL OR db.library_id = ANY(libs)))
      )
      FROM public.rentals r2
      LEFT JOIN public.books b2 ON b2.id = r2.book_id
      WHERE r2.user_id = _user_id
        AND (scope_id IS NULL OR b2.library_id = scope_id)
        AND (libs IS NULL OR b2.library_id = ANY(libs))
    )
  ) INTO result
  FROM public.rentals r
  LEFT JOIN public.books b ON b.id = r.book_id
  WHERE r.user_id = _user_id
    AND (scope_id IS NULL OR b.library_id = scope_id)
    AND (libs IS NULL OR b.library_id = ANY(libs));
  RETURN result;
END;
$function$;

-- ad_stats: scope by the ad's library
CREATE OR REPLACE FUNCTION public.ad_stats(_ad_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  impressions bigint := 0;
  clicks bigint := 0;
  unique_viewers bigint := 0;
  last_seven jsonb;
  ad_lib uuid;
BEGIN
  SELECT library_id INTO ad_lib FROM public.advertisements WHERE id = _ad_id;
  IF NOT (public.has_role(auth.uid(),'admin'::app_role)
          OR (ad_lib IS NOT NULL
              AND public.has_role_in_library(auth.uid(),'librarian'::app_role, ad_lib))) THEN
    RAISE EXCEPTION 'Not authorized for this ad';
  END IF;

  SELECT
    count(*) FILTER (WHERE event_type = 'impression'),
    count(*) FILTER (WHERE event_type = 'click'),
    count(DISTINCT COALESCE(user_id::text, session_id)) FILTER (WHERE event_type = 'impression')
  INTO impressions, clicks, unique_viewers
  FROM public.ad_events WHERE ad_id = _ad_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'day', to_char(d.day, 'YYYY-MM-DD'),
    'impressions', COALESCE(e.imp, 0),
    'clicks', COALESCE(e.clk, 0)
  ) ORDER BY d.day), '[]'::jsonb)
  INTO last_seven
  FROM generate_series((current_date - interval '6 days')::date, current_date, interval '1 day') AS d(day)
  LEFT JOIN (
    SELECT date_trunc('day', created_at)::date AS day,
           count(*) FILTER (WHERE event_type='impression') AS imp,
           count(*) FILTER (WHERE event_type='click') AS clk
    FROM public.ad_events WHERE ad_id = _ad_id
    GROUP BY 1
  ) e ON e.day = d.day;

  RETURN jsonb_build_object(
    'impressions', impressions,
    'clicks', clicks,
    'unique_viewers', unique_viewers,
    'ctr', CASE WHEN impressions > 0 THEN round((clicks::numeric / impressions) * 100, 2) ELSE 0 END,
    'daily', last_seven
  );
END;
$function$;
