DO $$
BEGIN
    -- Fix rental_return_bypass: Ensure users cannot mark rentals as returned directly via RLS
    -- tracking_status is the column name for rental state.
    DROP POLICY IF EXISTS "Users can update own rentals (limited fields)" ON public.rentals;
    CREATE POLICY "Users can only update status to return_requested" ON public.rentals
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id AND 
        tracking_status = 'return_requested' AND
        (SELECT r.tracking_status FROM rentals r WHERE r.id = id) IN ('delivered', 'overdue')
    );

    -- profiles_self_unrestrict: Prevent users from clearing their own restricted_at status
    DROP POLICY IF EXISTS "Users can update limited own profile fields" ON public.profiles;
    CREATE POLICY "Users update own profile restricted fields" ON public.profiles
    FOR UPDATE TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (
        auth.uid() = id AND
        (
            -- Either restricted_at is not changing
            restricted_at IS NOT DISTINCT FROM (SELECT p.restricted_at FROM public.profiles p WHERE p.id = auth.uid())
        )
    );

    -- avatars_read_authenticated_overexposure: Ensure only owners can read their private avatars
    DROP POLICY IF EXISTS "Avatar owner access" ON storage.objects;
    CREATE POLICY "Avatar owner access" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

    -- SUPA_anon_security_definer_function_executable: Revoke anon execute on all functions
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM public, anon;
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM public, anon;

    -- Re-grant to authenticated for essential app functions
    GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, app_role, uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated;

END $$;