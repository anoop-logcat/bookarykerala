-- Final sweep for remaining SECURITY DEFINER functions to remove PUBLIC/anon execution.

-- Catalog / Helper functions (Public access for home page/search)
REVOKE ALL ON FUNCTION public.home_data(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.genre_facets(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.book_availability(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.book_copies_for_work(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;

-- Internal / Privileged (Service role only)
REVOKE ALL ON FUNCTION public.merge_book_copies(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.merge_book_copies(uuid[], jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_user_restricted(uuid) FROM PUBLIC, anon, authenticated;

-- Grants for authenticated users where necessary
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;
