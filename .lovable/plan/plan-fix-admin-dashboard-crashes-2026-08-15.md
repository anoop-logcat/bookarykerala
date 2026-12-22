# Plan - Fix Admin Dashboard Crashes

Restore stability to the Admin Dashboard's `OverviewTab` by hardening data processing and property access.

## Proposed Changes

### High Priority Fixes

- **Harden `totals` reduction**: Ensure the accumulator is always returned and handle malformed or null rows explicitly.
- **Defensive mapping**: Protect property access in `rows` calculation, specifically for `bookLib`, `inventoryById`, and `bookCounts`.
- **Stat rendering safety**: Ensure `Mini` and `Stat` components handle `undefined` or `null` values by providing safe defaults (0 or "—") before calling `toLocaleString`.
- **Hydration guards**: Add `isHydrated` checks to components that rely on local storage or session storage during initial render to prevent mismatches.

### Technical Details

- Modify `src/routes/admin.tsx`:
    - Refactor `totals` reduction to use explicit returns and null checks.
    - Wrap `rows` mapping in more robust defensive logic.
    - Update `Mini` component to handle `Number(value)` more safely.
- No database schema changes required.
