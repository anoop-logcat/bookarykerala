# Security Fixes Plan

Fixing critical security findings identified in the scan results to harden the application's database and access controls.

## Security Findings to Fix

- **rental_return_bypass**: Prevents unauthorized users from manually updating rental statuses to bypass late fees or returning logic.
- **avatars_read_authenticated_overexposure**: Restricts avatar visibility to appropriate roles, preventing authenticated users from browsing all user avatars.
- **profiles_self_unrestrict**: Hardens the `profiles` table RLS to prevent users from modifying restricted fields (like account status or roles) on their own profiles.
- **SUPA_anon_security_definer_function_executable**: Revokes public execution rights from `SECURITY DEFINER` functions, explicitly granting access only to authorized roles.

## Technical Details

- **Database Hardening**:
    - Revoke `EXECUTE` on all `public` schema functions from `PUBLIC`.
    - Explicitly re-grant `EXECUTE` on specific functions to `anon` (guest data), `authenticated` (user actions), and `service_role`.
- **RLS Policy Refinement**:
    - Update `profiles` UPDATE policy to strictly exclude sensitive columns from self-service updates.
    - Update `rentals` UPDATE policy to ensure `tracking_status` transitions are valid and authorized.
    - Add/update storage policies for `avatars` bucket to gate access by role or ownership.
- **Role Verification**:
    - Ensure all staff-only RPCs (like marking rentals as returned) are gated by `has_role` checks inside the function body or via RLS.

## Verification Plan

- **Linter Re-run**: Execute `supabase--linter` to confirm the `SECURITY DEFINER` and RLS warnings are resolved.
- **Manual Permission Tests**:
    - Attempt to update a rental status as a standard user (should fail if not 'return_requested').
    - Attempt to update `restricted_at` on own profile (should fail).
    - Verify guest-facing functions (`home_data`) still work via unauthenticated calls.
