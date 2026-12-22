-- Alerts library staff when a reader sends a book suggestion.
-- Admins are alerted about every suggestion; a librarian is alerted when the
-- reader is a member of their library (the same suggestions they can see).
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.notify_staff_new_suggestion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  requester text;
  onboarding boolean;
BEGIN
  IF COALESCE(NEW.status, 'pending') <> 'pending' THEN
    RETURN NEW;
  END IF;
  BEGIN
    onboarding := NEW.author IS NOT DISTINCT FROM 'Library Onboarding'
      OR COALESCE(NEW.note, '') ILIKE '%[NEW LIBRARY ONBOARDING SUGGESTION]%';
    requester := public._actor_name(NEW.user_id);
    FOR r IN
      SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
      WHERE ur.user_id <> NEW.user_id
        AND (
          ur.role = 'admin'::public.app_role
          OR (
            NOT onboarding
            AND ur.role = 'librarian'::public.app_role
            AND ur.library_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM public.library_memberships lm
              WHERE lm.user_id = NEW.user_id AND lm.library_id = ur.library_id
            )
          )
        )
    LOOP
      INSERT INTO public.notifications (user_id, kind, title, body, link_url)
      VALUES (
        r.user_id,
        'suggestion_new',
        CASE WHEN onboarding THEN 'New library request: ' ELSE 'New book suggestion: ' END || left(NEW.title, 120),
        requester || ' suggested "' || left(NEW.title, 120) || '"'
          || CASE WHEN NOT onboarding AND COALESCE(NEW.author, '') <> '' THEN ' by ' || left(NEW.author, 80) ELSE '' END
          || '. Open Suggestions to review it.',
        '/admin'
      );
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    -- A failed alert must never stop the suggestion itself from being saved.
    NULL;
  END;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_staff_new_suggestion() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_notify_staff_new_suggestion
AFTER INSERT ON public.book_suggestions
FOR EACH ROW EXECUTE FUNCTION public.notify_staff_new_suggestion();
