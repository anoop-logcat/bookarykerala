CREATE OR REPLACE FUNCTION public.library_inventory_overview()
RETURNS TABLE (
  library_id uuid,
  library_name text,
  copies bigint,
  unique_titles bigint,
  copies_out bigint,
  copies_available bigint,
  pending_requests bigint,
  active_rentals bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    l.id,
    l.name,
    COALESCE(b.copies, 0),
    COALESCE(b.unique_titles, 0),
    COALESCE(r.copies_out, 0),
    GREATEST(COALESCE(b.copies, 0) - COALESCE(r.copies_out, 0), 0),
    COALESCE(r.pending_requests, 0),
    COALESCE(r.active_rentals, 0)
  FROM public.libraries l
  LEFT JOIN (
    SELECT bb.library_id,
           COUNT(*)::bigint AS copies,
           COUNT(DISTINCT COALESCE(bb.work_id, bb.id))::bigint AS unique_titles
    FROM public.books bb
    GROUP BY bb.library_id
  ) b ON b.library_id = l.id
  LEFT JOIN (
    SELECT bk.library_id,
           COUNT(*) FILTER (WHERE rr.returned_at IS NULL AND rr.tracking_status = 'requested')::bigint AS pending_requests,
           COUNT(*) FILTER (WHERE rr.returned_at IS NULL)::bigint AS active_rentals,
           COUNT(*) FILTER (WHERE rr.returned_at IS NULL AND rr.tracking_status IN ('delivered','return_requested'))::bigint AS copies_out
    FROM public.rentals rr
    JOIN public.books bk ON bk.id = rr.book_id
    GROUP BY bk.library_id
  ) r ON r.library_id = l.id
  WHERE public.has_role(auth.uid(), 'admin'::app_role)
     OR public.is_staff_for_library(l.id)
  ORDER BY l.name;
$$;

REVOKE ALL ON FUNCTION public.library_inventory_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;