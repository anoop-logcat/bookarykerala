-- Security Hardening: Revoke public execution and refine RLS policies

-- 1. Revoke public execution from all SECURITY DEFINER functions in public schema
DO $$ 
DECLARE 
    func_record RECORD;
BEGIN 
    FOR func_record IN 
        SELECT n.nspname, p.proname, oidvectortypes(p.proargtypes) as arg_types
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prosecdef = true
    LOOP 
        EXECUTE format('REVOKE ALL ON FUNCTION %I.%I(%s) FROM PUBLIC', 
            func_record.nspname, func_record.proname, func_record.arg_types);
    END LOOP;
END $$;

-- 2. Re-grant execution on guest-facing functions
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_copies_for_work(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO anon, authenticated;

-- 3. Re-grant execution on authenticated user functions
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_library_membership(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_membership_number(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_phone(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reading_insights(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_profile_view(uuid, text) TO authenticated;

-- 4. Re-grant execution on staff/admin functions
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_returned(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_book_copies(uuid[], jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_data_snapshot() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth_series() TO authenticated;

-- 5. Profiles Hardening (profiles_self_unrestrict)
DROP POLICY IF EXISTS "Users update own profile restricted fields" ON public.profiles;
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;

CREATE POLICY "Users update own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = auth.uid())
WITH CHECK (
    id = auth.uid() 
    AND (
        (restricted_at IS NOT DISTINCT FROM (SELECT p.restricted_at FROM public.profiles p WHERE p.id = auth.uid()))
        AND (restricted_reason IS NOT DISTINCT FROM (SELECT p.restricted_reason FROM public.profiles p WHERE p.id = auth.uid()))
    )
);

-- 6. Rentals Hardening (rental_return_bypass)
DROP POLICY IF EXISTS "Users can only update status to return_requested" ON public.rentals;

CREATE POLICY "Users can only update status to return_requested"
ON public.rentals
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (
    user_id = auth.uid() 
    AND tracking_status = 'return_requested'
    AND (tracking_status IS DISTINCT FROM (SELECT r.tracking_status FROM public.rentals r WHERE r.id = rentals.id))
    AND (SELECT r.tracking_status FROM public.rentals r WHERE r.id = rentals.id) IN ('delivered', 'overdue')
);

-- 7. Storage Hardening (avatars_read_authenticated_overexposure)
DROP POLICY IF EXISTS "avatars_read_owner_and_staff" ON storage.objects;
DROP POLICY IF EXISTS "avatars_read_own" ON storage.objects;
DROP POLICY IF EXISTS "avatars_read_self_and_staff" ON storage.objects;

CREATE POLICY "avatars_read_self_and_staff"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'avatars' 
    AND (
        (storage.foldername(name))[1] = (auth.uid())::text 
        OR public.has_role(auth.uid(), 'admin')
        OR EXISTS (
            SELECT 1 FROM public.library_memberships lm
            WHERE lm.user_id::text = (storage.foldername(storage.objects.name))[1]
            AND public.is_staff_for_library(lm.library_id)
        )
    )
);

-- Grant all to service_role
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA storage TO service_role;
