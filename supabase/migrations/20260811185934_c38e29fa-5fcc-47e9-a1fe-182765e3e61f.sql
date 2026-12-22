CREATE OR REPLACE FUNCTION public.genre_facets(_library_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(genre text, genre_ml text, count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT b.genre, b.genre_ml, count(*) AS count
  FROM public.books b
  WHERE (_library_id IS NULL OR b.library_id = _library_id)
    AND b.genre IS NOT NULL AND btrim(b.genre) <> ''
  GROUP BY b.genre, b.genre_ml
  ORDER BY count(*) DESC
$function$;