
DROP VIEW IF EXISTS public.rental_status_public;

CREATE TABLE IF NOT EXISTS public.rental_status_public (
  rental_id uuid PRIMARY KEY,
  book_id uuid NOT NULL,
  due_at timestamptz,
  returned_at timestamptz,
  tracking_status text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.rental_status_public TO anon, authenticated;
GRANT ALL ON public.rental_status_public TO service_role;
ALTER TABLE public.rental_status_public ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Loan status readable by all" ON public.rental_status_public;
CREATE POLICY "Loan status readable by all" ON public.rental_status_public
  FOR SELECT TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS rental_status_public_book_id_idx ON public.rental_status_public (book_id);

INSERT INTO public.rental_status_public (rental_id, book_id, due_at, returned_at, tracking_status)
SELECT r.id, r.book_id, r.due_at, r.returned_at, r.tracking_status
FROM public.rentals r
ON CONFLICT (rental_id) DO UPDATE
  SET book_id = EXCLUDED.book_id,
      due_at = EXCLUDED.due_at,
      returned_at = EXCLUDED.returned_at,
      tracking_status = EXCLUDED.tracking_status,
      updated_at = now();

CREATE OR REPLACE FUNCTION public.sync_rental_status_public()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.rental_status_public WHERE rental_id = OLD.id;
    RETURN OLD;
  END IF;

  INSERT INTO public.rental_status_public (rental_id, book_id, due_at, returned_at, tracking_status)
  VALUES (NEW.id, NEW.book_id, NEW.due_at, NEW.returned_at, NEW.tracking_status)
  ON CONFLICT (rental_id) DO UPDATE
    SET book_id = EXCLUDED.book_id,
        due_at = EXCLUDED.due_at,
        returned_at = EXCLUDED.returned_at,
        tracking_status = EXCLUDED.tracking_status,
        updated_at = now();
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.sync_rental_status_public() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_rental_status_public ON public.rentals;
CREATE TRIGGER trg_sync_rental_status_public
AFTER INSERT OR UPDATE OR DELETE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.sync_rental_status_public();
