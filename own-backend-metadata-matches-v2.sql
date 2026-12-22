-- Run once in your own backend SQL Editor, after own-backend-metadata-matches.sql.
-- Lets Enrich check Chintha and Mathrubhumi automatically and share Used / Done lists with all staff.
ALTER TABLE public.book_metadata_matches
  ADD COLUMN IF NOT EXISTS sources text[] NOT NULL DEFAULT '{dc}',
  ADD COLUMN IF NOT EXISTS used_at timestamptz,
  ADD COLUMN IF NOT EXISTS done_at timestamptz;
