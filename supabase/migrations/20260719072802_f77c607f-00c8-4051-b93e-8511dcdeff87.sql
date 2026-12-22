-- Ensure grouped work rows expose every copy rack/status for copy-aware search.
CREATE OR REPLACE VIEW public.book_works AS
SELECT b.id, b.title, b.title_ml, b.author, b.author_ml, b.genre, b.genre_ml, b.rating, b.rent_price, b.cover_color, b.description, b.pages, b.published_year, b.created_at,
  COALESCE(
    CASE WHEN b.cover_reviewed_at IS NOT NULL THEN b.cover_url END,
    (SELECT c.cover_url FROM public.books c WHERE c.work_id = b.work_id AND c.cover_reviewed_at IS NOT NULL AND c.cover_url IS NOT NULL ORDER BY c.cover_reviewed_at DESC LIMIT 1)
  ) AS cover_url,
  b.publisher, b.shelf_code, b.language, b.original_author, b.library_id, b.shelf_code_num, b.shelf_no, b.availability, b.updated_at, b.is_popular, b.work_id,
  ((SELECT count(*) FROM public.books c WHERE c.work_id = b.work_id AND c.library_id IS NOT DISTINCT FROM b.library_id))::integer AS copies_total,
  ((SELECT count(*) FROM public.books c WHERE c.work_id = b.work_id AND c.library_id IS NOT DISTINCT FROM b.library_id AND COALESCE(c.availability, 'available') = 'available'))::integer AS copies_available,
  COALESCE((
    SELECT array_agg(c.shelf_code ORDER BY CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN c.shelf_code::int END NULLS LAST, c.shelf_code NULLS LAST)
    FROM public.books c
    WHERE c.work_id = b.work_id AND c.library_id IS NOT DISTINCT FROM b.library_id AND c.shelf_code IS NOT NULL
  ), ARRAY[]::text[]) AS copy_shelf_codes
FROM public.books b
WHERE b.id = b.work_id;

ALTER VIEW public.book_works SET (security_invoker = on);
GRANT SELECT ON public.book_works TO anon, authenticated;

-- Copy list is scoped to the selected work's own library and reports all copies.
CREATE OR REPLACE FUNCTION public.book_copies_for_work(_work_id uuid)
RETURNS TABLE(id uuid, shelf_code text, availability text, library_id uuid)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT c.id, c.shelf_code, c.availability, c.library_id
  FROM public.books w
  JOIN public.books c
    ON c.work_id = w.work_id
   AND c.library_id IS NOT DISTINCT FROM w.library_id
  WHERE w.work_id = _work_id OR w.id = _work_id
  ORDER BY
    CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN (c.shelf_code)::int END NULLS LAST,
    c.shelf_code NULLS LAST;
$$;
REVOKE ALL ON FUNCTION public.book_copies_for_work(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;

-- Keep availability tied to real delivered/returned state only.
CREATE OR REPLACE FUNCTION public.rentals_sync_book_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE')
     AND NEW.tracking_status = 'delivered'
     AND NEW.returned_at IS NULL THEN
    UPDATE public.books
       SET availability = 'rented', updated_at = now()
     WHERE id = NEW.book_id AND COALESCE(availability,'available') <> 'out_of_stock';
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.returned_at IS NOT NULL
     AND OLD.returned_at IS NULL THEN
    UPDATE public.books
       SET availability = 'available', updated_at = now()
     WHERE id = NEW.book_id AND COALESCE(availability,'available') <> 'out_of_stock';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rentals_sync_book_availability ON public.rentals;
CREATE TRIGGER trg_rentals_sync_book_availability
AFTER INSERT OR UPDATE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.rentals_sync_book_availability();

-- Reader request: visible status is Requested and it does not mark the book red until staff delivers.
CREATE OR REPLACE FUNCTION public.rent_book(_book_id uuid, _address text DEFAULT NULL::text, _phone text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur_addr text;
  existing_user uuid;
  clean_addr text;
  clean_phone text;
  btitle text;
  blib uuid;
  price constant numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF public.is_user_restricted(auth.uid()) THEN
    RAISE EXCEPTION 'Your account has been restricted by an administrator. Contact your library for help.';
  END IF;

  SELECT address INTO cur_addr FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
  SELECT title, library_id INTO btitle, blib FROM public.books WHERE id = _book_id;
  IF btitle IS NULL THEN RAISE EXCEPTION 'Book not found'; END IF;

  SELECT user_id INTO existing_user
    FROM public.rentals
   WHERE book_id = _book_id AND returned_at IS NULL AND tracking_status = 'delivered'
   FOR UPDATE
   LIMIT 1;
  IF existing_user IS NOT NULL THEN
    IF existing_user = auth.uid() THEN
      RAISE EXCEPTION 'You already have this book rented';
    END IF;
    RAISE EXCEPTION 'Book is currently rented out';
  END IF;

  clean_addr := NULLIF(trim(COALESCE(_address, '')), '');
  clean_phone := NULLIF(trim(COALESCE(_phone, '')), '');
  INSERT INTO public.rentals (user_id, book_id, price_paid, fine_amount, delivery_address, tracking_status)
  VALUES (auth.uid(), _book_id, price, 0, COALESCE(clean_addr, cur_addr), 'requested');

  UPDATE public.profiles
     SET address = COALESCE(clean_addr, address),
         phone = COALESCE(clean_phone, phone),
         wallet_balance = 0,
         updated_at = now()
   WHERE id = auth.uid();
  RETURN jsonb_build_object('ok', true, 'price', price);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.rent_book(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated, service_role;

-- Staff status changes: only requested / approved / delivered are active states.
CREATE OR REPLACE FUNCTION public.librarian_mark_rented(_rental_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE lib uuid;
BEGIN
  SELECT b.library_id INTO lib
    FROM public.rentals r JOIN public.books b ON b.id = r.book_id
   WHERE r.id = _rental_id;
  IF NOT public.is_staff_for_library(lib) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  UPDATE public.rentals
     SET tracking_status = 'delivered', returned_at = NULL
   WHERE id = _rental_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.librarian_mark_rented(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.librarian_log_rental(_user_id uuid, _book_id uuid, _rented_at timestamp with time zone DEFAULT now(), _due_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _returned_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE new_id uuid; due timestamptz; lib uuid;
BEGIN
  SELECT library_id INTO lib FROM public.books WHERE id = _book_id;
  IF NOT public.is_staff_for_library(lib) THEN
    RAISE EXCEPTION 'Not authorized for this library';
  END IF;
  due := COALESCE(_due_at, _rented_at + interval '30 days');
  INSERT INTO public.rentals (user_id, book_id, price_paid, fine_amount, tracking_status, rented_at, due_at, returned_at)
  VALUES (_user_id, _book_id, 0, 0, CASE WHEN _returned_at IS NOT NULL THEN 'returned' ELSE 'delivered' END, _rented_at, due, _returned_at)
  RETURNING id INTO new_id;
  RETURN jsonb_build_object('ok', true, 'rental_id', new_id);
END;
$$;
REVOKE ALL ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) TO authenticated, service_role;

-- Normalize old non-visible active statuses so dashboards show the requested/approved/delivered options only.
ALTER TABLE public.rentals DISABLE TRIGGER trg_rentals_restrict_user_updates;
UPDATE public.rentals SET tracking_status = 'requested' WHERE returned_at IS NULL AND tracking_status IN ('confirmed', 'reserved');
UPDATE public.rentals SET tracking_status = 'delivered' WHERE returned_at IS NULL AND tracking_status = 'rented';
UPDATE public.rentals SET tracking_status = 'returned' WHERE returned_at IS NOT NULL;
ALTER TABLE public.rentals ENABLE TRIGGER trg_rentals_restrict_user_updates;

-- Reconcile book availability from delivered rentals without changing staff out-of-stock decisions.
UPDATE public.books b SET availability = 'rented', updated_at = now()
WHERE COALESCE(b.availability,'available') <> 'out_of_stock'
  AND EXISTS (
    SELECT 1 FROM public.rentals r
    WHERE r.book_id = b.id AND r.returned_at IS NULL AND r.tracking_status = 'delivered'
  );

UPDATE public.books b SET availability = 'available', updated_at = now()
WHERE b.availability = 'rented'
  AND NOT EXISTS (
    SELECT 1 FROM public.rentals r
    WHERE r.book_id = b.id AND r.returned_at IS NULL AND r.tracking_status = 'delivered'
  );