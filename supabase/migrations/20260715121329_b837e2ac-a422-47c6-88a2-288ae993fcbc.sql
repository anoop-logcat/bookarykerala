
ALTER TABLE public.advertisements
  ADD COLUMN IF NOT EXISTS popup_image_url text,
  ADD COLUMN IF NOT EXISTS popup_image_path text,
  ADD COLUMN IF NOT EXISTS banner_image_url text,
  ADD COLUMN IF NOT EXISTS banner_image_path text;

UPDATE public.advertisements
   SET popup_image_url = image_url, popup_image_path = image_path
 WHERE type = 'popup' AND popup_image_url IS NULL AND image_url IS NOT NULL;

UPDATE public.advertisements
   SET banner_image_url = image_url, banner_image_path = image_path
 WHERE type = 'banner' AND banner_image_url IS NULL AND image_url IS NOT NULL;
