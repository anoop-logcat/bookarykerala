import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { EXPORT_TABLES, requireExportAdmin, type StorageFile } from "./migration-export";

export const exportMigrationPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ table: z.enum(EXPORT_TABLES), offset: z.number().int().min(0) }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { data: allowed, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error) throw new Error("Could not verify admin access.");
    requireExportAdmin(allowed);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const key = data.table === "app_settings" ? "key" : data.table === "title_profiles" ? "title_key" : data.table === "book_description_drafts" ? "book_id" : data.table === "rental_status_public" ? "rental_id" : data.table === "library_post_likes" ? "post_id" : "id";
    let query = supabaseAdmin.from(data.table).select("*", { count: "exact" }).order(key);
    if (data.table === "library_post_likes") query = query.order("user_id");
    const result = await query.range(data.offset, data.offset + 499);
    if (result.error) throw new Error(`Export failed for ${data.table}. No complete bundle was produced.`);
    return { rowsJson: JSON.stringify(result.data), total: result.count ?? 0 };
  });

export const exportStorageManifest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { data: allowed, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error) throw new Error("Could not verify admin access.");
    requireExportAdmin(allowed);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const buckets = await supabaseAdmin.storage.listBuckets();
    if (buckets.error) throw new Error("Could not list storage buckets.");
    const files: StorageFile[] = [];
    for (const bucket of buckets.data.filter(b => b.public)) {
      const folders = [""];
      while (folders.length) {
        const folder = folders.pop();
        if (folder === undefined) continue;
        for (let offset = 0; ; offset += 100) {
          const page = await supabaseAdmin.storage.from(bucket.id).list(folder, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
          if (page.error) throw new Error(`Could not list files in ${bucket.id}.`);
          for (const item of page.data) {
            const path = folder ? `${folder}/${item.name}` : item.name;
            if (!item.id) { folders.push(path); continue; }
            files.push({ bucket_name: bucket.id, file_path: path, public_url: "", size: typeof item.metadata?.size === "number" ? item.metadata.size : null });
          }
          if (page.data.length < 100) break;
        }
      }
    }
    return { files, skipped_private_buckets: buckets.data.filter(b => !b.public).map(b => b.id) };
  });
