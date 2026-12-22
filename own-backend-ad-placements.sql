-- Run once in the bookary.in backend SQL Editor.
-- Lets admins choose which pages each sponsor ad appears on (empty = every reader page).
ALTER TABLE public.advertisements ADD COLUMN IF NOT EXISTS placements text[] NOT NULL DEFAULT '{}'::text[];
