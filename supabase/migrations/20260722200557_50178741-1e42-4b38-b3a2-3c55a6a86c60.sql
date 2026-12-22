
CREATE OR REPLACE FUNCTION public.merge_book_copies(_ids uuid[], _overrides jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  canonical uuid;
  updated int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  IF _ids IS NULL OR array_length(_ids, 1) IS NULL OR array_length(_ids, 1) < 2 THEN
    RAISE EXCEPTION 'Select at least two books to merge';
  END IF;

  SELECT work_id INTO canonical
  FROM public.books
  WHERE id = ANY(_ids) AND work_id IS NOT NULL
  GROUP BY work_id
  ORDER BY count(*) DESC
  LIMIT 1;

  IF canonical IS NULL THEN
    canonical := gen_random_uuid();
  END IF;

  UPDATE public.books
  SET work_id = canonical, updated_at = now()
  WHERE id = ANY(_ids) AND (work_id IS DISTINCT FROM canonical);
  GET DIAGNOSTICS updated = ROW_COUNT;

  IF _overrides IS NOT NULL AND jsonb_typeof(_overrides) = 'object' THEN
    UPDATE public.books SET
      title       = COALESCE(NULLIF(_overrides->>'title', ''), title),
      title_ml    = CASE WHEN _overrides ? 'title_ml'    THEN NULLIF(_overrides->>'title_ml','')    ELSE title_ml    END,
      author      = COALESCE(NULLIF(_overrides->>'author',''), author),
      author_ml   = CASE WHEN _overrides ? 'author_ml'   THEN NULLIF(_overrides->>'author_ml','')   ELSE author_ml   END,
      cover_url   = CASE WHEN _overrides ? 'cover_url'   THEN NULLIF(_overrides->>'cover_url','')   ELSE cover_url   END,
      description = CASE WHEN _overrides ? 'description' THEN NULLIF(_overrides->>'description','') ELSE description END,
      publisher   = CASE WHEN _overrides ? 'publisher'   THEN NULLIF(_overrides->>'publisher','')   ELSE publisher   END,
      genre       = COALESCE(NULLIF(_overrides->>'genre',''), genre),
      genre_ml    = CASE WHEN _overrides ? 'genre_ml'    THEN NULLIF(_overrides->>'genre_ml','')    ELSE genre_ml    END,
      language    = CASE WHEN _overrides ? 'language'    THEN NULLIF(_overrides->>'language','')    ELSE language    END,
      published_year = CASE WHEN _overrides ? 'published_year' THEN NULLIF(_overrides->>'published_year','')::int  ELSE published_year END,
      pages          = CASE WHEN _overrides ? 'pages'          THEN NULLIF(_overrides->>'pages','')::int           ELSE pages          END,
      updated_at = now()
    WHERE id = ANY(_ids);
  END IF;

  RETURN jsonb_build_object('ok', true, 'work_id', canonical, 'updated', updated);
END;
$$;

REVOKE ALL ON FUNCTION public.merge_book_copies(uuid[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[], jsonb) TO authenticated;
