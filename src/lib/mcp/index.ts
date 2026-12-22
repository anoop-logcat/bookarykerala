import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listLibrariesTool from "./tools/list-libraries";
import searchBooksTool from "./tools/search-books";
import listMyRentalsTool from "./tools/list-my-rentals";

// The OAuth issuer must use the direct backend auth host, not a proxy.
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "bookary-mcp",
  title: "Bookary",
  version: "0.1.0",
  instructions:
    "Tools for the Bookary Malayalam reading library. Use `list_libraries` to see libraries, `search_books` to find titles by name/author/shelf code, and `list_my_rentals` for the signed-in reader's rental history.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [listLibrariesTool, searchBooksTool, listMyRentalsTool],
});
