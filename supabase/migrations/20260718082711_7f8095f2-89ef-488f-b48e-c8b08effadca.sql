
-- 1) Column
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS work_id uuid;

-- 2) Backfill: canonical work_id = earliest copy in each (library, normalized title, normalized author) group
WITH grp AS (
  SELECT id,
    first_value(id) OVER (
      PARTITION BY library_id,
        lower(btrim(regexp_replace(coalesce(title,''), '\s+', ' ', 'g'))),
        lower(btrim(regexp_replace(coalesce(author,''), '\s+', ' ', 'g')))
      ORDER BY created_at NULLS LAST, id
    ) AS canonical_id
  FROM public.books
)
UPDATE public.books b
SET work_id = grp.canonical_id
FROM grp
WHERE grp.id = b.id
  AND (b.work_id IS DISTINCT FROM grp.canonical_id);

CREATE INDEX IF NOT EXISTS books_work_id_idx ON public.books(work_id);

-- 3) Trigger: auto-assign work_id on insert
CREATE OR REPLACE FUNCTION public.books_set_work_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE existing uuid;
BEGIN
  IF NEW.work_id IS NULL THEN
    SELECT work_id INTO existing
    FROM public.books
    WHERE library_id IS NOT DISTINCT FROM NEW.library_id
      AND lower(btrim(regexp_replace(coalesce(title,''), '\s+', ' ', 'g'))) =
          lower(btrim(regexp_replace(coalesce(NEW.title,''), '\s+', ' ', 'g')))
      AND lower(btrim(regexp_replace(coalesce(author,''), '\s+', ' ', 'g'))) =
          lower(btrim(regexp_replace(coalesce(NEW.author,''), '\s+', ' ', 'g')))
    LIMIT 1;
    NEW.work_id := COALESCE(existing, NEW.id);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS books_set_work_id_trg ON public.books;
CREATE TRIGGER books_set_work_id_trg
BEFORE INSERT ON public.books
FOR EACH ROW EXECUTE FUNCTION public.books_set_work_id();

-- 4) View: canonical work rows + copies aggregates (RLS-respecting)
DROP VIEW IF EXISTS public.book_works;
CREATE VIEW public.book_works
WITH (security_invoker = true) AS
SELECT
  b.*,
  (SELECT count(*) FROM public.books c WHERE c.work_id = b.work_id)::int AS copies_total,
  (SELECT count(*) FROM public.books c
    WHERE c.work_id = b.work_id
      AND COALESCE(c.availability, 'available') = 'available')::int AS copies_available
FROM public.books b
WHERE b.id = b.work_id;

GRANT SELECT ON public.book_works TO anon, authenticated;

-- 5) Copies RPC
CREATE OR REPLACE FUNCTION public.book_copies_for_work(_work_id uuid)
RETURNS TABLE(id uuid, shelf_code text, availability text, library_id uuid)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT id, shelf_code, availability, library_id
  FROM public.books
  WHERE work_id = _work_id
  ORDER BY
    CASE WHEN shelf_code ~ '^[0-9]+$' THEN (shelf_code)::int END NULLS LAST,
    shelf_code NULLS LAST;
$$;

REVOKE ALL ON FUNCTION public.book_copies_for_work(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;

-- 6) home_data: dedupe latest/popular by work_id, total counts distinct works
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
    UNION
    SELECT work_id AS id FROM public.books
      WHERE availability IN ('out_of_stock','rented')
  ) u;

  -- Curated popular (dedup by work_id)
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

  SELECT COALESCE(array_agg(work_id ORDER BY cnt DESC), ARRAY[]::uuid[])
    INTO fallback_ids
  FROM (
    SELECT b.work_id, count(*) AS cnt
      FROM public.rentals r
      JOIN public.books b ON b.id = r.book_id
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

  IF jsonb_array_length(popular_books) < _popular_limit THEN
    popular_books := popular_books || COALESCE((
      SELECT jsonb_agg(to_jsonb(b))
      FROM (
        SELECT * FROM public.book_works bw
        WHERE (_library_id IS NULL OR bw.library_id = _library_id)
          AND NOT (bw.id = ANY(COALESCE(combined_ids, ARRAY[]::uuid[])))
          AND NOT (bw.id = ANY(out_ids))
        ORDER BY bw.created_at DESC
        LIMIT _popular_limit - jsonb_array_length(popular_books)
      ) b
    ), '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY b.created_at DESC), '[]'::jsonb)
    INTO latest_books
  FROM (
    SELECT * FROM public.book_works
    WHERE _library_id IS NULL OR library_id = _library_id
    ORDER BY created_at DESC
    LIMIT _latest_limit
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', genre, 'ml', genre_ml, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO genres
  FROM (
    SELECT genre, MAX(genre_ml) AS genre_ml, count(*) AS c
    FROM public.book_works
    WHERE (_library_id IS NULL OR library_id = _library_id) AND genre IS NOT NULL AND genre <> ''
    GROUP BY genre
    ORDER BY c DESC
    LIMIT 200
  ) g;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', author, 'ml', author_ml, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO writers
  FROM (
    SELECT author, MAX(author_ml) AS author_ml, count(*) AS c
    FROM public.book_works
    WHERE (_library_id IS NULL OR library_id = _library_id) AND author IS NOT NULL AND author <> ''
    GROUP BY author
    ORDER BY c DESC
    LIMIT 200
  ) w;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', language, 'count', c) ORDER BY c DESC), '[]'::jsonb)
    INTO languages
  FROM (
    SELECT language, count(*) AS c
    FROM public.book_works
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
