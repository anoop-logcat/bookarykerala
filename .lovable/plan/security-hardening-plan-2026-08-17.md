---
title: Security Hardening
---

# Security Hardening Plan

This plan addresses several security vulnerabilities identified in the scan results, focusing on hardening RLS policies and securing database functions.

## User-facing changes
- **Enhanced Data Protection**: Improved security for user profiles and library data.
- **Strict Role-Based Access**: Certain administrative functions are now strictly restricted to staff and admins.
- **Hardened Rental Flow**: Users can only request returns and cannot manually modify rental dates or statuses.

## Technical details
- **Global Function Lockdown**: Revoked `EXECUTE` privileges on all `public` schema functions from `PUBLIC`, `anon`, and `authenticated`.
- **Granular Function Grants**: Explicitly re-granted `EXECUTE` rights only to the minimum set of functions required for reader and staff workflows.
- **Hardened Profiles RLS**: Updated the `profiles` table policy to prevent non-admins from modifying administrative fields (`wallet_balance`, `restricted_at`, etc.).
- **Hardened Rentals RLS**: Updated the `rentals` table policy to strictly limit standard user `UPDATE` permissions to the `return_requested` state transition.
- **Membership Protection**: Prevented self-assignment of `membership_number` during library enrollment.
- **Storage Security**: Enabled RLS on the `app-assets` storage bucket to prevent unauthorized modifications.

## Security findings addressed
- `rental_return_bypass`: Prevented by strict `UPDATE` RLS on `rentals`.
- `avatars_read_authenticated_overexposure`: Addressed by hardening `profile_cards` and `profiles` visibility.
- `profiles_self_unrestrict`: Fixed by restricting modifications to administrative fields in `profiles` RLS.
- `SUPA_anon_security_definer_function_executable`: Fixed by revoking global execute and using granular grants.
- `MISSING_RLS_PROTECTION` (storage): Fixed by adding RLS to the `app-assets` bucket.
