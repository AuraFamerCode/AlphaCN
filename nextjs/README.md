# AlphaCN — Next.js export

This folder is the same AlphaCN application rebuilt on **Next.js 15 (App Router)**: the React catalog UI is a client component, the Express API became App Router route handlers, and a small custom `server.js` keeps the authenticated WebSocket endpoint and the Prisma bootstrap next to Next.

The Express/Vite app at the repository root is unchanged and still runs; both share the same Prisma schema, SQLite database layout, HTTP routes, and x402 payment protocol. This export also ships the same 137-preview catalog, the 24-skill starter library, the three account roles, and the marketplace.

## What changed from Express

| Express (root) | Next.js (this folder) |
| --- | --- |
| `src/App.jsx` + Vite middleware | `components/App.jsx` as a client component, rendered by `app/page.jsx` |
| `server/app.js` (`app.get('/api/…')`) | one `app/api/**/route.js` per route, using the Web `Request`/`Response` API |
| `requireUser` / `requireRole` middleware | `lib/api.js` → `withUser()` and `withRole()` wrappers |
| `attachWebSocket(server)` on the Express server | the same WebSocket server, attached in the custom `server.js` |
| `server.js` ran `migrateDatabase` then mounted Vite | `server.js` runs `migrateDatabase`, then hands requests to Next |

Everything else — account storage, roles, the marketplace, and x402 — is the same server code, unchanged and shared with the Express app.

## Requirements

- Node.js **22.12+**
- npm

## Run locally

```sh
npm ci
npm run dev
```

That starts the custom `server.js`, which boots Next in development mode and listens on `http://localhost:3000`. Development output goes to `.next-dev`, so it never overwrites a production build in `.next`; both can coexist. Pass `--port` or set `PORT` to change it:

```sh
npm run dev -- --port 4000
```

To let a coding agent do the whole setup — dependencies, `.env.local` with a generated admin password, migrations, tests, build, and a start with checks — paste the block in [../docs/agent-setup.md](../docs/agent-setup.md) and add: *"Do the same setup in `nextjs/`, using its own package.json and `.env.example`, and serve it on port 3000."*

Create a root `.env.local` in **this** folder for local settings; it is ignored by Git:

```dotenv
# Required to seed the built-in admin account. Use a unique password (8–128 characters).
ADMIN_PASSWORD=replace-with-a-strong-local-password
# Optional; defaults to admin@alphacn.local
ADMIN_EMAIL=admin@alphacn.local
# Optional; defaults to file:../data/alphacn.db (relative to prisma/schema.prisma)
DATABASE_URL=file:../data/alphacn.db
# Optional; enables AI skill generation
OPENAI_API_KEY=your-openai-api-key
# Optional; default x402 payee when a listing has no payout address
X402_PAY_TO=0x-your-usdc-payout-address
# Optional; x402 facilitator that verifies and settles real payments
X402_FACILITATOR_URL=https://your-facilitator.example.com
# Optional x402 network, payee asset, asset name, and local settlement toggle
X402_NETWORK=eip155:11155111
X402_ASSET=0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238
X402_ASSET_NAME=USDC
X402_ALLOW_LOCAL_SETTLEMENT=1
# Optional; absolute origin used for social preview metadata
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

The admin account is created or promoted when the server starts with `ADMIN_PASSWORD` set. Its default email is `admin@alphacn.local`; `ADMIN_EMAIL` overrides it, and changing `ADMIN_PASSWORD` updates the seeded password at the next start. There is no hardcoded admin password.

## Ethereum Sepolia payments (x402)

Paid skill listings settle through [x402](https://x402.org) in USDC. The default network is **Ethereum Sepolia**, the Ethereum testnet:

| Setting | Value |
| --- | --- |
| Network (CAIP-2) | `eip155:11155111` |
| USDC (Circle testnet) | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` |
| EIP-712 name / version | `USDC` / `2` |
| Asset transfer method | EIP-3009 `transferWithAuthorization` |

Base (`eip155:8453`), Base Sepolia (`eip155:84532`), and Ethereum mainnet (`eip155:1`) are also registered with their Circle USDC addresses; `X402_NETWORK` selects one. Network identifiers are CAIP-2, as x402 v2 requires.

Settlement has two backends, reported by `GET /api/config` as `payments.mode`:

- **facilitator** — `X402_FACILITATOR_URL` (and optionally `X402_FACILITATOR_TOKEN`) is set, so real payments are verified and settled there. This is the only mode that moves funds. **Note:** the public `x402.org` facilitator serves Base Sepolia but not Ethereum Sepolia, so real Sepolia settlement needs a facilitator that supports `eip155:11155111`.
- **local** — the development simulator, used when no facilitator is configured outside production. It enforces the payload shape, amount, payee, time window, and nonce replay, but verifies no signature and moves no funds. Set `X402_ALLOW_LOCAL_SETTLEMENT=0` to disable it; in production without a facilitator the mode is `disabled` and paid listings answer `503`.

Payments always settle to the creator's payout address, or to `X402_PAY_TO` when a listing has none, so AlphaCN never holds funds. A client does not need an account:

```sh
# 402 → sign → pay → receive SKILL.md
curl -i http://localhost:3000/api/marketplace/<slug>/content
npm run x402:demo -- <slug>
```

Adding `Authorization: Bearer <session-token>` to a paid request also records the purchase in that buyer's library, and `GET /api/purchases` lists it. Without a token the purchase stays anonymous and the content is returned once. [public/llm.txt](public/llm.txt), served at `/llm.txt`, documents the whole handshake for agents.

## Roles

| Role | Access |
| --- | --- |
| `buyer` | Default for new accounts. Workspace routes, purchases, and the buyer library. |
| `creator` | Buyer access plus publishing, updating, and archiving listings, and `GET /api/creator/overview`. A buyer enables it with `POST /api/roles/creator`. |
| `admin` | Creator access plus `/api/admin/*`, including `PATCH /api/admin/users/:id/role`. |

Route handlers are wrapped with `withRole([...])`, which answers `401` without a session and `403` for a role the route does not allow. Role changes apply immediately, because each request resolves the session from SQLite.

## Routes

The HTTP API is unchanged, so [docs/api.md](docs/api.md) documents it for both servers. The same paths exist here:

```text
app/api/health/route.js                     GET   health and Prisma/SQLite status
app/api/config/route.js                     GET   auth, roles, and payment configuration
app/api/catalog/route.js                    GET   137 bundled catalog previews
app/api/auth/{signup,signin,session,signout}  POST/GET  accounts and sessions
app/api/admin/users/route.js                GET   public account fields; admin only
app/api/admin/users/[id]/role/route.js       PATCH assign a role; admin only
app/api/admin/overview/route.js             GET   aggregate totals; admin only
app/api/favorites/route.js                  GET   the caller's favorites
app/api/favorites/[componentId]/route.js     PUT/DELETE add or remove a favorite
app/api/skills/route.js                     GET/PUT the caller's saved skills
app/api/skills/[id]/route.js                DELETE remove a saved skill
app/api/ideas/route.js                      GET/POST component ideas
app/api/ideas/[id]/route.js                 DELETE remove an idea
app/api/analysis/route.js                   GET   recent analysis jobs
app/api/generate-skill/route.js             POST  AI skill generation
app/api/marketplace/route.js                GET   public skill listings
app/api/marketplace/[slug]/route.js         GET   listing metadata and access
app/api/marketplace/[slug]/content/route.js GET   402 / pay / SKILL.md
app/api/marketplace/listings/route.js       POST  publish a saved skill
app/api/marketplace/listings/[id]/route.js  PATCH/DELETE update or archive
app/api/creator/overview/route.js           GET   creator listings and sales
app/api/purchases/route.js                  GET   the caller's library
app/api/roles/creator/route.js              POST  enable the creator role
```

APIs that personalize a response (`/api/marketplace/:slug`, its content, `/api/auth/session`) are `dynamic = 'force-dynamic'`. Everything else reads the request only from the path and body.

### WebSocket

`GET /ws` is a WebSocket upgrade, which Next does not handle, so `server.js` attaches it to the same HTTP server. The client authenticates with `{"type":"auth","accessToken":"<session-token>"}`, then receives `analysis.update` for its own jobs and, as an administrator, the content-free `admin.analysis.update`.

Route handlers and the custom server run as separate Next bundles in one process, so `server/store.js` keeps a single store and event emitter on `globalThis`. Without that, a job created by a route handler would never reach its WebSocket subscriber.

## Build and test

```sh
npm run build
npm test
```

`npm test` builds nothing itself, so run `npm run build` first: the integration tests start the production `server.js`, which needs `.next`. Tests use Node's built-in runner and isolated temporary SQLite databases, so they need no external services or API keys.

```sh
npm run preview     # build, then serve the production build
npm run start       # serve an existing build
```

Development mode compiles routes on demand, so the very first request may wait for that compile; production is the reliable path for Run and for the integration tests.

Database commands work as in the Express app: `npm run db:migrate -- --name <migration>` creates one, `npm run db:deploy` applies committed migrations, and `npm run db:studio` inspects the local database.

## Deploy

Deploy this folder as a Node server/container that runs the included `Dockerfile`: it generates the Prisma client, runs `next build`, prunes dev dependencies, and starts `node server.js` on `0.0.0.0:$PORT` (default `8080`). Set `ADMIN_PASSWORD`, and optionally `ADMIN_EMAIL`, `DATABASE_URL`, `OPENAI_API_KEY`, and the `X402_*` variables, as server environment variables. Do not commit them.

The application requires a server runtime; it is not a static export. SQLite data lives in `data/alphacn.db`, so mount persistent storage at `/app/data`. For more than one instance, replace SQLite with a shared server database and move the process-local WebSocket event emitter to a shared service.

## Project structure

```text
.
├── server.js                            Custom server: Prisma bootstrap, Next handler, WebSocket
├── next.config.mjs                      Next configuration
├── app/
│   ├── layout.jsx                       Document shell, metadata, theme bootstrap
│   ├── page.jsx                         Renders the client application
│   ├── globals.css                      Catalogue, marketplace, and dashboard styles
│   └── api/…/route.js                   One route handler per documented endpoint
├── components/
│   ├── App.jsx                          Client application, account flows, workspace UI
│   ├── AdminDashboard.jsx               Role-gated accounts, sales, and analysis overview
│   ├── Marketplace.jsx                   Skill listings, x402 challenge details, creator studio
│   ├── backend.js                        Auth, REST, and WebSocket client
│   ├── catalog-data.json                 Bundled illustrative catalog
│   ├── starter-skills.json              24 ready-made Skill Studio starters
│   ├── catalog.js                        Catalog exports
│   ├── component-download.mjs            Standalone preview export
│   ├── local-data.mjs                    Backup validation and merge behavior
│   ├── local-skill.mjs                   Browser-side starter skill drafts
│   └── Preview.jsx                       Icons and preview miniatures
├── lib/
│   ├── api.js                            Store access, sessions, role wrappers, JSON responses
│   └── payments.js                       x402 challenge, settlement, and content headers
├── server/
│   ├── auth.js                           Password hashing and session-token helpers
│   ├── authorization.js                  Role values and Express-style role middleware
│   ├── config.js                         Local environment and database settings
│   ├── database.js                       Prisma migration runner
│   ├── generate-skill.js                 Server-side OpenAI skill generator
│   ├── realtime.js                       Authenticated WebSocket analysis updates
│   ├── serializers.js                    Public-user and API response mapping
│   ├── store.js                          Prisma account, workspace, and marketplace repository
│   ├── validation.js                     Request validation and record limits
│   └── x402.js                           x402 challenges, verification, and settlement
├── prisma/                               Schema and committed migrations
├── public/llm.txt                        Agent guidance, served at /llm.txt
├── scripts/x402-demo.mjs                  Local-mode x402 demo client
├── tests/project.test.js                 Unit and integration tests
└── Dockerfile                            Production container build
```

## Troubleshooting

- **`npm test` cannot find `.next`:** run `npm run build` first; the integration tests start the production server.
- **The account button says the server is unavailable:** restart `npm run dev` and look for an invalid `ADMIN_EMAIL`, a weak `ADMIN_PASSWORD`, or an unreadable data file.
- **A paid listing answers 503:** set `X402_FACILITATOR_URL` that supports `eip155:11155111`, or allow local settlement while developing.
- **A paid listing cannot be published:** add a creator payout address to the listing, or set `X402_PAY_TO`.
- **A payment returns `nonce_used`:** that authorization already settled; sign a new one.
- **A WebSocket never says `ready`:** send the auth message within five seconds of connecting, and use a live session token.
