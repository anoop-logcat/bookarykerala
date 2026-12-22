GRANT EXECUTE ON FUNCTION public.admin_list_staff_roles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profile_view_log(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_restriction(text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_set_availability(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_user_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_my_due_reminders() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;

-- Remove stale global (library-less) librarian row: it made the librarian view show every library's data
DELETE FROM public.user_roles
WHERE role = 'librarian' AND library_id IS NULL;