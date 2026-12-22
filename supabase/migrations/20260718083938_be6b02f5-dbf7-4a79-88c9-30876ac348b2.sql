
-- Auto-inherit universal book fields when a new copy of the same title+author is added.
-- Runs BEFORE INSERT so blank fields on the incoming row are filled from an existing copy.

CREATE OR REPLACE FUNCTION public.books_inherit_universal_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  src public.books%ROWTYPE;
BEGIN
  -- Look for an existing book with the same normalized title+author.
  -- Prefer a copy in the same library, then any library, ordered by richest metadata first.
  SELECT * INTO src
  FROM public.books b
  WHERE b.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    AND lower(btrim(regexp_replace(coalesce(b.title,''), '\s+', ' ', 'g'))) =
        lower(btrim(regexp_replace(coalesce(NEW.title,''), '\s+', ' ', 'g')))
    AND lower(btrim(regexp_replace(coalesce(b.author,''), '\s+', ' ', 'g'))) =
        lower(btrim(regexp_replace(coalesce(NEW.author,''), '\s+', ' ', 'g')))
    AND coalesce(NEW.title,'') <> ''
    AND coalesce(NEW.author,'') <> ''
  ORDER BY
    CASE WHEN b.library_id IS NOT DISTINCT FROM NEW.library_id THEN 0 ELSE 1 END,
    (CASE WHEN b.cover_url   IS NOT NULL AND b.cover_url   <> '' THEN 1 ELSE 0 END)
    + (CASE WHEN b.description IS NOT NULL AND b.description <> '' THEN 1 ELSE 0 END)
    + (CASE WHEN b.publisher   IS NOT NULL AND b.publisher   <> '' THEN 1 ELSE 0 END) DESC,
    b.created_at ASC
  LIMIT 1;

  IF src.id IS NULL THEN RETURN NEW; END IF;

  -- Fill only fields that are blank on the incoming row. Never overwrite provided values.
  IF NEW.title_ml        IS NULL OR NEW.title_ml        = '' THEN NEW.title_ml        := src.title_ml;        END IF;
  IF NEW.author_ml       IS NULL OR NEW.author_ml       = '' THEN NEW.author_ml       := src.author_ml;       END IF;
  IF NEW.genre           IS NULL OR NEW.genre           = '' THEN NEW.genre           := src.genre;           END IF;
  IF NEW.genre_ml        IS NULL OR NEW.genre_ml        = '' THEN NEW.genre_ml        := src.genre_ml;        END IF;
  IF NEW.description     IS NULL OR NEW.description     = '' THEN NEW.description     := src.description;     END IF;
  IF NEW.cover_url       IS NULL OR NEW.cover_url       = '' THEN NEW.cover_url       := src.cover_url;       END IF;
  IF NEW.cover_color     IS NULL OR NEW.cover_color     = '' THEN NEW.cover_color     := src.cover_color;     END IF;
  IF NEW.publisher       IS NULL OR NEW.publisher       = '' THEN NEW.publisher       := src.publisher;       END IF;
  IF NEW.language        IS NULL OR NEW.language        = '' THEN NEW.language        := src.language;        END IF;
  IF NEW.original_author IS NULL OR NEW.original_author = '' THEN NEW.original_author := src.original_author; END IF;
  IF NEW.published_year  IS NULL                                 THEN NEW.published_year := src.published_year; END IF;
  IF NEW.pages           IS NULL                                 THEN NEW.pages           := src.pages;           END IF;
  IF NEW.rating          IS NULL                                 THEN NEW.rating          := src.rating;          END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_books_inherit_universal ON public.books;
-- Run after books_set_work_id (alphabetical order of trigger names controls firing order for same event).
CREATE TRIGGER trg_books_inherit_universal
BEFORE INSERT ON public.books
FOR EACH ROW EXECUTE FUNCTION public.books_inherit_universal_fields();
