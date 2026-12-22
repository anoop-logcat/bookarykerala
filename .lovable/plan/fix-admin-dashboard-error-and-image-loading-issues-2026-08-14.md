# Fix Admin Dashboard Error and Image Loading Issues

Investigate and fix the "Something broke a spine" error on the admin dashboard, improve book catalog performance, and ensure library profile images load correctly.

## User Review Required

> [!IMPORTANT]
> I will be making changes to the library profile image logic to ensure full URLs and storage paths are handled consistently. I'll also be hardening the admin dashboard roles logic to prevent crashes if a profile is missing.

## Proposed Changes

### Fix Admin Dashboard "Something broke a spine"
- **Graceful Role Loading**: Update `useMyRoleRows` in `src/lib/admin.ts` to handle missing profiles or empty role sets without throwing errors that break the router's `beforeLoad`.
- **Router Guard Safety**: Update the `beforeLoad` check in `src/routes/admin.tsx` to handle potential query failures gracefully.

### Optimize Catalog Performance
- **Paginated Loading**: Ensure `fetchAllPaged` is used consistently for large datasets (books, rentals).
- **Offline Snapshot Refinement**: Tune `staleTime` and `gcTime` for the admin book catalog to balance freshness and speed.
- **Search Optimization**: Refactor the search logic in `BooksTab` to be more efficient on large datasets.

### Fix Library Profile Images
- **Robust URL Mapping**: Refine the signed URL generation in `libraries.$slug.tsx` to correctly handle both full URLs (pasted) and internal storage paths (uploaded).
- **Enrich Tab Fix**: Ensure the "Enrich" tab correctly handles thumbnail generation and updates for books missing covers.

### Miscellaneous
- **Auth Page Polish**: Verify the removal of the backup sign-in option doesn't affect legitimate login flows.
- **delivered Status Synced**: Ensure the "Delivered" status correctly reflects the book as "Out" (red) in all views.

## Technical Details

- **Admin Roles**: Use `maybeSingle()` and explicit error checking in role queries.
- **Image Paths**: Standardize on `library-posts/` prefix for internal storage and full protocol strings for external URLs.
- **Performance**: Increase `staleTime` for static-ish admin queries to 5 minutes to reduce network overhead.
