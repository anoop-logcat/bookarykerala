CREATE OR REPLACE FUNCTION public.set_my_membership_number(_library_id uuid, _number text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE clean text; existing text; found boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  clean := NULLIF(trim(COALESCE(_number,'')), '');

  SELECT membership_number, true INTO existing, found
  FROM public.library_memberships
  WHERE user_id = auth.uid() AND library_id = _library_id;

  IF COALESCE(found, false) AND existing IS NOT NULL AND existing IS DISTINCT FROM clean THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your membership number is already set. Ask library staff to change it.');
  END IF;

  INSERT INTO public.library_memberships (user_id, library_id, membership_number)
  VALUES (auth.uid(), _library_id, clean)
  ON CONFLICT (user_id, library_id) DO UPDATE
    SET membership_number = COALESCE(public.library_memberships.membership_number, EXCLUDED.membership_number),
        updated_at = now();
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('ok', false, 'error', 'That membership number is already used in this library.');
END; $function$;

REVOKE EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) FROM anon;