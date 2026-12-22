-- Revoke execution from public (anon/authenticated) for SECURITY DEFINER functions that don't need it.

-- Revoke for admin functions
REVOKE EXECUTE ON FUNCTION public.admin_set_user_role(text, public.app_role, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_list_users() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_revoke_librarian(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_grant_librarian(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_data_snapshot() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_growth_series() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_list_librarians() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_profile_view_log(integer, integer) FROM PUBLIC;

-- Revoke for other security definer functions
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.merge_book_copies(uuid[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.merge_book_copies(uuid[], jsonb) FROM PUBLIC;

-- Re-granting only to authenticated where strictly necessary
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
