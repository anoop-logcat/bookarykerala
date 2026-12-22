CREATE TABLE public.book_description_drafts (
  book_id uuid PRIMARY KEY REFERENCES public.books(id) ON DELETE CASCADE,
  draft text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review')),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.book_description_drafts TO authenticated;
GRANT ALL ON public.book_description_drafts TO service_role;
ALTER TABLE public.book_description_drafts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_edit_book(_book_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.books b WHERE b.id = _book_id AND b.library_id IS NOT NULL AND public.is_staff_for_library(b.library_id));
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_book(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.can_edit_book(uuid) TO authenticated;

CREATE POLICY "Staff manage description drafts" ON public.book_description_drafts
  FOR ALL TO authenticated
  USING (public.can_edit_book(book_id))
  WITH CHECK (public.can_edit_book(book_id));

CREATE OR REPLACE FUNCTION public.publish_book_description(_book_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d public.book_description_drafts%ROWTYPE;
BEGIN
  IF NOT public.can_edit_book(_book_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT * INTO d FROM public.book_description_drafts WHERE book_id = _book_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No draft to publish'; END IF;
  IF d.status <> 'in_review' THEN RAISE EXCEPTION 'Draft must be reviewed before publishing'; END IF;
  UPDATE public.books SET description = NULLIF(btrim(d.draft), '') WHERE id = _book_id;
  DELETE FROM public.book_description_drafts WHERE book_id = _book_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.publish_book_description(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.publish_book_description(uuid) TO authenticated;