
CREATE TABLE public.visitor_pings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid,
  path text,
  referrer text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT INSERT ON public.visitor_pings TO anon, authenticated;
GRANT SELECT ON public.visitor_pings TO authenticated;
GRANT ALL ON public.visitor_pings TO service_role;

ALTER TABLE public.visitor_pings ENABLE ROW LEVEL SECURITY;

-- Anyone can log their own visit (including signed-out).
CREATE POLICY "Anyone can log a visitor ping"
  ON public.visitor_pings FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Only admins can read raw pings.
CREATE POLICY "Admins can read visitor pings"
  ON public.visitor_pings FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX visitor_pings_created_at_idx ON public.visitor_pings (created_at DESC);
CREATE INDEX visitor_pings_session_created_idx ON public.visitor_pings (session_id, created_at DESC);

-- Admin-only aggregate: unique sessions, total pings, signed-in/anon split, per bucket.
CREATE OR REPLACE FUNCTION public.admin_visitor_stats(_days integer DEFAULT 7)
RETURNS TABLE (
  bucket_start timestamptz,
  total_pings bigint,
  unique_sessions bigint,
  unique_users bigint,
  anon_sessions bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    date_trunc('day', created_at) AS bucket_start,
    count(*)::bigint AS total_pings,
    count(DISTINCT session_id)::bigint AS unique_sessions,
    count(DISTINCT user_id)::bigint AS unique_users,
    count(DISTINCT session_id) FILTER (WHERE user_id IS NULL)::bigint AS anon_sessions
  FROM public.visitor_pings
  WHERE created_at >= (now() - make_interval(days => GREATEST(_days, 1)))
    AND public.has_role(auth.uid(), 'admin')
  GROUP BY 1
  ORDER BY 1 DESC;
$$;

REVOKE ALL ON FUNCTION public.admin_visitor_stats(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_visitor_stats(integer) TO authenticated;
