ALTER TABLE public.books ADD COLUMN IF NOT EXISTS isbn text;
CREATE INDEX IF NOT EXISTS books_isbn_idx ON public.books (isbn) WHERE isbn IS NOT NULL;