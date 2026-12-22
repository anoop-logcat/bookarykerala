
CREATE OR REPLACE VIEW public.rental_status_public AS
  SELECT r.book_id, r.due_at, r.returned_at, r.tracking_status
  FROM public.rentals r;

GRANT SELECT ON public.rental_status_public TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.genre_facets(_library_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(genre text, genre_ml text, count bigint)
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
  SELECT b.genre, b.genre_ml, count(*) AS count
  FROM public.books b
  WHERE (_library_id IS NULL OR b.library_id = _library_id)
    AND b.genre IS NOT NULL AND btrim(b.genre) <> ''
  GROUP BY b.genre, b.genre_ml
  ORDER BY count(*) DESC
$function$;

CREATE OR REPLACE FUNCTION public.book_availability(_book_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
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
    AND COALESCE(c.availability, 'available') = 'available'
    AND NOT EXISTS (
      SELECT 1 FROM public.rental_status_public r
      WHERE r.book_id = c.id
        AND r.returned_at IS NULL
        AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved')
    );

  SELECT min(r.due_at) INTO next_due
  FROM public.rental_status_public r
  JOIN public.books c ON c.id = r.book_id
  WHERE c.work_id = req_work
    AND c.library_id IS NOT DISTINCT FROM req_lib
    AND r.returned_at IS NULL
    AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved');

  RETURN jsonb_build_object(
    'out_of_stock', available_count = 0,
    'due_at', next_due
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.home_data(_library_id uuid DEFAULT NULL::uuid, _latest_limit integer DEFAULT 60, _popular_limit integer DEFAULT 5)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY INVOKER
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
      FROM public.rental_status_public r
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

GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
