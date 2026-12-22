-- Step 4: Fix specific findings from the scan

-- profiles_self_unrestrict: Hardens the profiles table RLS to prevent users from modifying restricted fields
-- rental_return_bypass: Prevents unauthorized users from manually updating rental statuses to bypass returning logic

-- Re-apply RLS policies for profiles with more specific columns checks if needed, 
-- but the current policies seem to use WITH CHECK which is good.
-- Let's explicitly check and harden the profiles policy.

DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid() 
    AND (
      -- Ensure restricted fields are not changed
      (restricted_at IS NOT DISTINCT FROM (SELECT restricted_at FROM public.profiles WHERE id = auth.uid()))
      AND (restricted_reason IS NOT DISTINCT FROM (SELECT restricted_reason FROM public.profiles WHERE id = auth.uid()))
    )
  );

-- Re-apply RLS policies for rentals to prevent return bypass
DROP POLICY IF EXISTS "Users can only update status to return_requested" ON public.rentals;
CREATE POLICY "Users can only update status to return_requested"
  ON public.rentals FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid() 
    AND tracking_status = 'return_requested'
    AND (
      -- Prevent changing sensitive dates
      (returned_at IS NOT DISTINCT FROM (SELECT returned_at FROM public.rentals r WHERE r.id = rentals.id))
      AND (due_at IS NOT DISTINCT FROM (SELECT due_at FROM public.rentals r WHERE r.id = rentals.id))
      AND (rented_at IS NOT DISTINCT FROM (SELECT rented_at FROM public.rentals r WHERE r.id = rentals.id))
    )
  );

-- avatars_read_authenticated_overexposure: Restrict avatar visibility to owners and staff
DROP POLICY IF EXISTS "avatars_read_self_and_staff" ON storage.objects;
CREATE POLICY "avatars_read_self_and_staff"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'avatars' 
    AND (
      -- Owner access (path matches user ID)
      (storage.foldername(name))[1] = auth.uid()::text
      -- Staff access
      OR has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.library_memberships lm
        WHERE (lm.user_id)::text = (storage.foldername(objects.name))[1]
        AND public.is_staff_for_library(lm.library_id)
      )
    )
  );
