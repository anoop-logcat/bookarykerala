
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rentals','waitlist','transaction_log','books','notifications','library_posts','library_post_comments','library_post_likes']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL;
    END;
  END LOOP;
END $$;

ALTER TABLE public.rentals REPLICA IDENTITY FULL;
ALTER TABLE public.waitlist REPLICA IDENTITY FULL;
ALTER TABLE public.books REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.library_posts REPLICA IDENTITY FULL;
