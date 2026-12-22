ALTER TABLE public.book_metadata_matches
  ADD COLUMN IF NOT EXISTS sources text[] NOT NULL DEFAULT '{dc}',
  ADD COLUMN IF NOT EXISTS used_at timestamptz,
  ADD COLUMN IF NOT EXISTS done_at timestamptz;