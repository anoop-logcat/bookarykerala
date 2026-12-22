
CREATE INDEX IF NOT EXISTS books_work_library_idx ON public.books (work_id, library_id);
CREATE INDEX IF NOT EXISTS books_work_library_avail_idx ON public.books (work_id, library_id) WHERE COALESCE(availability, 'available') = 'available';
CREATE INDEX IF NOT EXISTS books_library_created_id_idx ON public.books (library_id, created_at DESC, id);
ANALYZE public.books;
