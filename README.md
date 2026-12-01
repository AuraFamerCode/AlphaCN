# AlphaCN

AlphaCN is a component-pattern catalog and workspace for reusable coding-agent skills. The React and Vite frontend is served by an Express application. Supabase provides account authentication, hosted Postgres storage with row-level security, and Realtime updates for analysis jobs.

The catalog is a seeded collection of illustrative previews, not a public marketplace. Component source code, installation links, creator names, and engagement numbers are examples.

## Features

- Browse, search, filter, and sort a shared component catalog.
- Create an account with Supabase Auth; recover a forgotten password by email.
- Sync favorites, saved skills, and component ideas to a private per-user workspace.
- Create a local `SKILL.md` draft without sending a network request; edit, save, or download it.
- Optionally generate a skill with the server-side OpenAI integration.
- Receive live updates for skill-generation analysis jobs over an authenticated WebSocket.
- Export and import JSON backups. Imports merge records rather than replacing the workspace.
- Use the app in browser-only mode when Supabase is not configured.
- Switch between light and dark themes. Theme and the current Skill Studio prompt remain local to the browser.

## Requirements

- Node.js **22.12+** (required by the pinned Vite and Supabase packages).
- npm.
- A Supabase project for accounts and shared data. Without it, the public sample UI and browser-only features remain available.

## Run locally

```sh
npm ci
npm run dev
```

The Express development server starts Vite middleware and listens on `http://localhost:5178` by default. To change the port, pass `--port` or set `PORT`:

```sh
npm run dev -- --port 3000
```

Create a root `.env.local` file for server settings. It is ignored by Git:

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
# Optional, required only for AI skill generation:
OPENAI_API_KEY=your-openai-api-key
```

The server reads `.env.local` in development and reads environment variables directly in production. These are the supported server environment variables:

| Variable | Required | Where to get it |
| --- | --- | --- |
| `SUPABASE_URL` | Yes, for accounts and shared catalog data | Supabase **Project Settings → API → Project URL** |
| `SUPABASE_ANON_KEY` | Yes, for accounts and shared catalog data | Supabase **Project Settings → API Keys → anon/publishable key** |
| `OPENAI_API_KEY` | Optional; enables AI skill generation | [OpenAI API keys](https://platform.openai.com/api-keys) |

For a published FreeMilk deployment, enter these values in the app's registered API keys in **Project Details**, then publish again. Local `Run` reads `.env.local` instead. Never use a Supabase service-role key in this app: the browser uses the anon/publishable key, while the server forwards each signed-in user's access token to Supabase, where row-level security enforces ownership.

### Set up Supabase

1. Create a project at [Supabase](https://index.trygravity.com/go/b5ebd87f-b269-4eb0-8739-58de4a913661).
2. In the Supabase SQL Editor, run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql). It creates the public catalog, user-owned tables, constraints, indexes, RLS policies, grants, Realtime publication entries, and the initial catalog rows.
3. Copy the project's **Project URL** and **anon/publishable key** into `.env.local` as `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
4. In Supabase Auth settings, enable email/password sign-in and set the Site URL and allowed redirect URLs to include the local app origin (`http://localhost:5178`) and each deployed app origin. Email confirmation and password recovery return to the app origin.
5. Restart `npm run dev`. The app's account button should now offer sign-up and sign-in.

If the server has valid Supabase settings but the migration has not been applied, shared catalog and account-data requests will report a database setup error.

## Using the workspace

### Accounts and shared data

Sign up or sign in from the header. Favorites, saved skills, and ideas are private to the signed-in user and sync across devices. Signing out returns to browser-only storage. The Skill Studio prompt and theme preference are still browser-local.

Existing browser-only data is not silently moved to an account. Before signing in for the first time on a browser with work to keep, export a backup. After signing in, import that backup to merge its favorites, skills, and ideas into the account. Backups are regular, unencrypted JSON files; store them privately.

### Catalog and ideas

Catalog data comes from `catalog_components` when Supabase is configured and available; otherwise AlphaCN shows the bundled sample catalog. Catalog content and statistics are illustrative. Use **Add a component** to save a private idea with its name and repository URL. Ideas are not published or submitted to a third party.

### Skill Studio

Choose **Create local draft** to turn a task description (20–3,000 characters) into a structured starter without sending the prompt anywhere. Edit the Markdown, then save it locally or to the signed-in account, or download it as `SKILL.md`.

**Generate with AI** requires a signed-in account and `OPENAI_API_KEY` on the server. The prompt is sent to the server, then to OpenAI's Chat Completions API using `gpt-4o-mini`. Do not include credentials, private source code, or sensitive information. If AI generation is unavailable, AlphaCN offers a local starter draft instead. The server applies a best-effort in-memory limit of five requests per minute per client IP; this is not a globally shared rate limiter.

### Backup and restore

Export creates an AlphaCN JSON backup containing favorites, skills, ideas, the current prompt, and theme. Import validates version 1 backups and merges them with the current data, keeping current records when IDs or idea names/URLs match. A backup is limited to 1 MB. The local prompt and theme remain local even when the rest of the imported data is synced to an account.

## Backend API

The Express server exposes:

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Health and database-configuration status |
| `GET /api/config` | Public Supabase URL/key config for initializing browser Auth |
| `GET /api/catalog` | Public seeded catalog |
| `/api/favorites` | Authenticated list, add, and remove favorites |
| `/api/skills` | Authenticated list, save/update, and delete saved skills |
| `/api/ideas` | Authenticated list, create, and delete component ideas |
| `GET /api/analysis` | Authenticated recent analysis-job history |
| `POST /api/generate-skill` | Authenticated AI skill generation and job status updates |
| `ws(s)://<app-origin>/ws` | Authenticated Supabase Realtime analysis-job updates |

Except for `/api/health`, `/api/config`, and `/api/catalog`, REST routes require `Authorization: Bearer <Supabase access token>`. The WebSocket client authenticates with its first message, `{"type":"auth","accessToken":"<Supabase access token>"}`. The API validates inputs and uses that user's token for database access; RLS policies scope records to `auth.uid()`. No service-role key is used or required.

## Build and test

```sh
npm test
npm run build
```

Tests use Node's built-in test runner. They cover local skill drafting, AI-handler request behavior with a mocked provider, backup validation/merge, backend input validation, and setup/health behavior without Supabase. They do not require live Supabase or OpenAI credentials.

`npm run preview` builds the frontend and serves it through the production Express server. To run the production server separately after building, use `npm start`.

## Deploy

Deploy AlphaCN as a Node server/container that runs the included `Dockerfile`. The container builds the Vite assets and starts Express on `0.0.0.0:$PORT` (default port `8080`). Configure `SUPABASE_URL` and `SUPABASE_ANON_KEY` as server environment variables. Add `OPENAI_API_KEY` only if AI generation is required. Do not expose these values through `VITE_*` variables or commit them.

The application requires a server runtime; it is not a static-only deployment. The old Vercel serverless generator has been moved into the Express server so the AI endpoint cannot bypass the account-authentication middleware.

## Project structure

```text
.
├── server.js                          Process entry point and development/production hosting
├── server/
│   ├── app.js                          Express API routes and middleware
│   ├── config.js                       Environment and Supabase client setup
│   ├── database-errors.js              Database error responses
│   ├── generate-skill.js                Server-side OpenAI skill generator
│   ├── realtime.js                      Authenticated WebSocket/Realtime updates
│   ├── serializers.js                   Database-to-API response mapping
│   └── validation.js                    Request validation and limits
├── src/
│   ├── App.jsx                        React application, account flows, and workspace UI
│   ├── backend.js                     Supabase Auth, API requests, and WebSocket client
│   ├── catalog.js                     Bundled illustrative catalog fallback
│   ├── local-data.mjs                 Backup validation and merge behavior
│   ├── Preview.jsx                    Icons and component-preview miniatures
│   ├── main.jsx                       React entry point and theme initialization
│   └── styles.css                     Base UI and preview styles
├── supabase/migrations/               Database schema, RLS, seed data, and Realtime setup
├── tests/project.test.js              Node.js tests
├── Dockerfile                         Production container build
├── package.json                       Scripts and pinned dependencies
└── vite.config.mjs                    Vite configuration
```

## Troubleshooting

- **The account button says account services are not configured:** set `SUPABASE_URL` and `SUPABASE_ANON_KEY` on the server and restart it.
- **The shared catalog or workspace reports a database setup error:** apply the SQL migration to the same Supabase project configured in the server environment.
- **Sign-up or password recovery does not return to the app:** check the Supabase Auth Site URL and allowed redirect URLs for the exact local or deployed origin.
- **AI generation is unavailable:** confirm that `OPENAI_API_KEY` is set on the server and that the account is signed in. Local skill drafts remain available without it.
- **Browser-only work is missing after sign-in:** sign out, export a backup from the browser-only workspace, sign in again, and import the backup.
- **A save fails in browser-only mode:** check browser storage permissions and available space; export a backup before clearing site data.
