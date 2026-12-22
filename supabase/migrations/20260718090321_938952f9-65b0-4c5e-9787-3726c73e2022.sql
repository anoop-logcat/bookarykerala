CREATE OR REPLACE VIEW public.book_works AS
SELECT b.id, b.title, b.title_ml, b.author, b.author_ml, b.genre, b.genre_ml, b.rating, b.rent_price, b.cover_color, b.description, b.pages, b.published_year, b.created_at,
  COALESCE(
    CASE WHEN b.cover_reviewed_at IS NOT NULL THEN b.cover_url END,
    (SELECT c.cover_url FROM books c WHERE c.work_id = b.work_id AND c.cover_reviewed_at IS NOT NULL AND c.cover_url IS NOT NULL ORDER BY c.cover_reviewed_at DESC LIMIT 1)
  ) AS cover_url,
  b.publisher, b.shelf_code, b.language, b.original_author, b.library_id, b.shelf_code_num, b.shelf_no, b.availability, b.updated_at, b.is_popular, b.work_id,
  ((SELECT count(*) FROM books c WHERE c.work_id = b.work_id))::integer AS copies_total,
  ((SELECT count(*) FROM books c WHERE c.work_id = b.work_id AND COALESCE(c.availability, 'available') = 'available'))::integer AS copies_available
FROM books b
WHERE b.id = b.work_id;