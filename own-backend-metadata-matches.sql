-- Run once in your own backend SQL Editor: lets Enrich → Publisher data save check results for all staff.
-- Requires public.has_role(uuid, app_role). Until this runs, results are kept on each device instead.
CREATE TABLE IF NOT EXISTS public.book_metadata_matches (
  book_id uuid PRIMARY KEY REFERENCES public.books(id) ON DELETE CASCADE,
  signature text NOT NULL,
  status text NOT NULL CHECK (status IN ('verified','review','conflict','none')),
  found jsonb,
  checked_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.book_metadata_matches TO authenticated;
GRANT ALL ON public.book_metadata_matches TO service_role;
ALTER TABLE public.book_metadata_matches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff read publisher matches" ON public.book_metadata_matches;
CREATE POLICY "Staff read publisher matches" ON public.book_metadata_matches FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'librarian'));
DROP POLICY IF EXISTS "Staff save publisher matches" ON public.book_metadata_matches;
CREATE POLICY "Staff save publisher matches" ON public.book_metadata_matches FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'librarian'));
DROP POLICY IF EXISTS "Staff update publisher matches" ON public.book_metadata_matches;
CREATE POLICY "Staff update publisher matches" ON public.book_metadata_matches FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'librarian'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'librarian'));
