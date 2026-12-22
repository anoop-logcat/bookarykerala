CREATE OR REPLACE FUNCTION public.profiles_guard_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.wallet_balance := 0;
    NEW.restricted_at := NULL;
    NEW.restricted_reason := NULL;
    NEW.restricted_by := NULL;
    RETURN NEW;
  END IF;

  NEW.wallet_balance := OLD.wallet_balance;
  NEW.restricted_at := OLD.restricted_at;
  NEW.restricted_reason := OLD.restricted_reason;
  NEW.restricted_by := OLD.restricted_by;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_guard_sensitive_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_guard_sensitive_fields ON public.profiles;
CREATE TRIGGER profiles_guard_sensitive_fields
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_sensitive_fields();

CREATE OR REPLACE FUNCTION public.update_my_profile(
  _display_name text DEFAULT NULL,
  _tag text DEFAULT NULL,
  _phone text DEFAULT NULL,
  _address text DEFAULT NULL,
  _avatar_url text DEFAULT NULL
)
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

  UPDATE public.profiles
  SET display_name = COALESCE(NULLIF(btrim(_display_name), ''), display_name),
      tag = _tag,
      phone = _phone,
      address = _address,
      avatar_url = _avatar_url,
      updated_at = now()
  WHERE id = auth.uid()
  RETURNING * INTO result;

  IF result.id IS NULL THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_profile(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(text, text, text, text, text) TO authenticated;

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can only request returns" ON public.rentals;