-- Final fixes for function permissions and profile visibility
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.library_top_readers(uuid, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rent_book(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_profile_visible_to_staff(_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
    AND role = 'admin'
  ) OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
    AND role = 'librarian'
  ) OR (auth.uid() = _profile_id);
$$;

GRANT EXECUTE ON FUNCTION public.is_profile_visible_to_staff(uuid) TO authenticated;
