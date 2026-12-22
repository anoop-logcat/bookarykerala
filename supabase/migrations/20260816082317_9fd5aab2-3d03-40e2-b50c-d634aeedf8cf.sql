
-- 1. Ensure the library_members RPC remains robust and granted correctly
GRANT EXECUTE ON FUNCTION public.library_members(uuid) TO authenticated, service_role;

-- 2. No changes needed to admin_list_staff_roles as it already returns multiple rows per user 
-- which the frontend now maps correctly using its grouping logic.
