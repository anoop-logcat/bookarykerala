-- Run once in your own backend SQL Editor: adds the "Hide from users" switch for libraries.
ALTER TABLE public.libraries ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
