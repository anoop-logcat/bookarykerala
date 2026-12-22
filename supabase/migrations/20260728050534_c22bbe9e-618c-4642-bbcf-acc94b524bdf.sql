
CREATE TABLE public.profile_view_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  viewed_profile_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  context text NOT NULL DEFAULT 'public',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX profile_view_log_viewed_idx ON public.profile_view_log (viewed_profile_id, created_at DESC);
CREATE INDEX profile_view_log_viewer_idx ON public.profile_view_log (viewer_id, created_at DESC);
CREATE INDEX profile_view_log_created_idx ON public.profile_view_log (created_at DESC);

GRANT SELECT ON public.profile_view_log TO authenticated;
GRANT ALL ON public.profile_view_log TO service_role;

ALTER TABLE public.profile_view_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read profile view log"
ON public.profile_view_log
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- No INSERT/UPDATE/DELETE policies: only security-definer functions can write.

CREATE OR REPLACE FUNCTION public.log_profile_view(_profile_id uuid, _context text DEFAULT 'public')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Ignore anonymous, self-views, and empty targets
  IF auth.uid() IS NULL OR _profile_id IS NULL OR _profile_id = auth.uid() THEN
    RETURN;
  END IF;
  INSERT INTO public.profile_view_log (viewer_id, viewed_profile_id, context)
  VALUES (auth.uid(), _profile_id, COALESCE(NULLIF(trim(_context), ''), 'public'));
END;
$$;

REVOKE ALL ON FUNCTION public.log_profile_view(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_profile_view(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_profile_view_log(_days integer DEFAULT 30, _limit integer DEFAULT 500)
RETURNS TABLE (
  id uuid,
  viewer_id uuid,
  viewer_name text,
  viewer_email text,
  viewed_profile_id uuid,
  viewed_name text,
  viewed_email text,
  context text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  RETURN QUERY
    SELECT
      l.id,
      l.viewer_id,
      COALESCE(vp.display_name, split_part(vu.email::text, '@', 1)) AS viewer_name,
      vu.email::text AS viewer_email,
      l.viewed_profile_id,
      COALESCE(tp.display_name, split_part(tu.email::text, '@', 1)) AS viewed_name,
      tu.email::text AS viewed_email,
      l.context,
      l.created_at
    FROM public.profile_view_log l
    LEFT JOIN auth.users vu ON vu.id = l.viewer_id
    LEFT JOIN public.profiles vp ON vp.id = l.viewer_id
    LEFT JOIN auth.users tu ON tu.id = l.viewed_profile_id
    LEFT JOIN public.profiles tp ON tp.id = l.viewed_profile_id
    WHERE l.created_at >= now() - make_interval(days => GREATEST(_days, 1))
    ORDER BY l.created_at DESC
    LIMIT GREATEST(_limit, 1);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_profile_view_log(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_profile_view_log(integer, integer) TO authenticated;
