
-- 1) Merge duplicates as copies of the same work (admin only)
CREATE OR REPLACE FUNCTION public.merge_book_copies(_ids uuid[])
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

  -- Prefer an existing work_id shared by any of the rows; else generate one.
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

  RETURN jsonb_build_object('ok', true, 'work_id', canonical, 'updated', updated);
END;
$$;

REVOKE ALL ON FUNCTION public.merge_book_copies(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[]) TO authenticated;

-- 2) Sync books.availability from rentals so cards reflect physical state
CREATE OR REPLACE FUNCTION public.sync_book_availability_from_rental()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target uuid;
  has_active boolean;
BEGIN
  target := COALESCE(NEW.book_id, OLD.book_id);
  IF target IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.rentals r
    WHERE r.book_id = target
      AND r.returned_at IS NULL
      AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved')
  ) INTO has_active;

  UPDATE public.books
  SET availability = CASE WHEN has_active THEN 'rented' ELSE 'available' END,
      updated_at = now()
  WHERE id = target
    AND availability IS DISTINCT FROM (CASE WHEN has_active THEN 'rented' ELSE 'available' END);

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_book_availability_ins ON public.rentals;
DROP TRIGGER IF EXISTS trg_sync_book_availability_upd ON public.rentals;
DROP TRIGGER IF EXISTS trg_sync_book_availability_del ON public.rentals;

CREATE TRIGGER trg_sync_book_availability_ins
AFTER INSERT ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.sync_book_availability_from_rental();

CREATE TRIGGER trg_sync_book_availability_upd
AFTER UPDATE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.sync_book_availability_from_rental();

CREATE TRIGGER trg_sync_book_availability_del
AFTER DELETE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.sync_book_availability_from_rental();

-- Backfill current state so existing books reflect reality immediately
UPDATE public.books b
SET availability = CASE
  WHEN EXISTS (
    SELECT 1 FROM public.rentals r
    WHERE r.book_id = b.id
      AND r.returned_at IS NULL
      AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved')
  ) THEN 'rented' ELSE 'available'
END
WHERE b.availability IS DISTINCT FROM (CASE
  WHEN EXISTS (
    SELECT 1 FROM public.rentals r
    WHERE r.book_id = b.id
      AND r.returned_at IS NULL
      AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved')
  ) THEN 'rented' ELSE 'available'
END);
