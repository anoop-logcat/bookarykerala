REVOKE EXECUTE ON FUNCTION public.books_sync_title_profile() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.reviews_sync_title_profile() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sync_book_availability_from_rental() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) TO authenticated;