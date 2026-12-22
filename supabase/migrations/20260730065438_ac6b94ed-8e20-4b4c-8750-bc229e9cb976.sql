DROP POLICY IF EXISTS "Reviews readable by authenticated" ON public.reviews;
CREATE POLICY "Reviews are publicly readable"
ON public.reviews
FOR SELECT
TO anon, authenticated
USING (true);