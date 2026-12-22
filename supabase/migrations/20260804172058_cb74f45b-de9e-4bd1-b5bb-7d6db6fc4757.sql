CREATE TABLE public.adsense_events (
  id uuid primary key default gen_random_uuid(),
  slot_key text not null,
  slot_id text,
  event_type text not null check (event_type in ('impression','click')),
  device text,
  path text,
  user_id uuid,
  session_id text,
  created_at timestamptz not null default now()
);

GRANT INSERT ON public.adsense_events TO anon, authenticated;
GRANT SELECT ON public.adsense_events TO authenticated;
GRANT ALL ON public.adsense_events TO service_role;

ALTER TABLE public.adsense_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can log adsense events"
  ON public.adsense_events FOR INSERT TO anon, authenticated WITH CHECK (true);

CREATE POLICY "admins can read adsense events"
  ON public.adsense_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX adsense_events_slot_created_idx ON public.adsense_events (slot_key, created_at DESC);

CREATE OR REPLACE FUNCTION public.adsense_stats(_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN NOT public.has_role(auth.uid(), 'admin') THEN '[]'::jsonb ELSE
    coalesce((
      SELECT jsonb_agg(x ORDER BY x->>'slot_key')
      FROM (
        SELECT jsonb_build_object(
          'slot_key', slot_key,
          'impressions', count(*) FILTER (WHERE event_type = 'impression'),
          'clicks', count(*) FILTER (WHERE event_type = 'click'),
          'desktop', count(*) FILTER (WHERE event_type = 'impression' AND device = 'desktop'),
          'mobile', count(*) FILTER (WHERE event_type = 'impression' AND device = 'mobile')
        ) AS x
        FROM public.adsense_events
        WHERE created_at >= now() - make_interval(days => greatest(_days, 1))
        GROUP BY slot_key
      ) s
    ), '[]'::jsonb)
  END
$$;

REVOKE ALL ON FUNCTION public.adsense_stats(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adsense_stats(integer) TO authenticated;