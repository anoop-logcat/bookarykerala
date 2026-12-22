-- Ensure one diary row per user/book so saved ratings can update cleanly.
CREATE UNIQUE INDEX IF NOT EXISTS reading_diary_user_id_book_id_idx
ON public.reading_diary (user_id, book_id);

-- Keep the grouped book view as an invoker-security view and expose total physical copy counts.
CREATE OR REPLACE VIEW public.book_works
WITH (security_invoker = true) AS
SELECT
  b.id,
  b.title,
  b.title_ml,
  b.author,
  b.author_ml,
  b.genre,
  b.genre_ml,
  b.rating,
  b.rent_price,
  b.cover_color,
  b.description,
  b.pages,
  b.published_year,
  b.created_at,
  COALESCE(
    CASE WHEN b.cover_reviewed_at IS NOT NULL THEN b.cover_url ELSE NULL END,
    (
      SELECT c.cover_url
      FROM public.books c
      WHERE c.work_id = b.work_id
        AND c.cover_reviewed_at IS NOT NULL
        AND c.cover_url IS NOT NULL
      ORDER BY c.cover_reviewed_at DESC
      LIMIT 1
    )
  ) AS cover_url,
  b.publisher,
  b.shelf_code,
  b.language,
  b.original_author,
  b.library_id,
  b.shelf_code_num,
  b.shelf_no,
  b.availability,
  b.updated_at,
  b.is_popular,
  b.work_id,
  (
    SELECT count(*)
    FROM public.books c
    WHERE c.work_id = b.work_id
      AND c.library_id IS NOT DISTINCT FROM b.library_id
  )::integer AS copies_total,
  (
    SELECT count(*)
    FROM public.books c
    WHERE c.work_id = b.work_id
      AND c.library_id IS NOT DISTINCT FROM b.library_id
      AND COALESCE(c.availability, 'available') = 'available'
  )::integer AS copies_available,
  COALESCE((
    SELECT array_agg(c.shelf_code ORDER BY CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN c.shelf_code::integer END, c.shelf_code)
    FROM public.books c
    WHERE c.work_id = b.work_id
      AND c.library_id IS NOT DISTINCT FROM b.library_id
      AND c.shelf_code IS NOT NULL
  ), ARRAY[]::text[]) AS copy_shelf_codes,
  COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object('id', c.id, 'shelf_code', c.shelf_code, 'availability', c.availability)
      ORDER BY CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN c.shelf_code::integer END, c.shelf_code
    )
    FROM public.books c
    WHERE c.work_id = b.work_id
      AND c.library_id IS NOT DISTINCT FROM b.library_id
  ), '[]'::jsonb) AS copy_racks
FROM public.books b
WHERE b.id = b.work_id;

CREATE OR REPLACE FUNCTION public.book_availability(_book_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  req_work uuid;
  req_lib uuid;
  available_count int := 0;
  next_due timestamptz;
BEGIN
  SELECT work_id, library_id INTO req_work, req_lib
  FROM public.books
  WHERE id = _book_id;

  IF req_work IS NULL THEN
    RETURN jsonb_build_object('out_of_stock', false, 'due_at', NULL);
  END IF;

  SELECT count(*) INTO available_count
  FROM public.books c
  WHERE c.work_id = req_work
    AND c.library_id IS NOT DISTINCT FROM req_lib
    AND COALESCE(c.availability, 'available') = 'available';

  SELECT min(r.due_at) INTO next_due
  FROM public.rentals r
  JOIN public.books c ON c.id = r.book_id
  WHERE c.work_id = req_work
    AND c.library_id IS NOT DISTINCT FROM req_lib
    AND r.returned_at IS NULL
    AND COALESCE(r.tracking_status, 'requested') = 'delivered';

  RETURN jsonb_build_object(
    'out_of_stock', available_count = 0,
    'due_at', next_due
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.rent_book(_book_id uuid, _address text DEFAULT NULL::text, _phone text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  cur_addr text;
  clean_addr text;
  clean_phone text;
  btitle text;
  blib uuid;
  bwork uuid;
  target_book uuid;
  price constant numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF public.is_user_restricted(auth.uid()) THEN
    RAISE EXCEPTION 'Your account has been restricted by an administrator. Contact your library for help.';
  END IF;

  SELECT address INTO cur_addr FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
  SELECT title, library_id, work_id INTO btitle, blib, bwork FROM public.books WHERE id = _book_id;
  IF btitle IS NULL THEN RAISE EXCEPTION 'Book not found'; END IF;

  IF EXISTS (
    SELECT 1
    FROM public.rentals r
    JOIN public.books c ON c.id = r.book_id
    WHERE r.user_id = auth.uid()
      AND r.returned_at IS NULL
      AND r.tracking_status IN ('requested', 'approved', 'delivered', 'reserved')
      AND c.work_id = bwork
      AND c.library_id IS NOT DISTINCT FROM blib
  ) THEN
    RAISE EXCEPTION 'You already have an active request or rental for this book';
  END IF;

  -- Prefer the clicked copy when free, otherwise pick another free copy of the same work in the same library.
  SELECT c.id INTO target_book
  FROM public.books c
  WHERE c.work_id = bwork
    AND c.library_id IS NOT DISTINCT FROM blib
    AND COALESCE(c.availability, 'available') = 'available'
  ORDER BY CASE WHEN c.id = _book_id THEN 0 ELSE 1 END,
           CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN c.shelf_code::integer END NULLS LAST,
           c.shelf_code NULLS LAST
  LIMIT 1
  FOR UPDATE;

  IF target_book IS NULL THEN
    RAISE EXCEPTION 'All copies are currently out';
  END IF;

  clean_addr := NULLIF(trim(COALESCE(_address, '')), '');
  clean_phone := NULLIF(trim(COALESCE(_phone, '')), '');

  INSERT INTO public.rentals (user_id, book_id, price_paid, fine_amount, delivery_address, tracking_status)
  VALUES (auth.uid(), target_book, price, 0, COALESCE(clean_addr, cur_addr), 'requested');

  UPDATE public.profiles
     SET address = COALESCE(clean_addr, address),
         phone = COALESCE(clean_phone, phone),
         wallet_balance = 0,
         updated_at = now()
   WHERE id = auth.uid();

  INSERT INTO public.library_memberships (user_id, library_id)
  VALUES (auth.uid(), blib)
  ON CONFLICT (user_id, library_id) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'price', price, 'book_id', target_book);
END;
$function$;

CREATE OR REPLACE FUNCTION public.librarian_mark_rented(_rental_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE lib uuid; bid uuid;
BEGIN
  SELECT r.book_id, b.library_id INTO bid, lib
    FROM public.rentals r JOIN public.books b ON b.id = r.book_id
   WHERE r.id = _rental_id;
  IF bid IS NULL THEN RAISE EXCEPTION 'Rental not found'; END IF;
  IF NOT public.is_staff_for_library(lib) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  UPDATE public.rentals
     SET tracking_status = 'delivered', returned_at = NULL
   WHERE id = _rental_id;
  UPDATE public.books
     SET availability = 'rented', updated_at = now()
   WHERE id = bid AND COALESCE(availability, 'available') <> 'out_of_stock';
  RETURN jsonb_build_object('ok', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.librarian_mark_returned(_rental_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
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

  UPDATE public.books
     SET availability = 'available', updated_at = now()
   WHERE id = r.book_id AND COALESCE(availability, 'available') = 'rented';

  RETURN jsonb_build_object('ok', true, 'fine', 0, 'days_over', 0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.librarian_log_rental(_user_id uuid, _book_id uuid, _rented_at timestamp with time zone DEFAULT now(), _due_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _returned_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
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
  UPDATE public.books
     SET availability = CASE WHEN _returned_at IS NULL THEN 'rented' ELSE 'available' END,
         updated_at = now()
   WHERE id = _book_id AND COALESCE(availability, 'available') <> 'out_of_stock';
  INSERT INTO public.library_memberships (user_id, library_id)
  VALUES (_user_id, lib)
  ON CONFLICT (user_id, library_id) DO NOTHING;
  RETURN jsonb_build_object('ok', true, 'rental_id', new_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.home_data(_library_id uuid DEFAULT NULL::uuid, _latest_limit integer DEFAULT 60, _popular_limit integer DEFAULT 5)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  total_books bigint;
  latest_books jsonb;
  popular_books jsonb;
  genres jsonb;
  writers jsonb;
  languages jsonb;
  popular_ids uuid[];
  fallback_ids uuid[];
  combined_ids uuid[];
BEGIN
  SELECT count(*) INTO total_books
  FROM public.books
  WHERE _library_id IS NULL OR library_id = _library_id;

  SELECT COALESCE(array_agg(id ORDER BY shelf_code NULLS LAST, title), ARRAY[]::uuid[])
    INTO popular_ids
  FROM (
    SELECT DISTINCT ON (bw.work_id) bw.id, bw.work_id, bw.shelf_code, bw.title
      FROM public.book_works bw
     WHERE bw.is_popular = true
       AND (_library_id IS NULL OR bw.library_id = _library_id)
       AND COALESCE(bw.copies_available, 0) > 0
     ORDER BY bw.work_id, bw.shelf_code NULLS LAST, bw.title
  ) q;

  SELECT COALESCE(array_agg(work_id ORDER BY cnt DESC), ARRAY[]::uuid[])
    INTO fallback_ids
  FROM (
    SELECT b.work_id, count(*) AS cnt
      FROM public.rentals r
      JOIN public.books b ON b.id = r.book_id
     WHERE _library_id IS NULL OR b.library_id = _library_id
     GROUP BY b.work_id
  ) q
  WHERE NOT (work_id = ANY(popular_ids));

  combined_ids := popular_ids || fallback_ids;

  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY array_position(combined_ids, b.id)), '[]'::jsonb)
    INTO popular_books
  FROM (
    SELECT bw.* FROM public.book_works bw
    WHERE bw.id = ANY(combined_ids)
      AND (_library_id IS NULL OR bw.library_id = _library_id)
      AND COALESCE(bw.copies_available, 0) > 0
    ORDER BY array_position(combined_ids, bw.id)
    LIMIT _popular_limit
  ) b;

  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY b.created_at DESC), '[]'::jsonb)
    INTO latest_books
  FROM (
    SELECT bw.* FROM public.book_works bw
    WHERE _library_id IS NULL OR bw.library_id = _library_id
    ORDER BY bw.created_at DESC
    LIMIT _latest_limit
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', genre, 'ml', genre_ml, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO genres
  FROM (
    SELECT genre, max(genre_ml) AS genre_ml, count(*) AS c
      FROM public.books
     WHERE (_library_id IS NULL OR library_id = _library_id) AND genre IS NOT NULL AND genre <> ''
     GROUP BY genre
  ) g;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', author, 'ml', author_ml, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO writers
  FROM (
    SELECT author, max(author_ml) AS author_ml, count(*) AS c
      FROM public.books
     WHERE (_library_id IS NULL OR library_id = _library_id) AND author IS NOT NULL AND author <> ''
     GROUP BY author
  ) w;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', language, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO languages
  FROM (
    SELECT language, count(*) AS c
      FROM public.books
     WHERE (_library_id IS NULL OR library_id = _library_id) AND language IS NOT NULL AND language <> ''
     GROUP BY language
  ) l;

  RETURN jsonb_build_object(
    'total', total_books,
    'latest', latest_books,
    'popular', popular_books,
    'genres', genres,
    'writers', writers,
    'languages', languages
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;