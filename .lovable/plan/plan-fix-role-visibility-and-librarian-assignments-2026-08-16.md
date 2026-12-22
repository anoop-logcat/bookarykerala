# Plan - Fix Role Visibility and Librarian Assignments

The user reports that staff roles aren't showing up correctly and that more librarians have been assigned than are visible. I need to ensure the admin and librarian dashboards correctly fetch, filter, and display these roles.

## Proposed Changes

### Database & RPC
- Inspect `admin_list_staff_roles` to ensure it returns all assigned roles, including those for multiple libraries.
- Verify `library_members` RPC returns role data correctly for the Librarian dashboard.
- Ensure `has_role` and `has_role_in_library` work correctly for both global admins and library admins.

### Admin Dashboard
#### [src/routes/admin.tsx]
- Refine `StaffRolesTab` to correctly display "Library Admin" for users with the `librarian` role and show their associated libraries.
- Ensure the membership table in `LibrarianMembersTab` correctly displays "Admin" and "Library Admin" badges for all staff members.
- Improve empty states and loading indicators for a better UX.

### Logic Improvements
#### [src/lib/admin.ts]
- Update `useStaffRoles` and `useLibraryMembers` to ensure they fetch and map role data accurately.
- Verify that `useMyRoles` correctly identifies the current user's permissions to gate dashboard sections.

## Technical Details
- Role badges use specific colors: Amber for "Admin", Indigo/Primary for "Library Admin", and Gray for "Reader".
- Use `Map` grouping in frontend to handle users with multiple roles or libraries.
- Ensure `SECURITY DEFINER` functions in Supabase have correct `GRANT` statements for the `authenticated` role.
