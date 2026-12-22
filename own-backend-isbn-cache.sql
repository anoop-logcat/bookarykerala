-- Run once in your own backend SQL Editor: lets Bookary remember ISBNs of books already added.
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS isbn text;
CREATE INDEX IF NOT EXISTS books_isbn_idx ON public.books (isbn) WHERE isbn IS NOT NULL;
