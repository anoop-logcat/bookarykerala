
CREATE TABLE public.credit_usage_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month date NOT NULL,
  credits_used numeric NOT NULL DEFAULT 0,
  credits_remaining numeric,
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (month)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.credit_usage_log TO authenticated;
GRANT ALL ON public.credit_usage_log TO service_role;

ALTER TABLE public.credit_usage_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read credit usage"
  ON public.credit_usage_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert credit usage"
  ON public.credit_usage_log FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update credit usage"
  ON public.credit_usage_log FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete credit usage"
  ON public.credit_usage_log FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.touch_credit_usage_log()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_touch_credit_usage_log
  BEFORE UPDATE ON public.credit_usage_log
  FOR EACH ROW EXECUTE FUNCTION public.touch_credit_usage_log();

-- Snapshot of storage + database footprint and core entity counts
CREATE OR REPLACE FUNCTION public.admin_data_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT jsonb_build_object(
    'db_size_bytes', pg_database_size(current_database()),
    'public_schema_bytes', (
      SELECT COALESCE(SUM(pg_total_relation_size(c.oid)), 0)
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','m')
    ),
    'tables', (
      SELECT COALESCE(jsonb_agg(t ORDER BY (t->>'bytes')::bigint DESC), '[]'::jsonb)
      FROM (
        SELECT jsonb_build_object(
          'name', c.relname,
          'bytes', pg_total_relation_size(c.oid),
          'rows', GREATEST(c.reltuples, 0)::bigint
        ) AS t
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY pg_total_relation_size(c.oid) DESC
        LIMIT 12
      ) s
    ),
    'storage', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'bucket', bucket_id,
        'files', file_count,
        'bytes', total_bytes
      ) ORDER BY total_bytes DESC), '[]'::jsonb)
      FROM (
        SELECT o.bucket_id,
               COUNT(*)::bigint AS file_count,
               COALESCE(SUM((o.metadata->>'size')::bigint), 0) AS total_bytes
        FROM storage.objects o
        GROUP BY o.bucket_id
      ) b
    ),
    'counts', jsonb_build_object(
      'libraries', (SELECT COUNT(*) FROM public.libraries),
      'book_copies', (SELECT COUNT(*) FROM public.books),
      'unique_titles', (SELECT COUNT(DISTINCT COALESCE(title_key, id::text)) FROM public.books),
      'members', (SELECT COUNT(*) FROM public.profiles),
      'memberships', (SELECT COUNT(*) FROM public.library_memberships),
      'rentals_total', (SELECT COUNT(*) FROM public.rentals),
      'rentals_open', (SELECT COUNT(*) FROM public.rentals WHERE returned_at IS NULL),
      'reviews', (SELECT COUNT(*) FROM public.reviews),
      'waitlist', (SELECT COUNT(*) FROM public.waitlist),
      'library_posts', (SELECT COUNT(*) FROM public.library_posts),
      'visitor_pings', (SELECT COUNT(*) FROM public.visitor_pings)
    ),
    'generated_at', now()
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_data_snapshot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_data_snapshot() TO authenticated;

-- Monthly growth series for the last 24 months
CREATE OR REPLACE FUNCTION public.admin_growth_series()
RETURNS TABLE (
  month date,
  new_members bigint,
  new_rentals bigint,
  new_reviews bigint,
  cum_members bigint,
  cum_rentals bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  WITH months AS (
    SELECT generate_series(
      date_trunc('month', now() - interval '23 months'),
      date_trunc('month', now()),
      interval '1 month'
    )::date AS m
  ),
  agg AS (
    SELECT
      months.m,
      (SELECT COUNT(*) FROM public.profiles p WHERE date_trunc('month', p.created_at)::date = months.m) AS nm,
      (SELECT COUNT(*) FROM public.rentals r WHERE date_trunc('month', r.rented_at)::date = months.m) AS nr,
      (SELECT COUNT(*) FROM public.reviews rv WHERE date_trunc('month', rv.created_at)::date = months.m) AS nv
    FROM months
  )
  SELECT
    a.m,
    a.nm,
    a.nr,
    a.nv,
    SUM(a.nm) OVER (ORDER BY a.m)::bigint,
    SUM(a.nr) OVER (ORDER BY a.m)::bigint
  FROM agg a
  ORDER BY a.m;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_growth_series() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated;
