# Bookary — backup, upgrade & migration runbook

Everything needed to (a) keep restorable copies of the app's data and (b) move to a
self-hosted / own-account Postgres later, without guesswork.

---

## 1. What is already versioned in this repo

| Piece | Where | Notes |
|---|---|---|
| Schema history | `supabase/migrations/*.sql` and `drizzle/migrations/*.sql` | Both histories contain schema changes. Prefer the full hosted database export for a complete schema and auth restore; do not assume either folder alone recreates the current database. |
| Backend config | `supabase/config.toml` | Managed by Lovable Cloud. |
| Backup tooling | `src/lib/backup.functions.ts` | Admin-only server function producing a JSON dump + storage manifest. |
| UI | Admin view → **Export Full Migration Bundle**, also available under **Costs** | Prepare once, then download JSON, SQL, and the public-storage manifest. |

This tool exports the 28 explicitly listed application tables, not a full database
backup. It does not include auth accounts, password hashes, schema, policies,
functions, private storage binaries, or externally hosted images. The allowlist
must be updated when new application tables are added.

## 2. Routine you should keep (5 minutes, monthly)

1. Switch to **Admin** view and open **Export Full Migration Bundle**.
2. Click **Prepare migration files**, then download `bookary-full-data.json`
   and `bookary-import.sql`. Keep catalogue edits paused during export; reads
   are paginated, not a single transaction snapshot.
3. Download `storage-manifest.json`. It lists public files and the names of
   excluded private buckets. If public files exist, prepare and download their ZIP.
4. Log that month's credit usage in the same tab (keeps the cost chart honest).
5. Drop both files in Drive/Dropbox. Keep the last 6.

Restore the destination schema and original auth UUIDs before importing these
records. The generated SQL preserves IDs and skips existing conflicts, but
destination triggers can still create notifications or modify derived values.
Review those triggers on the isolated destination before importing; do not run
the import against the source database. Import compatibility is not yet tested
against a separate destination project.

## 3. Holding storage properly

Storage — not rows — is what actually grows the bill. Rules that keep it flat:

- **Never store originals.** Cover images should be ≤ 400 px wide WebP (~25 KB).
  Activity photos ≤ 1600 px, quality 0.8 (~150 KB). Resize on the client before
  upload; a 4 MB phone photo becomes ~120 KB.
- **One file per record, overwrite on replace.** Use a deterministic path such as
  `covers/<book_id>.webp` and `upsert: true`. Random filenames leave orphans behind
  forever.
- **Delete with the row.** Whenever an activity/post/book is deleted, remove its
  object in the same action, otherwise the bytes stay billed.
- **Prefer remote cover URLs** (Google Books thumbnails) over re-hosting — costs
  nothing and already the default for enriched books.
- **Buckets stay private**, served through signed URLs, batched (already done in
  the library profile pages).
- **Watch the gauge.** The storage gauge on Data & costs is the single number to
  check. Under 2 GB = nothing to think about. Past 70% of the comfort zone,
  compress before you upgrade.
- **Audit quarterly** using bucket usage counts. The migration manifest includes
  only public files and cannot audit excluded private objects.

## 4. Upgrading (staying on Lovable Cloud)

No code changes, no downtime beyond a short restart.

- Disk past ~70% → increase **database disk size**.
- Memory / connection saturation high → increase **database server (compute)** size.
- These are independent; raise only the one the Data & costs page flags.

## 5. Migrating to your own Supabase account

Only worth it when you need a direct Postgres connection string or the full
dashboard. Half a day of work.

1. **Create** a project in your account, same region.
2. **Full backup** — use Lovable **More → Database → Manage → Settings → Export data**
   for the full database export. Inspect its format before restoring into a fresh
   destination; do not mix it blindly with a separate application-data import.
3. **Auth and schema** — restore original accounts/UUIDs and schema first. Same-email
   signup alone does not reconnect memberships, roles, or rentals. Reconfigure OAuth.
4. **Application data** — if needed after the full restore, prepare fresh migration
   files and review/import the SQL into the isolated destination. It does not
   overwrite existing rows and is not a replacement for the full backup.
5. **Storage** — public files can use the manifest/ZIP. Private buckets require a
   separate authorized transfer, preserving object paths and privacy. The app tool
   deliberately does not make buckets public or export private download signatures.
6. **Cutover** — swap `VITE_SUPABASE_URL` and the publishable key, re-add secrets
   (`GOOGLE_BOOKS_API_KEY`, etc.), register the OAuth redirect URIs against the new
   project ref, redeploy.
7. **Fallback** — leave the old backend running read-only for a week.

Before cutover, verify account sign-in, row counts, memberships, rentals, image
downloads, and permissions on the separate deployment. Keep the source unchanged
until these checks pass.
