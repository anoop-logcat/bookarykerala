CREATE OR REPLACE FUNCTION public.admin_set_user_role(_email text, _role app_role, _enabled boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  target_id uuid;
  confirmed boolean;
  admin_count integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can manage roles';
  END IF;
  IF _role NOT IN ('admin'::public.app_role, 'librarian'::public.app_role) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only admin and librarian roles can be managed here.');
  END IF;

  SELECT id, email_confirmed_at IS NOT NULL INTO target_id, confirmed
  FROM auth.users WHERE lower(email) = lower(trim(_email)) LIMIT 1;

  IF target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No user with that email. Ask them to sign in once first.');
  END IF;

  IF _enabled AND NOT confirmed THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This account has not confirmed its email yet. Ask them to confirm it first.');
  END IF;

  INSERT INTO public.profiles (id, display_name, wallet_balance)
  SELECT target_id, COALESCE(raw_user_meta_data->>'display_name', raw_user_meta_data->>'full_name', split_part(email, '@', 1)), 0
  FROM auth.users WHERE id = target_id
  ON CONFLICT (id) DO UPDATE SET wallet_balance = 0, updated_at = now();

  IF _enabled THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (target_id, _role)
    ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    IF _role = 'admin'::public.app_role THEN
      SELECT count(*) INTO admin_count FROM public.user_roles WHERE role = 'admin'::public.app_role;
      IF admin_count <= 1 AND EXISTS (
        SELECT 1 FROM public.user_roles WHERE user_id = target_id AND role = 'admin'::public.app_role
      ) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Cannot remove the final admin account.');
      END IF;
    END IF;
    DELETE FROM public.user_roles WHERE user_id = target_id AND role = _role;
  END IF;

  RETURN jsonb_build_object('ok', true, 'user_id', target_id, 'role', _role, 'enabled', _enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_grant_librarian_for_library(_email text, _library_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  target_id uuid;
  confirmed boolean;
  lib_name text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can manage librarian access';
  END IF;

  SELECT name INTO lib_name FROM public.libraries WHERE id = _library_id;
  IF lib_name IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Library not found.');
  END IF;

  SELECT id, email_confirmed_at IS NOT NULL INTO target_id, confirmed
  FROM auth.users WHERE lower(email) = lower(trim(_email)) LIMIT 1;

  IF target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No user with that email. Ask them to sign in once first.');
  END IF;
  IF NOT confirmed THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This account has not confirmed its email yet. Ask them to confirm it first.');
  END IF;

  INSERT INTO public.profiles (id, display_name, wallet_balance)
  SELECT target_id,
         COALESCE(raw_user_meta_data->>'display_name', raw_user_meta_data->>'full_name', split_part(email,'@',1)),
         100
  FROM auth.users WHERE id = target_id
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role, library_id)
  VALUES (target_id, 'librarian'::public.app_role, _library_id)
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'user_id', target_id, 'library_id', _library_id, 'library_name', lib_name);
END;
$function$;