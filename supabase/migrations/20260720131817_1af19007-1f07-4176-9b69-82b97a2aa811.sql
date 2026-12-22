
CREATE OR REPLACE FUNCTION public.book_availability(_book_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  req_work uuid;
  req_lib uuid;
  available_count int := 0;
  next_due timestamptz;
BEGIN
  SELECT work_id, library_id INTO req_work, req_lib
  FROM public.books
  WHERE id = _book_id;

  IF req_work IS NULL THEN
    RETURN jsonb_build_object('out_of_stock', false, 'due_at', NULL);
  END IF;

  SELECT count(*) INTO available_count
  FROM public.books c
  WHERE c.work_id = req_work
    AND c.library_id IS NOT DISTINCT FROM req_lib
    AND COALESCE(c.availability, 'available') = 'available'
    AND NOT EXISTS (
      SELECT 1 FROM public.rentals r
      WHERE r.book_id = c.id
        AND r.returned_at IS NULL
        AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved')
    );

  SELECT min(r.due_at) INTO next_due
  FROM public.rentals r
  JOIN public.books c ON c.id = r.book_id
  WHERE c.work_id = req_work
    AND c.library_id IS NOT DISTINCT FROM req_lib
    AND r.returned_at IS NULL
    AND COALESCE(r.tracking_status, 'requested') IN ('requested','approved','delivered','reserved');

  RETURN jsonb_build_object(
    'out_of_stock', available_count = 0,
    'due_at', next_due
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.book_copies_for_work(_work_id uuid)
RETURNS TABLE(id uuid, shelf_code text, availability text, library_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH anchor AS (
    SELECT work_id, library_id FROM public.books WHERE id = _work_id OR work_id = _work_id LIMIT 1
  )
  SELECT c.id,
         c.shelf_code,
         CASE
           WHEN COALESCE(c.availability, 'available') <> 'available' THEN c.availability
           WHEN EXISTS (
             SELECT 1 FROM public.rentals r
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
$$;

CREATE OR REPLACE FUNCTION public.rent_book(_book_id uuid, _address text DEFAULT NULL, _phone text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur_addr text;
  clean_addr text;
  clean_phone text;
  btitle text;
  blib uuid;
  bwork uuid;
  target_book uuid;
  price constant numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF public.is_user_restricted(auth.uid()) THEN
    RAISE EXCEPTION 'Your account has been restricted by an administrator. Contact your library for help.';
  END IF;

  SELECT address INTO cur_addr FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
  SELECT title, library_id, work_id INTO btitle, blib, bwork FROM public.books WHERE id = _book_id;
  IF btitle IS NULL THEN RAISE EXCEPTION 'Book not found'; END IF;

  IF EXISTS (
    SELECT 1
    FROM public.rentals r
    JOIN public.books c ON c.id = r.book_id
    WHERE r.user_id = auth.uid()
      AND r.returned_at IS NULL
      AND r.tracking_status IN ('requested', 'approved', 'delivered', 'reserved')
      AND c.work_id = bwork
      AND c.library_id IS NOT DISTINCT FROM blib
  ) THEN
    RAISE EXCEPTION 'You already have an active request or rental for this book';
  END IF;

  SELECT c.id INTO target_book
  FROM public.books c
  WHERE c.work_id = bwork
    AND c.library_id IS NOT DISTINCT FROM blib
    AND COALESCE(c.availability, 'available') = 'available'
    AND NOT EXISTS (
      SELECT 1 FROM public.rentals r2
      WHERE r2.book_id = c.id
        AND r2.returned_at IS NULL
        AND COALESCE(r2.tracking_status, 'requested') IN ('requested','approved','delivered','reserved')
    )
  ORDER BY CASE WHEN c.id = _book_id THEN 0 ELSE 1 END,
           CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN c.shelf_code::integer END NULLS LAST,
           c.shelf_code NULLS LAST
  LIMIT 1
  FOR UPDATE;

  IF target_book IS NULL THEN
    RAISE EXCEPTION 'All copies are currently out';
  END IF;

  clean_addr := NULLIF(trim(COALESCE(_address, '')), '');
  clean_phone := NULLIF(trim(COALESCE(_phone, '')), '');

  INSERT INTO public.rentals (user_id, book_id, price_paid, fine_amount, delivery_address, tracking_status)
  VALUES (auth.uid(), target_book, price, 0, COALESCE(clean_addr, cur_addr), 'requested');

  UPDATE public.profiles
     SET address = COALESCE(clean_addr, address),
         phone = COALESCE(clean_phone, phone),
         wallet_balance = 0,
         updated_at = now()
   WHERE id = auth.uid();

  INSERT INTO public.library_memberships (user_id, library_id)
  VALUES (auth.uid(), blib)
  ON CONFLICT (user_id, library_id) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'price', price, 'book_id', target_book);
END;
$$;
