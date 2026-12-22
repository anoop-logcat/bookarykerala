import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";

function supabaseForUser(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default defineTool({
  name: "search_books",
  title: "Search books",
  description:
    "Search the Bookary catalog by title (English or Malayalam), author, or shelf code. Returns up to `limit` matching works with rack, availability, and rating.",
  inputSchema: {
    query: z.string().trim().min(1).describe("Free text: title, author, or shelf/rack code."),
    library_slug: z
      .string()
      .trim()
      .optional()
      .describe("Optional library slug to scope the search (e.g. 'safdar-hashmi-mayyil')."),
    limit: z.number().int().min(1).max(50).optional().describe("Max results (default 20)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, library_slug, limit }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const sb = supabaseForUser(ctx);

    let libraryId: string | null = null;
    if (library_slug) {
      const { data: lib } = await sb.from("libraries").select("id").eq("slug", library_slug).maybeSingle();
      if (!lib) return { content: [{ type: "text", text: `Library not found: ${library_slug}` }], isError: true };
      libraryId = (lib as { id: string }).id;
    }

    const cap = limit ?? 20;
    let q = sb
      .from("book_works")
      .select("work_id, title, title_ml, author, author_ml, shelf_code, rating, availability, is_out, cover_url, library_id")
      .limit(cap);
    if (libraryId) q = q.eq("library_id", libraryId);
    // Strip filter-syntax and wildcard characters so the text can't alter the query.
    const safe = query.replace(/[,()"'\\%*_:.]/g, " ").replace(/\s+/g, " ").trim();
    if (!safe) return { content: [{ type: "text", text: "[]" }], structuredContent: { results: [] } };
    const pat = `"%${safe}%"`;
    q = q.or(
      [
        `title.ilike.${pat}`,
        `title_ml.ilike.${pat}`,
        `author.ilike.${pat}`,
        `author_ml.ilike.${pat}`,
        `shelf_code.ilike.${pat}`,
      ].join(","),
    );

    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? [], null, 2) }],
      structuredContent: { results: data ?? [] },
    };
  },
});
