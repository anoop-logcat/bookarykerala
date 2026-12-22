# Plan: Fix Admin Dashboard Overview Crash

The "Something broke a spine" error on the admin dashboard is likely caused by a runtime crash during the rendering of the `OverviewTab`. This happens when the component attempts to process library, rental, waitlist, or membership data that is either undefined, contains null entries, or is in an unexpected format during initial load or scope switches.

## Proposed Changes

### 1. Data Processing Hardening (`src/routes/admin.tsx`)
- Add exhaustive defensive checks in `useMemo` hooks within `OverviewTab` to ensure all data arrays (`libs`, `rentals`, `waitlist`, `memberships`) are treated as empty arrays if null/undefined.
- Secure the `totals` calculation (a `.reduce` call) to prevent crashes if the `rows` array is empty or contains malformed data.
- Add null-safety when accessing library names from `libraries` and when mapping rental/waitlist items to library IDs.

### 2. Hook Resilience (`src/lib/admin.ts`)
- Add `try/catch` blocks or safe defaults to hooks like `useMyLibraryScope` and `useMyLibrarianScope` to ensure they always return a valid type (`null` or `string[]`), even if the underlying role data is malformed.
- Ensure `useAllRentals` and `useAllWaitlist` return empty arrays instead of throwing if the Supabase query fails or returns no data.

### 3. Statistics View Robustness
- Wrap the statistics rendering in safe accessors so that if `totals` is not yet computed, it defaults to zero instead of triggering a reference error.

## Technical Details

- **File:** `src/routes/admin.tsx`
  - Update `rows` useMemo (approx. line 861) to safely handle `libs`, `rentals`, and `waitlist` availability.
  - Update `totals` useMemo (approx. line 913) to add a fallback `[]` for `rows`.
  - Add optional chaining when computing `enrollments` and `uniqueMembers` in the membership footprint section (approx. line 956).

- **File:** `src/lib/admin.ts`
  - Hardening `useMyLibraryScope` to handle cases where `user_roles` might return null library IDs for librarian roles.
  - Ensuring `useAllRentals` handles potential nulls in joined `books` records.
