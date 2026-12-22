import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportMigrationPage, exportStorageManifest } from "@/lib/backup.functions";
import { EXPORT_TABLES, buildImportSql, downloadExport, type ExportRows, type StorageFile } from "@/lib/migration-export";

export function MigrationExportTool() {
  const readPage = useServerFn(exportMigrationPage);
  const readStorage = useServerFn(exportStorageManifest);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState<{ data: Blob; sql: Blob; manifest: Blob; files: StorageFile[]; privateBuckets: string[] } | null>(null);
  const [archive, setArchive] = useState<Blob | null>(null);

  async function prepare() {
    setBusy(true); setError(""); setReady(null); setArchive(null);
    try {
      const tables: Record<string, ExportRows> = {};
      for (const table of EXPORT_TABLES) {
        tables[table] = [];
        let expected: number | undefined;
        for (let offset = 0; ; offset += 500) {
          setStatus(`Reading ${table} · ${offset.toLocaleString()} rows`);
          const page = await readPage({ data: { table, offset } });
          if (expected !== undefined && page.total !== expected) throw new Error("Records changed during export; try again when catalogue updates are paused.");
          expected = page.total;
          const rows = JSON.parse(page.rowsJson) as ExportRows;
          tables[table].push(...rows);
          if (tables[table].length >= page.total) break;
          if (rows.length === 0) throw new Error(`Incomplete export for ${table}.`);
        }
      }
      setStatus("Checking public storage files…");
      const storage = await readStorage();
      const base = import.meta.env.VITE_SUPABASE_URL.replace(/\/$/, "");
      const files = storage.files.map(f => ({ ...f, public_url: `${base}/storage/v1/object/public/${encodeURIComponent(f.bucket_name)}/${f.file_path.split("/").map(encodeURIComponent).join("/")}` }));
      const manifest = { generated_at: new Date().toISOString(), files, skipped_private_buckets: storage.skipped_private_buckets };
      setReady({ data: new Blob([JSON.stringify(tables, null, 2)], { type: "application/json" }), sql: new Blob([buildImportSql(tables)], { type: "application/sql" }), manifest: new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }), files, privateBuckets: storage.skipped_private_buckets });
      setStatus(`${Object.values(tables).reduce((n, rows) => n + rows.length, 0).toLocaleString()} rows · ${EXPORT_TABLES.length} tables · ${files.length} public files`);
    } catch (e) { setError(e instanceof Error ? e.message : "Export failed. Please try again."); setStatus(""); }
    finally { setBusy(false); }
  }

  async function prepareZip() {
    if (!ready) return;
    setBusy(true); setError(""); setArchive(null);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      zip.file("storage-manifest.json", ready.manifest);
      for (const [i, file] of ready.files.entries()) {
        setStatus(`Downloading public file ${i + 1} of ${ready.files.length}`);
        if (file.file_path.split("/").some(p => p === ".." || p === ".")) throw new Error("Unsafe storage path; archive was not produced.");
        const response = await fetch(file.public_url);
        if (!response.ok) throw new Error(`Could not download ${file.bucket_name}/${file.file_path}; archive was not produced.`);
        zip.file(`${file.bucket_name}/${file.file_path}`, await response.blob());
      }
      setArchive(await zip.generateAsync({ type: "blob", compression: "STORE" }));
      setStatus("Public storage archive ready");
    } catch (e) { setError(e instanceof Error ? e.message : "Archive preparation failed."); }
    finally { setBusy(false); }
  }

  return <>
    <Button variant="outline" onClick={() => setOpen(true)}><Download />Export Full Migration Bundle</Button>
    {open && <div role="dialog" aria-modal="true" aria-label="Export Full Migration Bundle" className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4">
      <section className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-lg border border-border bg-background p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold">Export Full Migration Bundle</h2><Button variant="ghost" size="icon" aria-label="Close migration export" disabled={busy} onClick={() => setOpen(false)}><X /></Button></div>
        <p className="my-4 text-sm text-muted-foreground">Contains private member data. Keep downloads secure. This is a data-only export: restore your schema and original sign-in accounts first. Passwords, sessions, and private storage files are not included.</p>
        <Button disabled={busy} onClick={prepare}>{busy ? <LoaderCircle className="animate-spin" /> : <Download />}{busy ? "Preparing…" : "Prepare migration files"}</Button>
        {status && <p role="status" className="my-3 break-words text-sm">{status}</p>}
        {error && <p role="alert" className="my-3 break-words text-sm text-destructive">{error}</p>}
        {ready && <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} variant="outline" onClick={() => downloadExport(ready.data, "bookary-full-data.json")}><Download />Data JSON</Button>
            <Button disabled={busy} variant="outline" onClick={() => downloadExport(ready.sql, "bookary-import.sql")}><Download />Import SQL</Button>
            <Button disabled={busy} variant="outline" onClick={() => downloadExport(ready.manifest, "storage-manifest.json")}><Download />Storage manifest</Button>
          </div>
          {ready.privateBuckets.length > 0 && <p className="break-words text-sm text-muted-foreground">Private buckets excluded: {ready.privateBuckets.join(", ")}. Transfer these separately; their privacy has not been changed.</p>}
          {ready.files.length > 0 && <Button variant="outline" disabled={busy} onClick={prepareZip}>Prepare public assets ZIP</Button>}
          {archive && <Button disabled={busy} onClick={() => downloadExport(archive, "bookary-public-assets.zip")}><Download />Download public assets ZIP</Button>}
        </div>}
      </section>
    </div>}
  </>;
}