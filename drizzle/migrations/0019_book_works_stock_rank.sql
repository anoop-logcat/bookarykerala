-- Catalogue order: on the shelf with a cover (0), on the shelf without a cover (1),
-- lent out (2), out of stock (3). Adds a stock_rank column to the book_works view
-- while keeping every existing column and setting exactly as it is.
-- Safe to run more than once.
DO $$
DECLARE
  def text;
  cut integer;
  opts text;
  marker constant text := 'FROM books b';
  rank_sql constant text := $rank$
    CASE
      WHEN EXISTS (
        SELECT 1 FROM public.books c
         WHERE c.work_id = b.work_id AND NOT c.library_id IS DISTINCT FROM b.library_id
           AND COALESCE(c.availability, 'available') = 'available'
      ) THEN
        CASE WHEN EXISTS (
          SELECT 1 FROM public.books c
           WHERE c.work_id = b.work_id AND c.cover_reviewed_at IS NOT NULL
             AND c.cover_url IS NOT NULL AND c.cover_url <> ''
        ) THEN 0 ELSE 1 END
      WHEN EXISTS (
        SELECT 1 FROM public.books c
         WHERE c.work_id = b.work_id AND NOT c.library_id IS DISTINCT FROM b.library_id
           AND c.availability IN ('rented', 'delivered')
      ) THEN 2
      ELSE 3
    END AS stock_rank
  $rank$;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'book_works' AND column_name = 'stock_rank'
  ) THEN
    RETURN;
  END IF;

  def := pg_get_viewdef('public.book_works'::regclass, true);
  cut := length(def) - position(reverse(marker) in reverse(def)) - length(marker) + 1;
  IF position(marker in def) = 0 OR cut < 1 THEN
    RAISE EXCEPTION 'book_works has an unexpected definition; stock_rank was not added';
  END IF;

  SELECT COALESCE(' WITH (' || array_to_string(reloptions, ', ') || ')', '')
    INTO opts
    FROM pg_class WHERE oid = 'public.book_works'::regclass;

  EXECUTE 'CREATE OR REPLACE VIEW public.book_works' || COALESCE(opts, '') || ' AS '
    || substr(def, 1, cut) || ', ' || rank_sql || ' ' || substr(def, cut + 1);
END
$$;
