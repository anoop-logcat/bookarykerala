-- Constrain ad_events.event_type to known values to prevent analytics pollution
ALTER TABLE public.ad_events DROP CONSTRAINT IF EXISTS ad_events_event_type_check;
ALTER TABLE public.ad_events
  ADD CONSTRAINT ad_events_event_type_check
  CHECK (event_type IN ('impression','click','close','view','dismiss'));

-- Ensure ad_id points to an existing ad
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ad_events_ad_id_fkey' AND conrelid = 'public.ad_events'::regclass
  ) THEN
    ALTER TABLE public.ad_events
      ADD CONSTRAINT ad_events_ad_id_fkey
      FOREIGN KEY (ad_id) REFERENCES public.advertisements(id) ON DELETE CASCADE;
  END IF;
END $$;

-- Drop the redundant staff-only SELECT policy on library-posts storage;
-- posts are intentionally public, so a single public-read policy is clearer.
DROP POLICY IF EXISTS "Staff can read library post photos" ON storage.objects;