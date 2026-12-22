export const EXPORT_TABLES = [
  "libraries", "profiles", "user_roles", "title_profiles", "books", "library_memberships",
  "rentals", "rental_status_public", "waitlist", "reading_diary", "reviews", "notifications",
  "favorites", "library_posts", "library_post_comments", "library_post_likes", "book_suggestions",
  "book_description_drafts", "advertisements", "ad_events", "adsense_events", "ai_chat_messages",
  "app_settings", "credit_usage_log", "profile_cards", "profile_view_log", "transaction_log", "visitor_pings",
] as const;
export type ExportTable = typeof EXPORT_TABLES[number];
export type ExportRows = Record<string, unknown>[];
export type StorageFile = { bucket_name: string; file_path: string; public_url: string; size: number | null };

export function requireExportAdmin(isAdmin: unknown) {
  if (isAdmin !== true) throw new Error("Only admins can export migration data.");
}

function literal(value: string) { return "'" + value.replaceAll("'", "''") + "'"; }

export function buildImportSql(tables: Record<string, ExportRows>) {
  const statements = [
    "-- DATA ONLY: restore the schema and auth users with original UUIDs first.",
    "-- Existing rows are not overwritten. Review triggers on the destination before import.",
    "BEGIN;", "SET LOCAL standard_conforming_strings = on;",
  ];
  for (const table of EXPORT_TABLES) {
    for (const row of tables[table] ?? []) {
      const columns = Object.keys(row);
      if (!columns.length) continue;
      const quoted = columns.map(c => '"' + c.replaceAll('"', '""') + '"').join(", ");
      statements.push(`INSERT INTO public."${table}" (${quoted}) SELECT ${quoted} FROM json_populate_record(NULL::public."${table}", ${literal(JSON.stringify(row))}::json) ON CONFLICT DO NOTHING;`);
    }
  }
  statements.push(`DO $bookary_admin$
DECLARE target_id uuid;
BEGIN
  SELECT id INTO target_id FROM auth.users WHERE lower(email) = 'anirudhpkndl@gmail.com';
  IF target_id IS NULL THEN
    RAISE NOTICE 'Admin email not found; restore the original auth account before assigning the role.';
  ELSIF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = target_id AND role = 'admin') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (target_id, 'admin') ON CONFLICT DO NOTHING;
  END IF;
END $bookary_admin$;`, "COMMIT;");
  return statements.join("\n\n");
}

export function downloadExport(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}