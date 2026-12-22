<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep public catalogue access, ad and search-index eligibility in `src/lib/content-policy.ts`; personal shelves remain authenticated and ads require an explicit loaded-content signal.
- Serve AdSense only through content-gated inline units, not a global fixed banner, so empty pages and sign-in transitions cannot request ads.
- Hosting: builds target Vercel when the VERCEL env var is set (vite.config.ts), otherwise the default Lovable target — keeps both hosts working from one codebase.
- Serve the brand logo from public/logo.png; resolve database image paths through src/lib/image-url.ts and use SafeImage or BookCover fallbacks so images remain portable across hosts without redirecting private signatures.
- Migration exports use authenticated, server-verified admin functions with allowlisted application tables and paginated reads; include public storage only and never expose auth credentials or change source permissions.
- Default library: `VITE_DEFAULT_LIBRARY_ID` (optional, per deployment) wins, else the `is_default` library; a remembered library missing from the backend resets to that default — so separate deployments with different IDs never show empty catalogues.
- Google sign-in uses the Lovable OAuth broker by default; deployments on a self-managed backend set `VITE_AUTH_OAUTH_MODE=supabase` to use that backend's own Google provider — one codebase serves both hosts.
- Signup without a session stays on the email-confirmation screen; signup and resend use the same-origin `/auth` callback so confirmation returns to the correct deployment.

- Device push: new `notifications` rows trigger a pg_net call to `/api/public/push-dispatch`, which claims fresh unpushed rows atomically and sends via @pushforge/builder (Worker-safe Web Crypto); the private key lives in the `VAPID_PRIVATE_JWK` secret — the endpoint requires an x-push-secret header matching the server-only push_dispatch_config row.
- Staff alert kinds: `src/lib/staff-alerts.ts` (bell, chime, push sender); one tag per push so alerts never replace each other.
- Validate stored and built push destinations against browser-vendor HTTPS hosts and disable redirects via `src/lib/push-endpoint.ts`; user-supplied device URLs must never enable arbitrary outbound requests.
- Wide admin tables use `table.mobile-stack` + `useStackedTableLabels` so they become labelled cards on phones instead of scrolling sideways.
- Avoid `backdrop-filter` on repeated cards and `background-attachment: fixed`; both caused scroll lag on long catalogue pages.
- Application error boundaries use `src/lib/error-reporting.ts` and `reportAppError`; preserve the optional platform diagnostic bridge and generated integration identifiers so branding cleanup cannot break preview, authentication, or hosting.
- Staff rental protections belong in database functions and a direct-write trigger; admins and librarians may handle their own loans (owner choice); readers never change loan status; lock book rows before availability checks to prevent self-approval and double-booking. Only another member's active delivered loan blocks a hand-over, because book availability labels are often stale.
- Serialize every JSON-LD script with `safeJsonLd` from `src/lib/json-ld.ts` and validate library slugs with `src/lib/library-slug.ts` before rendering metadata; JSON transport escaping alone cannot prevent HTML script termination.
- Sponsor ads choose pages via `advertisements.placements` (empty = all reader pages) using `src/lib/ad-placements.ts`; one cached list feeds popup and banners and closed ads stay closed per session, so page changes never reload or re-open ads, and admin/auth pages never show them.
- Owner cancellations of rental requests/reservations go through SECURITY DEFINER RPCs that set the transaction-local `bookary.owner_cancel` flag, which the rental update triggers honour — keeps direct writes locked down.

- ISBN lookups validate checksums and exact editions in `src/lib/isbn.ts`; fill only empty Add Book fields and load the camera decoder dynamically with track cleanup, so staff edits and camera privacy are preserved.
- ISBN lookup order: Bookary catalogue → DC Books/Chintha (Indian ISBNs) → Open Library → Google Books; Chintha goes through a server function (blocks browsers); Mathrubhumi has no ISBNs.
- Publisher check results are shared in `book_metadata_matches`, keyed by book and a title/author signature (reused across libraries for the same signature); `sources` records which stores were searched (DC Books, then Chintha and Mathrubhumi via a server function) and `used_at`/`done_at` drive the shared Used/Done lists; a backend without those columns falls back to DC-only checks and on-device marks.
- Reader surfaces show covers through `applyCatalogueCovers` in `src/lib/books.ts` (the `book_works` view), so the book page, diary and rentals always match the catalogue cards.
- Metadata comparison lives in the dedicated Admin Metadata tab, kept mounted after first opening to preserve scan and list state; publisher candidates require edition confirmation and explicit per-field selection, with optimistic field checks and RLS-backed saves to avoid silent overwrites.

- Other Kerala publishers have no usable catalogue: `searchOtherPublishers` filters Google Books by `OTHER_PUBLISHERS` in `src/lib/isbn.ts`; results are manual candidates, never auto-verified.
- Reader synopses and book share descriptions use `cleanDescription` with no minimum length, so saved publisher entities are decoded without losing short descriptions or modifying stored records.
- Book links: `bookParam`/`parseBookParam` in `src/lib/book-url.ts` (title, library slug, short id); `fetchBook` takes either form and the book page redirects full-id links, so old links never break.
- Catalogue order: `stockRank` in `src/lib/books.ts` mirrors `book_works.stock_rank` (fallback `is_out` where the column is missing); admin stock labels use `src/lib/admin-stock.ts`, where an open loan outranks the saved label.
- `/admin` never drops review state: `beforeLoad` skips on `cause === "stay"`, failed role re-checks throw (roles kept), and new versions show a Reload toast there.
