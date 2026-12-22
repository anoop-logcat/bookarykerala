CREATE OR REPLACE FUNCTION public.book_copies_for_work(_work_id uuid)
 RETURNS TABLE(id uuid, shelf_code text, availability text, library_id uuid)
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
  WITH anchor AS (
    SELECT work_id, library_id FROM public.books WHERE id = _work_id OR work_id = _work_id LIMIT 1
  )
  SELECT c.id,
         c.shelf_code,
         CASE
           WHEN COALESCE(c.availability, 'available') <> 'available' THEN c.availability
           WHEN EXISTS (
             SELECT 1 FROM public.rental_status_public r
             WHERE r.book_id = c.id
               AND r.returned_at IS NULL
               AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved')
           ) THEN 'out_of_stock'
           ELSE 'available'
         END AS availability,
         c.library_id
  FROM public.books c
  JOIN anchor a
    ON c.work_id IS NOT DISTINCT FROM a.work_id
   AND c.library_id IS NOT DISTINCT FROM a.library_id
  ORDER BY
    CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN (c.shelf_code)::int END NULLS LAST,
    c.shelf_code NULLS LAST;
$function$;

GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;