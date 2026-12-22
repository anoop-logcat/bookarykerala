CREATE OR REPLACE FUNCTION public.update_my_profile(_updates jsonb)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  result public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF _updates IS NULL OR jsonb_typeof(_updates) <> 'object' THEN
    RAISE EXCEPTION 'Invalid profile update';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(_updates) AS key
    WHERE key NOT IN ('display_name', 'tag', 'phone', 'address', 'avatar_url')
  ) THEN
    RAISE EXCEPTION 'Profile update contains protected fields';
  END IF;

  UPDATE public.profiles
  SET display_name = CASE
        WHEN _updates ? 'display_name' THEN COALESCE(NULLIF(btrim(_updates->>'display_name'), ''), display_name)
        ELSE display_name
      END,
      tag = CASE WHEN _updates ? 'tag' THEN NULLIF(btrim(_updates->>'tag'), '') ELSE tag END,
      phone = CASE WHEN _updates ? 'phone' THEN NULLIF(btrim(_updates->>'phone'), '') ELSE phone END,
      address = CASE WHEN _updates ? 'address' THEN NULLIF(btrim(_updates->>'address'), '') ELSE address END,
      avatar_url = CASE WHEN _updates ? 'avatar_url' THEN NULLIF(btrim(_updates->>'avatar_url'), '') ELSE avatar_url END,
      updated_at = now()
  WHERE id = auth.uid()
  RETURNING * INTO result;

  IF result.id IS NULL THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(jsonb) TO authenticated;