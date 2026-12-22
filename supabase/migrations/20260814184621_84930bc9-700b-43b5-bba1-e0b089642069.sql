
DO $$
BEGIN
    -- 1. Fix rental_return_bypass: Hardening rentals RLS
    -- Ensure users can only initiate return requests, not finalize returns.
    DROP POLICY IF EXISTS "Users can only update status to return_requested" ON public.rentals;
    CREATE POLICY "Users can only update status to return_requested" ON public.rentals
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id AND 
        tracking_status = 'return_requested' AND
        (SELECT r.tracking_status FROM rentals r WHERE r.id = id) IN ('delivered', 'overdue')
    );

    -- 2. profiles_self_unrestrict: Prevent users from bypassing their own restrictions
    DROP POLICY IF EXISTS "Users update own profile restricted fields" ON public.profiles;
    CREATE POLICY "Users update own profile restricted fields" ON public.profiles
    FOR UPDATE TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (
        auth.uid() = id AND
        (
            -- Either restricted_at is not changing or it's being set (not cleared) by a non-staff
            -- Staff bypass is handled by their own policy.
            restricted_at IS NOT DISTINCT FROM (SELECT p.restricted_at FROM public.profiles p WHERE p.id = auth.uid())
        )
    );

    -- 3. avatars_read_authenticated_overexposure: Scoping avatar access
    DROP POLICY IF EXISTS "Avatar owner access" ON storage.objects;
    CREATE POLICY "Avatar owner access" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

    -- 4. SUPA_anon_security_definer_function_executable: Revoke anon execute on all functions
    -- Explicitly revoking from 'public' and 'anon' to ensure the linter is satisfied.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM public, anon;
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM public, anon;

    -- Re-grant execute permissions for functions that are intended to be public
    GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;

    -- Re-grant execute to authenticated for app-internal functions
    GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
    
    -- Admin/Staff functions should remain restricted to authenticated (or narrowed further in code)
    GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.admin_visitor_stats(integer) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamp with time zone, timestamp with time zone, timestamp with time zone) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;

END $$;
