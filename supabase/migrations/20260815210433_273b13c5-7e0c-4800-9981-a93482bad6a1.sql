
DO $$ 
DECLARE 
    func_record RECORD;
    revoke_stmt TEXT;
BEGIN 
    FOR func_record IN 
        SELECT 
            n.nspname as schema,
            p.proname as name,
            pg_get_function_identity_arguments(p.oid) as args
        FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' 
          AND p.prosecdef = true
          AND p.proname NOT IN ('home_data', 'genre_facets', 'book_availability', 'book_copies_for_work', 'library_top_readers')
    LOOP
        revoke_stmt := format('REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC, anon, authenticated;', 
                              func_record.schema, func_record.name, func_record.args);
        EXECUTE revoke_stmt;
    END LOOP;
END $$;

-- Specifically grant back to 'authenticated' only what users need.
-- These functions perform their own user-level authorization checks.
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_profile_view(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_libraries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reading_insights(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;
