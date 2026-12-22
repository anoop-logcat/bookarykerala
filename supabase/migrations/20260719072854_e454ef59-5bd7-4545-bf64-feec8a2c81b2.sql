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
  ), ARRAY[]::text[]) AS copy_shelf_codes,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', c.id, 'shelf_code', c.shelf_code, 'availability', c.availability) ORDER BY CASE WHEN c.shelf_code ~ '^[0-9]+$' THEN c.shelf_code::int END NULLS LAST, c.shelf_code NULLS LAST)
    FROM public.books c
    WHERE c.work_id = b.work_id AND c.library_id IS NOT DISTINCT FROM b.library_id
  ), '[]'::jsonb) AS copy_racks
FROM public.books b
WHERE b.id = b.work_id;

ALTER VIEW public.book_works SET (security_invoker = on);
GRANT SELECT ON public.book_works TO anon, authenticated;