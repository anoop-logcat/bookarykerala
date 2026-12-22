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
  name: "list_my_rentals",
  title: "List my rentals",
  description:
    "List the signed-in reader's rentals (active, delivered, returned) with book title, status, and due date. RLS scopes results to the caller.",
  inputSchema: {
    status: z
      .enum(["all", "active", "returned"])
      .optional()
      .describe("Filter by rental state (default 'all'). 'active' = anything not yet returned."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const sb = supabaseForUser(ctx);
    let q = sb
      .from("rentals")
      .select("id, tracking_status, rented_at, due_at, returned_at, book_id, books(title, title_ml, author, shelf_code)")
      .eq("user_id", ctx.getUserId()!)
      .order("rented_at", { ascending: false })
      .limit(100);

    if (status === "returned") q = q.not("returned_at", "is", null);
    else if (status === "active") q = q.is("returned_at", null);

    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? [], null, 2) }],
      structuredContent: { rentals: data ?? [] },
    };
  },
});
