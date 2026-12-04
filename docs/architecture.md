# AlphaCN Architecture

This document describes how the application is composed and how its local account, workspace, and live-update data flows through it. For installation and environment setup, start with the [project README](../README.md). For endpoint payloads, see the [HTTP and WebSocket API reference](api.md).

For the same picture as one page, open the **architecture diagram** at `/architecture.html` (`public/architecture.html`) while the development server is running — it maps the client, the transport, the Express routes, the store, the module helpers, the external services, and the startup sequence, with each flow highlighted on demand.

## Runtime layout

```text
Browser
  ├─ React UI (src/App.jsx, src/Marketplace.jsx)
  ├─ Bundled catalog and starter library (src/catalog-data.json, src/starter-skills.json)
  ├─ REST and auth client (src/backend.js)
  └─ WebSocket client (/ws)
          │ same origin
          ▼
Node.js process (server.js)
  ├─ Express API (server/app.js)
  ├─ x402 payment protocol (server/x402.js)
  ├─ WebSocket upgrade/auth (server/realtime.js)
  ├─ Prisma repository (server/store.js)
  ├─ SQLite database (data/alphacn.db)
  └─ Vite middleware in development / dist assets in production
```

`server.js` loads `.env.local`, applies pending Prisma migrations, initializes the SQLite-backed store, creates the Express app, and attaches the WebSocket server to the same HTTP server. Development serves Vite middleware from that process. Production serves the built `dist/` frontend from Express. Both transports use the same origin and database.

The shared sample catalog lives in `src/catalog-data.json`: 137 illustrative previews across 12 categories, used by the frontend and the Express API. It is illustrative catalog data, not a live public marketplace. The Skill Studio starter library is a separate client-side bundle, `src/starter-skills.json`, holding 24 starter skills; the client loads a starter's prompt and Markdown without a network request.

## Request and account flow

1. On startup, the server reads configuration, applies the migrations in `prisma/migrations`, and connects to `DATABASE_URL` (default `file:../data/alphacn.db`, relative to the Prisma schema). If the database is empty and the legacy `DATA_FILE` JSON exists, the server imports it once before seeding the configured administrator.
2. Sign-up and sign-in send email/password over HTTPS in a deployed environment, or over localhost during development. Emails are trimmed and lowercased; passwords must be 8–128 characters.
3. The server hashes passwords with Node's `scrypt`. On successful authentication it issues a random opaque session token. Only a SHA-256 hash of each token is stored in SQLite; the browser keeps the raw token in local storage under `alphacnSessionToken` and sends it as a Bearer token.
4. Sessions expire after 30 days. Sign-out removes the selected session from the store. Authenticated REST handlers resolve the token to a public user before accessing that user's records.
5. Favorites, skills, ideas, and analysis jobs are filtered by the authenticated user's ID. Role checks gate the marketplace and admin routes; the overview exposes aggregate counts and per-account record counts without saved content.

## Roles and the marketplace

Accounts carry one of three roles: `buyer` (default), `creator`, and `admin`. `server/authorization.js` owns the role values and the `requireRole` middleware; the store sets new accounts to `buyer`, promotes the configured administrator on startup, and maps legacy `user` rows to `buyer` during migration. A signed-in buyer can enable creator access with `POST /api/roles/creator`, and an administrator can assign any role except their own.

Creators publish a saved skill through `Listing`: a public slug, display metadata, a USDC price in atomic units, an optional payout address, and a copy of the skill Markdown taken at publish time. `Purchase` records an entitlement and `Payment` records each x402 authorization with a unique `(network, nonce)` pair, which is what prevents replay. Listing metadata never includes the Markdown; `GET /api/marketplace/:slug/content` releases it only to free listings, the creator, administrators, recorded buyers, or a request that settles a payment.

## x402 payments

`server/x402.js` implements the HTTP transport of x402 version 2 and accepts v1-shaped payloads as a compatibility path.

1. A request for a paid skill without entitlement receives `402` with a `PaymentRequired` object: a `resource` block, a v2 `accepts` entry (`scheme`, `network` in CAIP-2 form, `amount` in atomic USDC, `asset`, `payTo`, `maxTimeoutSeconds`, `eip3009` hint), and a v1-shaped entry carrying `maxAmountRequired`.
2. The challenge is sent base64-encoded in `PAYMENT-REQUIRED` and mirrored in the JSON body.
3. The client signs an EIP-3009 authorization and retries with `PAYMENT-SIGNATURE`. The server validates the selected requirement, amount, payee, asset, network, and validity window, then reserves the nonce in `Payment` before any settlement call.
4. Settlement runs through `POST /verify` and `POST /settle` on the configured facilitator. A successful settlement updates the payment row, records a `Purchase` (anonymous when no session is attached), and returns the Markdown with a base64 `PAYMENT-RESPONSE` header.
5. Without `X402_FACILITATOR_URL`, the server uses its local simulator outside production: the same validation and replay protection run, but no signature is verified and no funds move. `X402_ALLOW_LOCAL_SETTLEMENT=0` disables it, and production with no facilitator reports `disabled`.

The server never holds funds: `payTo` is the creator's payout address, or `X402_PAY_TO` when the listing has none.

The browser-readable token is available to JavaScript on the same origin. Protect the site against script injection and serve it over HTTPS outside local development. Email verification and password-reset delivery are not configured.

## Next.js export

`nextjs/` is the same application on Next.js 15's App Router, beside this one. `components/App.jsx` is a client component rendered by `app/page.jsx`; each Express route has an App Router handler under `app/api/**/route.js` wrapped by `lib/api.js` (`withUser`, `withRole`); and the custom `nextjs/server.js` runs the Prisma migration bootstrap, attaches the same WebSocket server, then hands HTTP to Next. The UI, catalog, starter library, server modules, migrations, and x402 protocol are shared copies rather than imports from this app, so change both when behavior changes. See [the Next.js README](../nextjs/README.md) for commands, routes, and deployment.

## Prisma and SQLite

`prisma/schema.prisma` defines relational tables for users, sessions, favorites, skills, ideas, and analysis jobs, plus the marketplace's listings, purchases, and payments, with foreign keys, uniqueness constraints, and indexes. Prisma migrations are committed under `prisma/migrations`; `server.js` runs `prisma migrate deploy` before opening the database. `npm run db:migrate -- --name <name>` creates development migrations, while `npm run db:deploy` applies committed migrations.

`DATABASE_URL` defaults to `file:../data/alphacn.db`, relative to the Prisma schema. SQLite is a single-file database suited to one application instance. Keep private backups and mount persistent storage at the database path in containers. The old JSON store is imported once only when the database is empty; `DATA_FILE` selects that legacy JSON file and defaults to `data/alphacn.json`. The source JSON is not deleted.

The Prisma repository keeps per-user workspace queries scoped by `userId`. Foreign-key cascade rules protect relational integrity, while public serializers continue to omit password hashes, token hashes, normalized duplicate-detection keys, and internal owner IDs.

## Authentication and administrator configuration

- Default admin email: `admin@alphacn.local`; override with `ADMIN_EMAIL`.
- Admin password: set `ADMIN_PASSWORD` (8–128 characters). It is intentionally not hardcoded.
- If the configured admin email already exists, startup promotes that user and updates its password hash.
- Without `ADMIN_PASSWORD`, normal registration and login are enabled, but no administrator is seeded.
- Administrators can view aggregate usage, account summaries, and recent analysis activity in the dashboard. It excludes passwords, session tokens, skill Markdown, and saved idea contents; it does not provide account-management controls.

Set local values in the ignored root `.env.local` file. In production, set environment variables through the hosting environment. `DATABASE_URL` defaults to `file:../data/alphacn.db` relative to `prisma/schema.prisma`. `DATA_FILE` is only used as the legacy JSON import source and defaults to `data/alphacn.json`.

## WebSocket analysis updates

The browser opens `/ws` on the same host as the REST API, then sends its session token as the first JSON message. The server validates the token against the local store and subscribes that connection to the store's `analysis.update` event. A connection receives events only when the event's user ID matches the authenticated user. Connections are removed from the event emitter when they close.

Analysis-job creation and completion emit events. The owner receives `{ "type": "analysis.update", "job": { ... } }`. Authenticated administrators receive the content-free `{ "type": "admin.analysis.update" }` notification for every job change and refresh `GET /api/admin/overview`; if the admin owns the job, they also receive its regular user event. A successful authentication receives `{ "type": "ready" }`. The protocol also accepts `ping` and replies with `pong`. The frontend reconnects with increasing delays if the socket closes; REST endpoints remain the source of truth for current workspace state.

This event mechanism is process-local. It does not broadcast between server replicas, and the socket currently carries analysis-job updates rather than every workspace mutation.

## AI skill generation

The local draft builder runs in the browser and does not send its prompt to a service. AI generation is an authenticated Express request handled by `server/generate-skill.js`; it requires `OPENAI_API_KEY` and calls OpenAI's Chat Completions API. The server persists the job's running/completed/failed state, which is also published to that user's WebSocket connection. The API applies a best-effort in-memory rate limit, not a distributed quota.

## Testing and extension seams

- `createApp({ store })` and `attachWebSocket(server, { store })` accept injected stores for isolated tests. `createApp({ store, paymentConfig })` also accepts an injected payment configuration, so tests run the local settlement simulator without environment variables.
- `createStore({ filePath, adminEmail, adminPassword })` accepts an isolated SQLite file for tests.
- `migrateDatabase(databaseUrl)` applies the checked-in Prisma migrations before the store connects.
- `npm test` exercises validation, authentication, legacy JSON import, per-user workspace isolation, session persistence, authenticated WebSocket event delivery, role gating, and the full x402 challenge → settle → entitlement flow.
- `cd nextjs && npm run build && npm test` repeats the portable checks and adds an integration test against the production Next.js server, including WebSocket delivery.
- `npm run build` verifies the frontend bundle.

When introducing another persistence backend, preserve the store's per-user ownership behavior and response shapes, then add integration tests for ownership and realtime delivery. If deploying multiple server instances, replace both the JSON persistence and the process-local event emitter with shared, durable services.
