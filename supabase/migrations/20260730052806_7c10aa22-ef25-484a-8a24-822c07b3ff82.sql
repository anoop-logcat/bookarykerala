-- 1. Immutable normalizer + generated key on books
CREATE OR REPLACE FUNCTION public.title_key_of(_title text, _author text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN coalesce(_title,'') = '' OR coalesce(_author,'') = '' THEN NULL
    ELSE lower(btrim(regexp_replace(_title, '\s+', ' ', 'g'))) || '|' ||
         lower(btrim(regexp_replace(_author, '\s+', ' ', 'g')))
  END
$$;

ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS title_key text
  GENERATED ALWAYS AS (public.title_key_of(title, author)) STORED;

CREATE INDEX IF NOT EXISTS idx_books_title_key ON public.books(title_key);

-- 2. Shared title-level metadata table
CREATE TABLE IF NOT EXISTS public.title_profiles (
  title_key       text PRIMARY KEY,
  title           text NOT NULL,
  title_ml        text,
  author          text NOT NULL,
  author_ml       text,
  original_author text,
  publisher       text,
  published_year  integer,
  language        text,
  genre           text,
  genre_ml        text,
  pages           integer,
  description     text,
  cover_url       text,
  cover_color     text,
  rating          numeric NOT NULL DEFAULT 0,
  reviews_count   integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.title_profiles TO anon;
GRANT SELECT ON public.title_profiles TO authenticated;
GRANT ALL ON public.title_profiles TO service_role;

ALTER TABLE public.title_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Title profiles are publicly readable"
  ON public.title_profiles FOR SELECT USING (true);

CREATE POLICY "Admins can manage title profiles"
  ON public.title_profiles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP TRIGGER IF EXISTS trg_title_profiles_updated_at ON public.title_profiles;
CREATE TRIGGER trg_title_profiles_updated_at
  BEFORE UPDATE ON public.title_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Sync one title: pool metadata + rating, then push down to sibling copies
CREATE OR REPLACE FUNCTION public.sync_title_profile(_key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  best public.books%ROWTYPE;
  r numeric;
  c integer;
BEGIN
  IF _key IS NULL OR _key = '' THEN RETURN; END IF;

  SELECT * INTO best
  FROM public.books b
  WHERE b.title_key = _key
  ORDER BY
      (CASE WHEN coalesce(b.cover_url,'')   <> '' THEN 1 ELSE 0 END)
    + (CASE WHEN coalesce(b.description,'') <> '' THEN 1 ELSE 0 END)
    + (CASE WHEN coalesce(b.publisher,'')   <> '' THEN 1 ELSE 0 END)
    + (CASE WHEN coalesce(b.title_ml,'')    <> '' THEN 1 ELSE 0 END)
    + (CASE WHEN coalesce(b.author_ml,'')   <> '' THEN 1 ELSE 0 END) DESC,
    b.updated_at DESC NULLS LAST,
    b.created_at ASC
  LIMIT 1;

  IF best.id IS NULL THEN
    DELETE FROM public.title_profiles WHERE title_key = _key;
    RETURN;
  END IF;

  SELECT round(avg(rv.rating)::numeric, 2), count(*)
    INTO r, c
  FROM public.reviews rv
  JOIN public.books b2 ON b2.id = rv.book_id
  WHERE b2.title_key = _key;

  INSERT INTO public.title_profiles AS t (
    title_key, title, title_ml, author, author_ml, original_author,
    publisher, published_year, language, genre, genre_ml, pages,
    description, cover_url, cover_color, rating, reviews_count
  ) VALUES (
    _key, best.title, best.title_ml, best.author, best.author_ml, best.original_author,
    best.publisher, best.published_year, best.language, best.genre, best.genre_ml, best.pages,
    best.description, best.cover_url, best.cover_color, coalesce(r, 0), coalesce(c, 0)
  )
  ON CONFLICT (title_key) DO UPDATE SET
    title           = excluded.title,
    author          = excluded.author,
    title_ml        = coalesce(nullif(excluded.title_ml,''),        t.title_ml),
    author_ml       = coalesce(nullif(excluded.author_ml,''),       t.author_ml),
    original_author = coalesce(nullif(excluded.original_author,''), t.original_author),
    publisher       = coalesce(nullif(excluded.publisher,''),       t.publisher),
    published_year  = coalesce(excluded.published_year,             t.published_year),
    language        = coalesce(nullif(excluded.language,''),        t.language),
    genre           = coalesce(nullif(excluded.genre,''),           t.genre),
    genre_ml        = coalesce(nullif(excluded.genre_ml,''),        t.genre_ml),
    pages           = coalesce(excluded.pages,                      t.pages),
    description     = coalesce(nullif(excluded.description,''),     t.description),
    cover_url       = coalesce(nullif(excluded.cover_url,''),       t.cover_url),
    cover_color     = coalesce(nullif(excluded.cover_color,''),     t.cover_color),
    rating          = excluded.rating,
    reviews_count   = excluded.reviews_count,
    updated_at      = now();

  -- Push shared metadata down onto every copy that is missing it (all libraries)
  PERFORM set_config('app.title_sync', '1', true);

  UPDATE public.books b SET
    title_ml        = coalesce(nullif(b.title_ml,''),        p.title_ml),
    author_ml       = coalesce(nullif(b.author_ml,''),       p.author_ml),
    original_author = coalesce(nullif(b.original_author,''), p.original_author),
    publisher       = coalesce(nullif(b.publisher,''),       p.publisher),
    published_year  = coalesce(b.published_year,             p.published_year),
    language        = coalesce(nullif(b.language,''),        p.language),
    genre           = CASE WHEN coalesce(b.genre,'') = '' THEN coalesce(p.genre, b.genre) ELSE b.genre END,
    genre_ml        = coalesce(nullif(b.genre_ml,''),        p.genre_ml),
    pages           = coalesce(b.pages,                      p.pages),
    description     = coalesce(nullif(b.description,''),     p.description),
    cover_url       = coalesce(nullif(b.cover_url,''),       p.cover_url),
    rating          = CASE WHEN p.reviews_count > 0 THEN p.rating ELSE b.rating END
  FROM public.title_profiles p
  WHERE p.title_key = _key
    AND b.title_key = _key
    AND (
         coalesce(b.title_ml,'')        IS DISTINCT FROM coalesce(nullif(b.title_ml,''),        p.title_ml)
      OR coalesce(b.author_ml,'')       IS DISTINCT FROM coalesce(nullif(b.author_ml,''),       p.author_ml)
      OR coalesce(b.original_author,'') IS DISTINCT FROM coalesce(nullif(b.original_author,''), p.original_author)
      OR coalesce(b.publisher,'')       IS DISTINCT FROM coalesce(nullif(b.publisher,''),       p.publisher)
      OR b.published_year               IS DISTINCT FROM coalesce(b.published_year,             p.published_year)
      OR coalesce(b.language,'')        IS DISTINCT FROM coalesce(nullif(b.language,''),        p.language)
      OR coalesce(b.genre_ml,'')        IS DISTINCT FROM coalesce(nullif(b.genre_ml,''),        p.genre_ml)
      OR b.pages                        IS DISTINCT FROM coalesce(b.pages,                      p.pages)
      OR coalesce(b.description,'')     IS DISTINCT FROM coalesce(nullif(b.description,''),     p.description)
      OR coalesce(b.cover_url,'')       IS DISTINCT FROM coalesce(nullif(b.cover_url,''),       p.cover_url)
      OR (p.reviews_count > 0 AND b.rating IS DISTINCT FROM p.rating)
    );

  PERFORM set_config('app.title_sync', '', true);
END; $$;

REVOKE ALL ON FUNCTION public.sync_title_profile(text) FROM PUBLIC, anon;

-- 4. Keep the shared layer fresh when books change
CREATE OR REPLACE FUNCTION public.books_sync_title_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.title_sync', true), '') = '1' THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.sync_title_profile(OLD.title_key);
    RETURN NULL;
  END IF;

  PERFORM public.sync_title_profile(NEW.title_key);
  IF TG_OP = 'UPDATE' AND OLD.title_key IS DISTINCT FROM NEW.title_key THEN
    PERFORM public.sync_title_profile(OLD.title_key);
  END IF;
  RETURN NULL;
END; $$;

DROP TRIGGER IF EXISTS trg_books_sync_title_profile ON public.books;
CREATE TRIGGER trg_books_sync_title_profile
  AFTER INSERT OR UPDATE OR DELETE ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.books_sync_title_profile();

-- 5. Pool ratings when reviews change
CREATE OR REPLACE FUNCTION public.reviews_sync_title_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text;
BEGIN
  SELECT title_key INTO k FROM public.books
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.book_id ELSE NEW.book_id END;
  PERFORM public.sync_title_profile(k);
  RETURN NULL;
END; $$;

DROP TRIGGER IF EXISTS trg_reviews_sync_title_profile ON public.reviews;
CREATE TRIGGER trg_reviews_sync_title_profile
  AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.reviews_sync_title_profile();

-- 6. Backfill existing catalogue
DO $$
DECLARE k text;
BEGIN
  FOR k IN SELECT DISTINCT title_key FROM public.books WHERE title_key IS NOT NULL LOOP
    PERFORM public.sync_title_profile(k);
  END LOOP;
END $$;