# Bookary

Bookary is an online catalogue and lending desk for village and town libraries in Kerala. Readers browse a library's books, request a loan, track what they have at home and keep a reading diary. Library staff manage books, loans, members and catalogue details from one admin area.

**Live site**: https://bookary.in
**Contact**: bookarylib@gmail.com

## What it does

- **Catalogue** — books by title, writer, genre, language and library, with covers, synopses and rack numbers.
- **Lending** — loan requests, approvals, hand-overs, returns and due dates, with rules enforced in the database.
- **Reader tools** — reading diary, ratings and reviews shared across copies of the same title, notifications.
- **Staff tools** — book entry with ISBN scanning, publisher metadata comparison, duplicate handling, stock labels and data export.
- **Installable** — works as a home-screen app with offline reading of already loaded lists.

## Tech stack

- React 19 with TanStack Start and TanStack Router (file-based routes in `src/routes`)
- TypeScript, Vite, Tailwind CSS v4
- Postgres backend with row-level security, sign-in and file storage
- Hosted on Vercel (`vercel.json`)

## Development

You need [Bun](https://bun.sh) (or Node.js 20+).

```sh
git clone <this-repository-url>
cd <repository-name>
bun install
bun run dev
```

The app starts on http://localhost:8080.

### Environment variables

Create a `.env` file in the project root:

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | yes | Backend address |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | Public (browser-safe) backend key |
| `VITE_SUPABASE_PROJECT_ID` | yes | Backend project id |
| `VITE_AUTH_OAUTH_MODE` | no | Set to `supabase` to use the backend's own Google sign-in |
| `VITE_DEFAULT_LIBRARY_ID` | no | Library shown first on this deployment |
| `VITE_VAPID_PUBLIC_KEY` | no | Device notifications |
| `VITE_ADSENSE_CLIENT`, `VITE_ADSENSE_SLOT` | no | Ad units on book pages |

Never commit private keys. Only the publishable key belongs in the browser.

### Commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Start the development server |
| `bun run build` | Production build |
| `bun test` | Run the tests |
| `bun run lint` | Check code style |

## Database

Schema changes live in `supabase/migrations` and `drizzle/migrations`. The `own-backend-*.sql` files in the project root are standalone, re-runnable updates for a separately hosted database; run each once in that database's SQL editor after deploying the matching code.

Backups and moving to another database are described in [MIGRATION.md](MIGRATION.md). The Android build is described in [ANDROID.md](ANDROID.md).

## Deployment

Pushing to `main` deploys to production on Vercel. For a safer flow, work on a `dev` branch (deployed as a Vercel preview) and merge into `main` when it is ready.

## License

All rights reserved. The catalogue data, covers and descriptions belong to Bookary and its member libraries and may not be copied or redistributed.
