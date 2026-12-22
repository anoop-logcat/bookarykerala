# Plan: Fix Role Visibility and Librarian Assignment Tracking

The user reports that staff roles aren't visible in the Admin dashboard and librarian assignments aren't tracking correctly, despite more librarians being assigned. I will fix the grouping logic in the staff roles hook and verify the role display mapping in the UI.

## User Review Required

> [!IMPORTANT]
> This change focuses on how roles are displayed and managed in the Admin and Librarian dashboards. It does not change actual permissions, but fixes the visibility of assigned roles.

- **Grouping Logic**: The staff roles list was likely failing to correctly aggregate multiple roles (Admin + Library Admin) for a single user, or filtering them out incorrectly.
- **Role Labels**: Ensuring consistent "Admin" and "Library Admin" labeling across all dashboard tables.

## Proposed Changes

### Database Functions

- Re-verify `admin_list_staff_roles` and `library_members` RPCs to ensure they correctly return role data and associated libraries.

### Admin Logic (`src/lib/admin.ts`)

- Refactor `useStaffRoles` to correctly group multiple `librarian` roles (for different libraries) and the `admin` role for the same user.
- Ensure `useLibraryMembers` correctly merges role information from the `user_roles` table for the members list.

### Dashboard UI (`src/routes/admin.tsx`)

- Update `StaffRolesTab` to correctly render the grouped roles and library scopes.
- Update `LibrarianMembersTab` role badges to consistently use the stylized "Admin" and "Library Admin" labels.
- Improve empty states and loading feedback for role-related tabs.

## Technical Details

- **Staff Grouping**: The `useStaffRoles` hook will use a Map keyed by `user_id` to collect all `role` and `library_id` pairs from the `admin_list_staff_roles` RPC.
- **Badge Styling**:
  - Admin: `bg-amber-500/20 text-amber-300`
  - Library Admin: `bg-primary/15 text-primary`
  - Reader: `bg-surface text-muted-foreground`
- **Error Handling**: Add defensive checks in the grouping logic to handle null emails or missing profile data gracefully.
