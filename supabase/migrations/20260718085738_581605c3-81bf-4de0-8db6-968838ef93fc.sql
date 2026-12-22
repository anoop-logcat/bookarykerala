CREATE OR REPLACE VIEW public.book_works AS
SELECT id, title, title_ml, author, author_ml, genre, genre_ml, rating, rent_price, cover_color, description, pages, published_year, created_at,
  CASE WHEN cover_reviewed_at IS NOT NULL THEN cover_url ELSE NULL END AS cover_url,
  publisher, shelf_code, language, original_author, library_id, shelf_code_num, shelf_no, availability, updated_at, is_popular, work_id,
  ((SELECT count(*) FROM books c WHERE c.work_id = b.work_id))::integer AS copies_total,
  ((SELECT count(*) FROM books c WHERE c.work_id = b.work_id AND COALESCE(c.availability, 'available') = 'available'))::integer AS copies_available
FROM books b
WHERE id = work_id;