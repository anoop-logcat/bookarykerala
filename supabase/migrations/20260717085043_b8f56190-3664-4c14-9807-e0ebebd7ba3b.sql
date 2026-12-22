-- Cross-library isolation: staff notifications must be scoped to the target library.
-- Previously _fanout_staff_notify blasted every admin+librarian regardless of library,
-- so librarians for library A received rental/return alerts for library B.
CREATE OR REPLACE FUNCTION public._fanout_staff_notify(
  _library_id uuid, _kind text, _title text, _body text, _book_id uuid, _link text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT DISTINCT ur.user_id
    FROM public.user_roles ur
    WHERE
      -- Admins always see every library
      ur.role = 'admin'::public.app_role
      OR (
        -- Librarians only see events for a library they manage.
        -- A librarian row with library_id IS NULL is a legacy global grant (kept for admins-of-all).
        ur.role = 'librarian'::public.app_role
        AND (_library_id IS NULL OR ur.library_id IS NULL OR ur.library_id = _library_id)
      )
  LOOP
    INSERT INTO public.notifications (user_id, kind, title, body, book_id, link_url)
    VALUES (r.user_id, _kind, _title, _body, _book_id, _link);
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public._fanout_staff_notify(uuid, text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;