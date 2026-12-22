# Roadmap

- [x] Keep Metadata cards, counts and comparisons still during background checks; Show new results applies them and pauses checking (signed-in desktop/phone checks with controlled books and publisher responses; all background writes blocked)
- [x] Metadata shows publisher genre, language, edition, format, binding and list price; older saved matches fill in automatically (checked signed in as admin on real data; 314 of 468 saved DC matches filled during the check, the rest fill when Metadata is next opened)
- [x] Admin no longer reloads or re-checks sign-in on filter/search changes, failed access re-checks, or new app versions (checked signed in; the new-version notice is unverified because it only runs on the published site)

- [x] Add Admin Metadata cover gallery with full open synopses and easy per-field review; desktop/mobile controls verified with simulated staff/book data, 23 metadata tests pass; standalone gallery has 229 comparisons and 458 open synopses
- [ ] Verify a real catalogue save in Admin Metadata (needs a safe test record; gallery viewing is checked signed in, but these checks never write real books)

- [x] Check all 4,682 books against DC Books and save results for Enrich (299 same writer, 54 writer differs slightly, 115 different writer, 4,214 not found)

- [x] Add newest-first publisher comparison in Admin Enrich with per-field approval and safe saves
- [x] Verify metadata selection tests, typecheck, and signed-in comparison screen — live title/ISBN candidates and approval controls checked on desktop/mobile; no real catalogue rows changed during testing

- [x] Escape all JSON-LD scripts and reject invalid library slugs; four regression tests pass and a malicious library URL displays 404 without executing injected JavaScript
- [ ] Verify populated library navigation and the JSON-LD fix on the external deployment (blocked: local library directory remains loading; external deployment not verified)

- [x] Prepare fixes for the three staff self-rental findings and regression tests
- [ ] Apply and verify staff rental protections on live databases (blocked: project database unavailable; external database requires owner execution of scripts/security/prevent-staff-self-rentals.sql)

- [x] Clean removable platform branding from application source while preserving preview, OAuth, and hosting integrations; generated files, required package names, auth.tsx, and vercel.json remain unchanged
- [x] Verify renamed error reporting and public sign-in page (6 tests pass; homepage and sign-in/signup forms open without runtime errors; live OAuth and external deployment unverified)

- [x] Restrict device-alert delivery to trusted browser services (4 tests pass; unauthenticated sender returns 401; live device delivery and external deployment unverified)
- [x] Check automatic registration, Profile notification controls, database dispatch, foreground alerts, and background display; apply the same destination guard when registering devices

- [x] Add signup email-confirmation screen, resend, and return to sign-in (desktop/mobile verified with simulated email responses; live email delivery remains unverified)
- [x] Sweep all account-creation entry points and show recovery guidance for expired confirmation callbacks

- [x] Restrict library onboarding requests to main admins
- [x] Show reliable missing-cover totals in Enrich
- [x] Add cover viewing and manual editing in Enrich
- [x] Load and fix the selected security findings
- [x] Add private description drafts, review, and publishing in the catalog
- [x] Verify draft privacy and the save/review/publish workflow
- [x] Limit ads to content-rich pages for AdSense review
- [x] Verify public catalogue access and suppress ads on thin or private pages
- [x] Audit and replace deployment-dependent brand assets
- [x] Normalize legacy storage image URLs and verify graceful fallbacks
- [x] Sweep remaining image previews, shared-book images, and offline logo caching
- [x] Add and verify the admin-only migration data, SQL, and public-storage export (real JSON/SQL/manifest downloads verified; all current buckets private, so public-assets ZIP has no live files to test)
- [x] Sweep migration entry points, download failures, source-data safety, and migration instructions (both admin locations and librarian/signed-out visibility verified; destination restore and public-assets ZIP remain unverified)
- [x] Home page never hangs on shelf counts; default library is configurable and stale saved libraries recover
- [x] Smoother scrolling and loading on all pages (remove scroll-lag effects)
- [x] Admin and librarian tabs fit phone screens without sideways scrolling
- [x] Book animation while library profile photos load
- [x] Push notifications to users' phones/computers even when the app is closed
- [x] Diary shows the animation until all books are loaded (anirudhpkndl@gmail.com: 2 then 4)

- [x] Apply and verify admin-only personal loan management in the project database; six isolated database tests pass, including other-admin handling and double-booking protection
- [ ] Verify admin personal loans through the signed-in UI (blocked: requester account has no admin access in this preview)
- [ ] Roll out admin personal-loan exception on bookary.in (blocked: owner must run own-backend-admin-own-loans.sql on its separate database)

- [x] Add ISBN lookup and camera scanning to Add book, retaining editable results
- [x] Test checksum validation, exact-edition matching, lookup fallbacks and scanner controls — 10 unit tests pass; live Open Library lookup, simulated EAN-13 camera scan, autofill preservation, unavailable service fallback and mobile layout verified
- [ ] Verify scanning on the owner’s physical phone and bookary.in deployment (blocked: requires owner device and external deployment)

- [x] Enrich: Data found / Not found / Used / Done lists shared by all staff, sort and filters, comparison in its own window, no list reloads
- [x] Book page, diary and rentals show the same cover as catalogue cards
- [x] Check all 4,214 DC-unmatched books against Chintha and Mathrubhumi; saved results verified in Lovable Cloud (299 exact, 65 review, 115 conflict, 4,203 not found across all 4,682 records)
- [ ] Roll out on bookary.in (owner must run own-backend-metadata-matches-v2.sql)

- [x] Move comparison into a dedicated Metadata tab with Exact match, Review, All, Used and Done queues
- [x] Preserve workspace state and verify queue rules (13 tests pass, typecheck clean)
- [ ] Test the signed-in Metadata workflow on the owner's admin account (blocked: test account lacks admin access)

- [x] Readable book links (title + library), old links redirect; search suggestions show covers (checked in preview)
- [x] Catalogue order: shelf with cover, shelf, rented out, out of stock; Admin Books shows Available / Reserved / Rented out / Out of stock with a filter (13 tests pass)
- [ ] Check Popular-not-repeated on the home screen and the Admin stock labels while signed in (blocked: no test sign-in for this preview)
- [ ] Roll out the new order on bookary.in (owner must run own-backend-stock-order.sql; until then it keeps the older order)

- [x] Librarian alerts: new suggestions now alert staff; chime, on-screen alert and stronger device notifications; alerts notice in Admin (live alert checked in preview, 3 tests pass)
- [ ] Roll out suggestion alerts on bookary.in (owner must run own-backend-suggestion-alerts.sql)
- [ ] Confirm a device notification arrives with Bookary closed on a real phone (blocked: needs the owner's phone on the published site; no device is registered yet)
