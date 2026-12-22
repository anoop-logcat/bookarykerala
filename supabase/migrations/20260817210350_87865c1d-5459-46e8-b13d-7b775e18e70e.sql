-- 2. Restrict Comment Deletion
ALTER TABLE public.library_post_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Comments deletion policy" ON public.library_post_comments;
DROP POLICY IF EXISTS "Users can delete their own comments" ON public.library_post_comments;
DROP POLICY IF EXISTS "Staff can delete any comment" ON public.library_post_comments;

CREATE POLICY "Comments deletion policy"
ON public.library_post_comments FOR DELETE
TO authenticated
USING (
  user_id = auth.uid() OR 
  public.has_role(auth.uid(), 'admin') OR
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() AND role IN ('admin', 'librarian')
  )
);

-- 3. Hardened Membership Review
ALTER TABLE public.library_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can join libraries" ON public.library_memberships;
CREATE POLICY "Users can join libraries"
ON public.library_memberships FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid() AND
  membership_number IS NULL
);

DROP POLICY IF EXISTS "Staff can set membership numbers" ON public.library_memberships;
CREATE POLICY "Staff can set membership numbers"
ON public.library_memberships FOR UPDATE
TO authenticated
USING (
  public.is_staff_for_library(library_id) OR
  public.has_role(auth.uid(), 'admin')
)
WITH CHECK (
  public.is_staff_for_library(library_id) OR
  public.has_role(auth.uid(), 'admin')
);

-- 4. Rental State Transitions Hardening
ALTER TABLE public.rentals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can request return" ON public.rentals;
CREATE POLICY "Users can request return"
ON public.rentals FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (
  user_id = auth.uid() AND
  tracking_status = 'return_requested'
);
