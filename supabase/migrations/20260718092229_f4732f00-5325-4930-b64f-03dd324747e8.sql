
ALTER VIEW public.book_works SET (security_invoker = on);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, display_name, wallet_balance)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    0
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS "Staff can read ad events" ON public.ad_events;
CREATE POLICY "Staff can read ad events" ON public.ad_events
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR EXISTS (
    SELECT 1 FROM public.advertisements a
    WHERE a.id = ad_events.ad_id
      AND public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, a.library_id)
  )
);
