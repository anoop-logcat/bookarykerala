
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
  out_ids uuid[];
BEGIN
  SELECT count(*) INTO total_books
  FROM public.books
  WHERE _library_id IS NULL OR library_id = _library_id;

  -- Currently unavailable books (active non-reserved rentals OR marked out_of_stock/rented).
  SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::uuid[]) INTO out_ids
  FROM (
    SELECT book_id AS id FROM public.rentals
      WHERE returned_at IS NULL AND tracking_status <> 'reserved'
    UNION
    SELECT id FROM public.books
      WHERE availability IN ('out_of_stock','rented')
  ) u;

  -- Curated popular list (is_popular = true), skip unavailable.
  SELECT COALESCE(array_agg(b.id ORDER BY b.shelf_code NULLS LAST, b.title), ARRAY[]::uuid[])
    INTO popular_ids
  FROM public.books b
  WHERE b.is_popular = true
    AND (_library_id IS NULL OR b.library_id = _library_id)
    AND NOT (b.id = ANY(out_ids));

  -- Fallback: most-rented available books, minus already-picked.
  SELECT COALESCE(array_agg(book_id ORDER BY cnt DESC), ARRAY[]::uuid[])
    INTO fallback_ids
  FROM (
    SELECT book_id, count(*) AS cnt FROM public.rentals GROUP BY book_id
  ) q
  WHERE NOT (book_id = ANY(out_ids)) AND NOT (book_id = ANY(popular_ids));

  combined_ids := popular_ids || fallback_ids;

  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY array_position(combined_ids, b.id)), '[]'::jsonb)
    INTO popular_books
  FROM (
    SELECT b.* FROM public.books b
    WHERE b.id = ANY(combined_ids)
      AND (_library_id IS NULL OR b.library_id = _library_id)
    ORDER BY array_position(combined_ids, b.id)
    LIMIT _popular_limit
  ) b;

  -- Top up with latest available if still short.
  IF jsonb_array_length(popular_books) < _popular_limit THEN
    popular_books := popular_books || COALESCE((
      SELECT jsonb_agg(to_jsonb(b))
      FROM (
        SELECT * FROM public.books b
        WHERE (_library_id IS NULL OR b.library_id = _library_id)
          AND NOT (b.id = ANY(COALESCE(combined_ids, ARRAY[]::uuid[])))
          AND NOT (b.id = ANY(out_ids))
        ORDER BY b.created_at DESC
        LIMIT _popular_limit - jsonb_array_length(popular_books)
      ) b
    ), '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY b.created_at DESC), '[]'::jsonb)
    INTO latest_books
  FROM (
    SELECT * FROM public.books
    WHERE _library_id IS NULL OR library_id = _library_id
    ORDER BY created_at DESC
    LIMIT _latest_limit
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', genre, 'ml', genre_ml, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO genres
  FROM (
    SELECT genre, MAX(genre_ml) AS genre_ml, count(*) AS c
    FROM public.books
    WHERE (_library_id IS NULL OR library_id = _library_id) AND genre IS NOT NULL AND genre <> ''
    GROUP BY genre
    ORDER BY c DESC
    LIMIT 200
  ) g;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', author, 'ml', author_ml, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO writers
  FROM (
    SELECT author, MAX(author_ml) AS author_ml, count(*) AS c
    FROM public.books
    WHERE (_library_id IS NULL OR library_id = _library_id) AND author IS NOT NULL AND author <> ''
    GROUP BY author
    ORDER BY c DESC
    LIMIT 200
  ) w;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', language, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO languages
  FROM (
    SELECT language, count(*) AS c
    FROM public.books
    WHERE (_library_id IS NULL OR library_id = _library_id) AND language IS NOT NULL AND language <> ''
    GROUP BY language
    ORDER BY c DESC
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
