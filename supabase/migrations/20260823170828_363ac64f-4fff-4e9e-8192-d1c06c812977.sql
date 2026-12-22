CREATE OR REPLACE FUNCTION public.has_role_in_library(_user_id uuid, _role app_role, _library_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
      AND library_id IS NOT NULL
      AND library_id = _library_id
  ) OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'admin'::public.app_role
  );
$function$;

ALTER TABLE public.user_roles
  DROP CONSTRAINT IF EXISTS user_roles_librarian_requires_library;
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_librarian_requires_library
  CHECK (role <> 'librarian'::public.app_role OR library_id IS NOT NULL);