DROP POLICY IF EXISTS "Anyone can log a visitor ping" ON public.visitor_pings;
CREATE POLICY "Anyone can log a visitor ping"
  ON public.visitor_pings
  FOR INSERT
  WITH CHECK (
    session_id IS NOT NULL
    AND length(session_id) BETWEEN 8 AND 128
    AND (path IS NULL OR length(path) <= 512)
    AND (referrer IS NULL OR length(referrer) <= 1024)
    AND (user_agent IS NULL OR length(user_agent) <= 512)
    AND (user_id IS NULL OR user_id = auth.uid())
  );