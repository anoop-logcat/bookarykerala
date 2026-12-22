CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (
    _user_id = auth.uid() OR auth.uid() IS NULL
    OR EXISTS (SELECT 1 FROM public.user_roles c WHERE c.user_id = auth.uid() AND c.role IN ('admin'::public.app_role,'librarian'::public.app_role))
  ) AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$function$;

CREATE OR REPLACE FUNCTION public.has_role_in_library(_user_id uuid, _role app_role, _library_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (
    _user_id = auth.uid() OR auth.uid() IS NULL
    OR EXISTS (SELECT 1 FROM public.user_roles c WHERE c.user_id = auth.uid() AND c.role IN ('admin'::public.app_role,'librarian'::public.app_role))
  ) AND (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role AND library_id IS NOT NULL AND library_id = _library_id)
    OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'admin'::public.app_role)
  );
$function$;

CREATE TABLE IF NOT EXISTS public.push_dispatch_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  secret text NOT NULL DEFAULT encode(extensions.gen_random_bytes(32), 'hex')
);
REVOKE ALL ON public.push_dispatch_config FROM anon, authenticated;
GRANT ALL ON public.push_dispatch_config TO service_role;
ALTER TABLE public.push_dispatch_config ENABLE ROW LEVEL SECURITY;
INSERT INTO public.push_dispatch_config (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.dispatch_push_for_notification()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _secret text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.push_subscriptions WHERE user_id = NEW.user_id) THEN
    BEGIN
      SELECT secret INTO _secret FROM public.push_dispatch_config WHERE id = 1;
      PERFORM net.http_post(
        url := 'https://project--cdd9d86d-f669-4081-a10a-6808f21a58a8.lovable.app/api/public/push-dispatch',
        body := jsonb_build_object('notification_id', NEW.id),
        headers := jsonb_build_object('Content-Type','application/json','x-push-secret', coalesce(_secret,''))
      );
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
  RETURN NEW;
END;
$function$;