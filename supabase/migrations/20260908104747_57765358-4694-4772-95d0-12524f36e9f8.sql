DROP POLICY IF EXISTS "Reviews are publicly readable" ON public.reviews;
CREATE POLICY "Reviews readable by signed-in users" ON public.reviews FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Anyone can view library posts" ON public.library_posts;
CREATE POLICY "Signed-in users can view library posts" ON public.library_posts FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Anyone can view comments" ON public.library_post_comments;
CREATE POLICY "Signed-in users can view comments" ON public.library_post_comments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Anyone can view likes" ON public.library_post_likes;
CREATE POLICY "Signed-in users can view likes" ON public.library_post_likes FOR SELECT TO authenticated USING (true);

REVOKE SELECT ON public.reviews FROM anon;
REVOKE SELECT ON public.library_posts FROM anon;
REVOKE SELECT ON public.library_post_comments FROM anon;
REVOKE SELECT ON public.library_post_likes FROM anon;