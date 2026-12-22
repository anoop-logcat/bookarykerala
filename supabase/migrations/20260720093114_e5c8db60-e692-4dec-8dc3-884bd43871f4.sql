
-- 1) Scope popular fallback by library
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
  FROM public.book_works
  WHERE _library_id IS NULL OR library_id = _library_id;

  SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::uuid[]) INTO out_ids
  FROM (
    SELECT b.work_id AS id
      FROM public.rentals r
      JOIN public.books b ON b.id = r.book_id
     WHERE r.returned_at IS NULL AND r.tracking_status <> 'reserved'
       AND (_library_id IS NULL OR b.library_id = _library_id)
    UNION
    SELECT work_id AS id FROM public.books
      WHERE availability IN ('out_of_stock','rented')
        AND (_library_id IS NULL OR library_id = _library_id)
  ) u;

  SELECT COALESCE(array_agg(id ORDER BY shelf_code NULLS LAST, title), ARRAY[]::uuid[])
    INTO popular_ids
  FROM (
    SELECT DISTINCT ON (bw.work_id) bw.id, bw.work_id, bw.shelf_code, bw.title
      FROM public.book_works bw
     WHERE bw.is_popular = true
       AND (_library_id IS NULL OR bw.library_id = _library_id)
       AND NOT (bw.id = ANY(out_ids))
     ORDER BY bw.work_id, bw.shelf_code NULLS LAST, bw.title
  ) q;

  -- Fallback: rentals from within the selected library only.
  SELECT COALESCE(array_agg(work_id ORDER BY cnt DESC), ARRAY[]::uuid[])
    INTO fallback_ids
  FROM (
    SELECT b.work_id, count(*) AS cnt
      FROM public.rentals r
      JOIN public.books b ON b.id = r.book_id
     WHERE _library_id IS NULL OR b.library_id = _library_id
     GROUP BY b.work_id
  ) q
  WHERE NOT (work_id = ANY(out_ids)) AND NOT (work_id = ANY(popular_ids));

  combined_ids := popular_ids || fallback_ids;

  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY array_position(combined_ids, b.id)), '[]'::jsonb)
    INTO popular_books
  FROM (
    SELECT bw.* FROM public.book_works bw
    WHERE bw.id = ANY(combined_ids)
      AND (_library_id IS NULL OR bw.library_id = _library_id)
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
      FROM public.book_works
     WHERE (_library_id IS NULL OR library_id = _library_id) AND genre IS NOT NULL AND genre <> ''
     GROUP BY genre
  ) g;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', author, 'ml', author_ml, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO writers
  FROM (
    SELECT author, max(author_ml) AS author_ml, count(*) AS c
      FROM public.book_works
     WHERE (_library_id IS NULL OR library_id = _library_id) AND author IS NOT NULL AND author <> ''
     GROUP BY author
  ) w;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', language, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO languages
  FROM (
    SELECT language, count(*) AS c
      FROM public.book_works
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

-- 2) De-dup reading_diary (keep newest per user+book)
DELETE FROM public.reading_diary d
USING public.reading_diary d2
WHERE d.book_id IS NOT NULL
  AND d.user_id = d2.user_id
  AND d.book_id = d2.book_id
  AND (d.created_at < d2.created_at OR (d.created_at = d2.created_at AND d.id < d2.id));

-- 3) De-dup reviews (keep newest per user+book)
DELETE FROM public.reviews r
USING public.reviews r2
WHERE r.user_id = r2.user_id
  AND r.book_id = r2.book_id
  AND (r.created_at < r2.created_at OR (r.created_at = r2.created_at AND r.id < r2.id));
