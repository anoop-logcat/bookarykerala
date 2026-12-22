-- 1. Hardening Profile Card Access
DROP POLICY IF EXISTS "Profile cards readable by authenticated" ON public.profile_cards;
CREATE POLICY "Profile cards readable by authenticated"
ON public.profile_cards
FOR SELECT
TO authenticated
USING (
    -- Admins see all
    public.has_role(auth.uid(), 'admin') 
    OR 
    -- Staff see cards of members in their libraries
    EXISTS (
        SELECT 1 FROM public.library_memberships lm
        WHERE lm.user_id = public.profile_cards.id -- profile_cards usually joins on profile/user id
        AND public.is_staff_for_library(lm.library_id)
    )
    OR
    -- Users see their own
    auth.uid() = id
);

-- 2. Hardening Membership Enrollment
-- The scan says members could self-assign to any library without staff review.
-- We ensure users can only create their own membership and cannot self-approve.
DROP POLICY IF EXISTS "Users join library" ON public.library_memberships;
CREATE POLICY "Users join library"
ON public.library_memberships
FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id 
    AND membership_number IS NULL -- Staff must assign number/approve later
);

-- 3. Addressing Remaining SECURITY DEFINER Execution Warnings
-- Revoke global execution to satisfy SUPA_anon_security_definer_function_executable 
-- and SUPA_authenticated_security_definer_function_executable for sensitive functions.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Explicitly grant only what is needed for the reader UI to function
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role_in_library(uuid, public.app_role, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_memberships() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_position(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_restricted(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.genre_facets(uuid) TO authenticated, anon;

-- Grant staff specific functions
GRANT EXECUTE ON FUNCTION public.my_librarian_library_ids(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff_for_library(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_search_members(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_user_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_inventory_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_rental_history(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_mark_rented(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_log_rental(uuid, uuid, timestamptz, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_add_member(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_membership_number(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.librarian_decide_suggestion(uuid, text, text) TO authenticated;
