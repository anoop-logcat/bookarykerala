-- 1) Fix profiles self-update bypass: RLS WITH CHECK subqueries read the NEW row,
--    so they always passed. Enforce immutability of sensitive columns with a trigger.

CREATE OR REPLACE FUNCTION public.profiles_guard_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Admins (and staff acting through admin RPCs, which check roles internally) may change these.
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  -- Silently restore protected columns to their pre-update values for non-admins.
  NEW.wallet_balance    := OLD.wallet_balance;
  NEW.restricted_at     := OLD.restricted_at;
  NEW.restricted_reason := OLD.restricted_reason;
  NEW.restricted_by     := OLD.restricted_by;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.profiles_guard_sensitive_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_guard_sensitive_fields ON public.profiles;
CREATE TRIGGER profiles_guard_sensitive_fields
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_sensitive_fields();

-- Simplify the self-update policy: ownership only; the trigger enforces column protection.
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- 2) Revoke authenticated EXECUTE on the disabled top_up_wallet function (linter 0029 cleanup).
REVOKE EXECUTE ON FUNCTION public.top_up_wallet(numeric) FROM PUBLIC, anon, authenticated;