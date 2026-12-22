GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon;

CREATE OR REPLACE FUNCTION public.genre_facets(_library_id uuid DEFAULT NULL)
RETURNS TABLE(genre text, genre_ml text, count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.genre, max(b.genre_ml) AS genre_ml, count(*) AS count
  FROM public.books b
  WHERE (_library_id IS NULL OR b.library_id = _library_id)
    AND b.genre IS NOT NULL AND btrim(b.genre) <> ''
  GROUP BY b.genre
  ORDER BY count(*) DESC
$$;

REVOKE ALL ON FUNCTION public.genre_facets(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated, service_role;