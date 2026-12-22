# Plan - Multi-Library Overview for Admin

Implement a comprehensive overview in the Admin Dashboard that aggregates stats across all libraries when viewing as a super-admin, while maintaining strictly scoped views for library admins.

## User Review Required

> [!IMPORTANT]
> The current "Overview" tab already attempts to aggregate stats for admins if no specific library is selected in the global library picker. This plan will make that aggregation more explicit and add a library-by-library breakdown table for super-admins.

- Should the library-by-library breakdown be visible to library-specific admins for libraries they don't manage? (Default: No, restricted to super-admins only).

## Proposed Changes

### Admin Components

#### [src/components/admin/OverviewTab.tsx]
- Modify the `stats` calculation to explicitly sum all data when `isAdmin` is true AND no specific library is selected.
- Add a new "Library Breakdown" section visible only to super-admins.
- This section will be a table listing each library with its specific counts (Books, Active Rentals, Overdue, New Requests).
- Ensure stat cards clickable actions respect the "All Libraries" vs "Specific Library" context.

### Logic & Refinement

#### [src/lib/admin.ts]
- Verify `useLibraryBookCounts` and other hooks correctly support the aggregation needs.
- Ensure `useAllRentals` and `useAllWaitlist` provide enough data for the breakdown without excessive database round-trips (using the existing 500-limit fetch).

## Technical Details
- Use a `Table` component for the library breakdown.
- The breakdown will map over `libs` (from `useAdminLibraries`) and calculate per-library stats from the already-fetched `rentals`, `waitlist`, and `bookCounts` data.
- Add a "Clear Selection" or "View All" option in the header if not already present to facilitate switching between individual library view and global overview.
