CREATE OR REPLACE VIEW public.book_works AS
SELECT id,
    title,
    title_ml,
    author,
    author_ml,
    genre,
    genre_ml,
    rating,
    rent_price,
    cover_color,
    description,
    pages,
    published_year,
    created_at,
    COALESCE(
        CASE WHEN cover_reviewed_at IS NOT NULL THEN cover_url ELSE NULL::text END,
        (SELECT c.cover_url FROM books c
          WHERE c.work_id = b.work_id AND c.cover_reviewed_at IS NOT NULL AND c.cover_url IS NOT NULL
          ORDER BY c.cover_reviewed_at DESC LIMIT 1)) AS cover_url,
    publisher,
    shelf_code,
    language,
    original_author,
    library_id,
    shelf_code_num,
    shelf_no,
    availability,
    updated_at,
    is_popular,
    work_id,
    ((SELECT count(*) FROM books c
       WHERE c.work_id = b.work_id AND NOT c.library_id IS DISTINCT FROM b.library_id))::integer AS copies_total,
    ((SELECT count(*) FROM books c
       WHERE c.work_id = b.work_id AND NOT c.library_id IS DISTINCT FROM b.library_id
         AND COALESCE(c.availability, 'available'::text) = 'available'::text))::integer AS copies_available,
    COALESCE((SELECT array_agg(c.shelf_code ORDER BY (CASE WHEN c.shelf_code ~ '^[0-9]+$'::text THEN c.shelf_code::integer ELSE NULL::integer END), c.shelf_code)
        FROM books c
       WHERE c.work_id = b.work_id AND NOT c.library_id IS DISTINCT FROM b.library_id AND c.shelf_code IS NOT NULL), ARRAY[]::text[]) AS copy_shelf_codes,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'shelf_code', c.shelf_code, 'availability', c.availability) ORDER BY (CASE WHEN c.shelf_code ~ '^[0-9]+$'::text THEN c.shelf_code::integer ELSE NULL::integer END), c.shelf_code)
        FROM books c
       WHERE c.work_id = b.work_id AND NOT c.library_id IS DISTINCT FROM b.library_id), '[]'::jsonb) AS copy_racks,
    (((SELECT count(*) FROM books c
       WHERE c.work_id = b.work_id AND NOT c.library_id IS DISTINCT FROM b.library_id
         AND COALESCE(c.availability, 'available'::text) = 'available'::text)) = 0) AS is_out
   FROM books b
  WHERE id = work_id;

GRANT SELECT ON public.book_works TO anon, authenticated;
GRANT ALL ON public.book_works TO service_role;