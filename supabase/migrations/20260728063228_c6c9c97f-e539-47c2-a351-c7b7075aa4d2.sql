
-- Resolve work_id chains: repeatedly point each book to its parent's work_id
-- until every book points directly at a root (a row where id = work_id).
DO $$
DECLARE
  changed integer := 1;
  guard integer := 0;
BEGIN
  WHILE changed > 0 AND guard < 20 LOOP
    WITH upd AS (
      UPDATE public.books b
         SET work_id = p.work_id
        FROM public.books p
       WHERE b.work_id = p.id
         AND p.work_id IS NOT NULL
         AND p.id <> p.work_id
      RETURNING b.id
    )
    SELECT COUNT(*) INTO changed FROM upd;
    guard := guard + 1;
  END LOOP;
END $$;
