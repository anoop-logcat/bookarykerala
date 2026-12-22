
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS restricted_at timestamptz,
  ADD COLUMN IF NOT EXISTS restricted_reason text,
  ADD COLUMN IF NOT EXISTS restricted_by uuid REFERENCES auth.users(id);

CREATE OR REPLACE FUNCTION public.is_user_restricted(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _user_id AND restricted_at IS NOT NULL
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_user_restricted(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_set_user_restriction(
  _email text,
  _restricted boolean,
  _reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE target_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can restrict users';
  END IF;
  SELECT id INTO target_id FROM auth.users
   WHERE lower(email) = lower(trim(_email)) LIMIT 1;
  IF target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No user with that email.');
  END IF;
  IF _restricted AND public.has_role(target_id, 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Cannot restrict an admin account. Revoke admin role first.');
  END IF;
  IF _restricted THEN
    UPDATE public.profiles
       SET restricted_at = now(),
           restricted_reason = NULLIF(trim(COALESCE(_reason,'')), ''),
           restricted_by = auth.uid(),
           updated_at = now()
     WHERE id = target_id;
  ELSE
    UPDATE public.profiles
       SET restricted_at = NULL,
           restricted_reason = NULL,
           restricted_by = NULL,
           updated_at = now()
     WHERE id = target_id;
  END IF;
  INSERT INTO public.transaction_log (actor_id, actor_name, subject_user_id, subject_user_name, action, metadata)
  VALUES (
    auth.uid(),
    public._actor_name(auth.uid()),
    target_id,
    public._actor_name(target_id),
    CASE WHEN _restricted THEN 'user_restricted' ELSE 'user_unrestricted' END,
    jsonb_build_object('reason', _reason)
  );
  RETURN jsonb_build_object('ok', true, 'user_id', target_id, 'restricted', _restricted);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.rent_book(_book_id uuid, _address text DEFAULT NULL::text, _phone text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur_addr text;
  existing_user uuid;
  clean_addr text;
  clean_phone text;
  btitle text;
  blib uuid;
  price constant numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF public.is_user_restricted(auth.uid()) THEN
    RAISE EXCEPTION 'Your account has been restricted by an administrator. Contact your library for help.';
  END IF;
  SELECT address INTO cur_addr FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
  SELECT title, library_id INTO btitle, blib FROM public.books WHERE id = _book_id;
  IF btitle IS NULL THEN RAISE EXCEPTION 'Book not found'; END IF;
  SELECT user_id INTO existing_user
    FROM public.rentals
   WHERE book_id = _book_id AND returned_at IS NULL AND tracking_status <> 'reserved'
   FOR UPDATE
   LIMIT 1;
  IF existing_user IS NOT NULL THEN
    IF existing_user = auth.uid() THEN
      RAISE EXCEPTION 'You already have this book rented';
    END IF;
    RAISE EXCEPTION 'Book is currently rented out';
  END IF;
  clean_addr := NULLIF(trim(COALESCE(_address, '')), '');
  clean_phone := NULLIF(trim(COALESCE(_phone, '')), '');
  INSERT INTO public.rentals (user_id, book_id, price_paid, fine_amount, delivery_address, tracking_status)
  VALUES (auth.uid(), _book_id, price, 0, COALESCE(clean_addr, cur_addr), 'confirmed');
  UPDATE public.profiles
     SET address = COALESCE(clean_addr, address),
         phone = COALESCE(clean_phone, phone),
         wallet_balance = 0,
         updated_at = now()
   WHERE id = auth.uid();
  RETURN jsonb_build_object('ok', true, 'price', price);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.rent_book(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated, service_role;

-- Recreate admin_list_users with the extra restriction columns (return type changed)
DROP FUNCTION IF EXISTS public.admin_list_users();
CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE(
  user_id uuid,
  email text,
  display_name text,
  wallet_balance numeric,
  roles app_role[],
  created_at timestamptz,
  active_rentals bigint,
  total_rentals bigint,
  restricted_at timestamptz,
  restricted_reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Only admins can list users';
  END IF;
  RETURN QUERY
    SELECT
      u.id,
      u.email::text,
      p.display_name,
      COALESCE(p.wallet_balance, 0)::numeric,
      COALESCE((SELECT array_agg(ur.role ORDER BY ur.role) FROM public.user_roles ur WHERE ur.user_id = u.id), ARRAY[]::public.app_role[]),
      u.created_at,
      (SELECT count(*) FROM public.rentals r WHERE r.user_id = u.id AND r.returned_at IS NULL),
      (SELECT count(*) FROM public.rentals r WHERE r.user_id = u.id),
      p.restricted_at,
      p.restricted_reason
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    ORDER BY u.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated, service_role;
