# AlphaCN

AlphaCN is a component-pattern catalog and workspace for reusable coding-agent skills. The React and Vite frontend is served by Express. Email/password accounts and per-user workspace data are stored in SQLite through Prisma ORM.

The catalog is a seeded collection of illustrative previews, not a public component registry. Component source code, installation links, creator names, and engagement numbers are examples.

## Features

- Browse, search, filter, and sort a shared sample catalog of 137 previews across 12 categories.
- Download standalone HTML snapshots of catalog previews for local viewing or adaptation.
- Sign up and sign in with an email address and password.
- Save favorites, reusable skills, and component ideas to a per-user workspace.
- Create a local `SKILL.md` draft without sending a network request; edit, save, or download it.
- Optionally generate a skill with the server-side OpenAI integration.
- Receive live updates for skill-generation analysis jobs over an authenticated WebSocket.
- Review application totals, account record counts, and recent analysis activity in the role-gated admin dashboard.
- Publish a saved skill to an x402 marketplace with a USDC price, then buy it per request from an AI agent or a signed-in buyer account.
- Run the whole paid-skill flow offline on a simulated chain — no testnet, faucet, or wallet — with `npm run demo`.
- Give accounts one of three roles — `buyer`, `creator`, or `admin` — that decide who can buy, publish, and administer.
- Export and import JSON backups. Imports merge records rather than replacing the workspace.
- Use the app without an account; browser-only features remain available.
- Switch between light and dark themes. Theme and the current Skill Studio prompt remain local to the browser.

## Requirements

- Node.js **22.12+**.
- npm.

## Run locally

```sh
npm ci
npm run dev
```

The Express development server starts Vite middleware and listens on `http://localhost:5178` by default. To change the port, pass `--port` or set `PORT`:

```sh
npm run dev -- --port 3000
```

### Demo a paid skill without a testnet

```sh
npm run demo        # seeded server, printed URL, pay in the browser
npm run demo:check  # same scenario with PASS/FAIL and an exit code
```

Both run against a simulated Ethereum chain on this machine: real secp256k1
signatures, real balances in `data/local-chain.json`, no faucet, no wallet, no
funds. The Marketplace grows a **Demo chain** panel with a funded wallet, a Pay
button, a transfer log, and a reset. See [docs/local-demo.md](docs/local-demo.md)
for the endpoints, the curl walkthrough, and what the simulation does and does not
model.

### Let an agent do the setup

[docs/agent-setup.md](docs/agent-setup.md) holds one block to paste into a coding agent — [CC], Codex, Cursor, or anything that can run shell commands. The agent installs dependencies, writes `.env.local` with a generated admin password, applies migrations, runs the tests and the build, starts the server, and checks `/api/health` and `/api/catalog` before reporting the URL back. The same document lists the commands, a failure table, and the equivalent setup for `nextjs/`.

Create a root `.env.local` file for server settings. It is ignored by Git:

```dotenv
# Required to seed the built-in admin account. Use a unique password (8–128 characters).
ADMIN_PASSWORD=replace-with-a-strong-local-password
# Optional; defaults to admin@alphacn.local
ADMIN_EMAIL=admin@alphacn.local
# Optional; defaults to file:../data/alphacn.db (relative to prisma/schema.prisma)
DATABASE_URL=file:../data/alphacn.db
# Optional legacy JSON file to import once into an empty database
DATA_FILE=data/alphacn.json
# Optional; enables AI skill generation
OPENAI_API_KEY=your-openai-api-key
# Optional; default x402 payee when a listing has no payout address
X402_PAY_TO=0x-your-usdc-payout-address
# Optional; x402 facilitator that verifies and settles real payments
X402_FACILITATOR_URL=https://your-facilitator.example.com
```

The admin account is created or promoted when the server starts with `ADMIN_PASSWORD` set. Its default email is `admin@alphacn.local`; `ADMIN_EMAIL` can override it. The password is deliberately supplied through the environment rather than embedded in source. If `ADMIN_PASSWORD` is unset, regular sign-up and sign-in still work, but no admin account is seeded. Changing `ADMIN_PASSWORD` updates the seeded admin password at the next server start.

The server reads `.env.local` in development and reads environment variables directly in production. `DATABASE_URL` defaults to `file:../data/alphacn.db`, relative to `prisma/schema.prisma`. The server applies pending Prisma migrations automatically at startup. If the database is empty and `DATA_FILE` exists, its legacy JSON data is imported once; the default legacy path is `data/alphacn.json`. The JSON file is left untouched as a backup.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ADMIN_PASSWORD` | Recommended | Seeds the default administrator account; 8–128 characters |
| `ADMIN_EMAIL` | Optional | Administrator email; defaults to `admin@alphacn.local` |
| `DATABASE_URL` | Optional | Prisma SQLite URL; defaults to `file:../data/alphacn.db` |
| `DATA_FILE` | Optional | Legacy JSON import source; defaults to `data/alphacn.json` |
| `OPENAI_API_KEY` | Optional | Enables AI skill generation; create one at [OpenAI API keys](https://platform.openai.com/api-keys) |
| `X402_PAY_TO` | Optional | Default x402 payee, in USDC, when a listing has no payout address |
| `X402_FACILITATOR_URL` | Optional | x402 facilitator that verifies and settles payments |
| `X402_FACILITATOR_TOKEN` | Optional | Bearer token for a protected facilitator |
| `X402_NETWORK` | Optional | CAIP-2 network; defaults to `eip155:11155111` (Ethereum Sepolia) |
| `X402_ASSET` | Optional | USDC contract; defaults to the published address for the network |
| `X402_ASSET_NAME` | Optional | EIP-712 token name when it is not `USDC` on the selected network |
| `X402_ALLOW_LOCAL_SETTLEMENT` | Optional | `1` or `0`; local simulator defaults on outside production |

Email addresses are login identifiers only. Email verification, password-reset email, and account recovery are not configured. Users who forget a password cannot reset it through the app. There is no hardcoded admin password.

## Database and deployment limits

Prisma ORM stores accounts, sessions, favorites, skills, ideas, and analysis jobs in SQLite. The default database is `data/alphacn.db`; the `data/` directory is ignored by Git. SQLite is a single-file database and is intended for a single application instance. Back up the database privately and do not run multiple replicas against a local file.

The container filesystem may be lost on restart or redeployment. Mount persistent storage at `/app/data` before relying on the database for important data. For multi-instance deployments, use a shared server database and update the Prisma datasource and deployment configuration accordingly.

## Using the workspace

### Accounts and saved data

Sign up or sign in from the header. Favorites, saved skills, ideas, and analysis-job history are scoped to the signed-in user and stored on the application server. Signing out returns to browser-only storage. The Skill Studio prompt and theme preference remain local to the browser.

Existing browser-only data is not silently moved into an account. Before signing in on a browser with work to keep, export a backup. After signing in, import that backup to merge its favorites, skills, and ideas into the account. Backups are regular, unencrypted JSON files; store them privately.

### Catalog and ideas

Catalog data comes from the bundled sample catalog: 137 previews across 12 categories, and its content and statistics are illustrative. Choose **Download preview** on a card to save a self-contained HTML snapshot of the rendered preview. These are not original component implementations; source code and install links are not available. Use **Add a component** to save a private idea with its name and repository URL. Ideas are not published or submitted to a third party.

### Skill Studio

The starter library holds 24 ready-made skills in 16 categories, from accessibility review to a Solana program check. It is bundled with the frontend, so choosing one loads its prompt and `SKILL.md` into the editor without a request; adjust it before saving.

Choose **Create local draft** to turn a task description (20–3,000 characters) into a structured starter without sending the prompt anywhere. Edit the Markdown, then save it locally or to the signed-in account, or download it as `SKILL.md`.

**Generate with AI** requires a signed-in account and `OPENAI_API_KEY` on the server. The prompt is sent to the server, then to OpenAI's Chat Completions API using `gpt-4o-mini`. Do not include credentials, private source code, or sensitive information. If AI generation is unavailable, AlphaCN offers a local starter draft instead. The server applies a best-effort in-memory limit of five requests per minute per client IP; this is not a globally shared rate limiter.

### Marketplace, x402, and roles

Every account has one role:

| Role | Can do |
| --- | --- |
| `buyer` | Default. Buy skills, keep a library, and use the workspace. |
| `creator` | Everything a buyer can, plus publishing priced listings and reading sales totals. |
| `admin` | Everything a creator can, plus the admin dashboard and role assignment. |

A signed-in buyer enables the creator role with **Become a creator** in the Marketplace section, or an administrator assigns it with `PATCH /api/admin/users/:id/role`.

Creators publish a saved skill with a name, summary, category, USDC price, creator display name, and optional payout address. Publishing copies the saved Markdown into the listing; the listing stays public metadata only until someone pays. Prices use up to six decimals (0.000001–1,000 USDC); a price of 0 publishes the skill for free. Each creator may keep 20 published listings.

Paid listings are served through [x402](https://x402.org), the HTTP 402 payment protocol built for agents. The default network is **Ethereum Sepolia** (`eip155:11155111`) with Circle's testnet USDC (`0x1c7D…C7238`); Base, Base Sepolia, and Ethereum mainnet are also registered, and `X402_NETWORK` selects one. `GET /api/marketplace/:slug/content` answers `402` with a base64 `PAYMENT-REQUIRED` challenge; a client pays in USDC and repeats the request with a `PAYMENT-SIGNATURE` header, then receives the `SKILL.md` as `text/markdown`. Payments settle to the creator's payout address, or to `X402_PAY_TO` when the listing has none; AlphaCN never holds funds. Adding a buyer's session token to the paid request records the purchase in that account's library.

Two settlement backends exist, and `GET /api/config` reports which one is active:

- **facilitator** — `X402_FACILITATOR_URL` is set, so payments are verified and settled by that service. This is the only mode that moves real funds.
- **local** — the development simulator used when no facilitator is configured outside production. It validates the payload shape, amount, payee, time window, and nonce replay, but does not verify signatures and moves no funds. `X402_ALLOW_LOCAL_SETTLEMENT=0` turns it off; production without a facilitator reports `disabled` and answers `503` for paid listings.

The x402.org public facilitator supports Base Sepolia but **not** Ethereum Sepolia, so real Sepolia settlement needs a facilitator that serves `eip155:11155111` (or a self-hosted one) in `X402_FACILITATOR_URL`. Without it the server stays in local mode, which is enough to develop and demo the flow.

`npm run x402:demo -- <slug>` runs the whole 402 → pay → content handshake against a local-mode server. Add `--token <session-token>` to record the purchase on an account.

### Backup and restore

Export creates an AlphaCN JSON backup containing favorites, skills, ideas, the current prompt, and theme. Import validates version 1 backups and merges them with the current data, keeping current records when IDs or idea names/URLs match. A backup is limited to 1 MB. The local prompt and theme remain local even when the rest of the imported data is stored on the server.

## Backend API

The Express server exposes:

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Health and Prisma/SQLite status |
| `GET /api/config` | Account mode and whether an admin is configured |
| `GET /api/catalog` | Bundled sample catalog: 137 previews across 12 categories |
| `POST /api/auth/signup` | Create an email/password account and session |
| `POST /api/auth/signin` | Sign in and create a session |
| `GET /api/auth/session` | Validate the current bearer token |
| `POST /api/auth/signout` | Revoke the current session |
| `GET /api/admin/users` | List public user fields; administrator only |
| `GET /api/admin/overview` | Aggregate totals, account record counts, marketplace volume, and recent job activity; administrator only |
| `PATCH /api/admin/users/:id/role` | Assign the buyer, creator, or admin role; administrator only |
| `GET /api/marketplace` | Public skill listings and the x402 payment configuration |
| `GET /api/marketplace/:slug` | Listing metadata and the caller's access level |
| `GET /api/marketplace/:slug/content` | `SKILL.md` content; paid listings require x402 payment or a purchase |
| `/api/marketplace/listings` | Creator-only publish, update, and archive |
| `GET /api/creator/overview` | Creator-only listings, sales totals, and recent sales |
| `GET /api/purchases` | Authenticated buyer library |
| `POST /api/roles/creator` | Enable the creator role for the signed-in account |
| `/api/favorites` | Authenticated list, add, and remove favorites |
| `/api/skills` | Authenticated list, save/update, and delete saved skills |
| `/api/ideas` | Authenticated list, create, and delete component ideas |
| `GET /api/analysis` | Authenticated recent analysis-job history |
| `POST /api/generate-skill` | Authenticated AI skill generation and job status updates |
| `ws(s)://<app-origin>/ws` | Authenticated analysis-job updates from the local store |

Authenticated REST routes require `Authorization: Bearer <session token>`. The WebSocket client authenticates with its first message, `{"type":"auth","accessToken":"<session token>"}`. Regular users receive only their own `analysis.update` events; admins also receive the content-free `admin.analysis.update` notification to refresh the overview. The dashboard shows aggregate counts and account record counts, not passwords, session tokens, saved skill Markdown, or saved idea contents. Passwords are hashed with scrypt; session tokens are random opaque values and only their hashes are persisted.

## Next.js export

The same application is also exported to Next.js 15 in [`nextjs/`](nextjs/README.md): the UI is a client component, the API is App Router route handlers, and a small custom `server.js` keeps the WebSocket and Prisma startup. It shares this database schema, the same routes, roles, and x402 payments.

```sh
cd nextjs
npm ci
npm run dev
```

It reads its own `.env.local`, defaults to port `3000`, and can run beside this app on another port.

## Detailed documentation

- [Agent-assisted setup](docs/agent-setup.md): one block to paste, the same commands by hand, and a failure table
- [Demo without a testnet](docs/local-demo.md): the simulated chain, the demo kit, and its endpoints
- [Architecture and data flow](docs/architecture.md)
- [HTTP and WebSocket API reference](docs/api.md)
- [Agent skill usage instructions](public/llm.txt), served at `/llm.txt`

## Build and test

```sh
npm test
npm run build
```

Tests use Node's built-in test runner and isolated temporary SQLite databases. They do not require external services or API credentials. Run `npm run db:migrate -- --name <migration>` to create a schema migration, `npm run db:deploy` to apply committed migrations, and `npm run db:studio` to inspect the local database. `npm run x402:demo -- <slug>` exercises the marketplace payment flow against a running local server.

`npm run preview` builds the frontend and serves it through the production Express server. To run the production server separately after building, use `npm start`.

## Deploy

Deploy AlphaCN as a Node server/container that runs the included `Dockerfile`. The container generates the Prisma client, builds the Vite assets, applies pending migrations on startup, and starts Express on `0.0.0.0:$PORT` (default port `8080`). Configure `ADMIN_PASSWORD`, and optionally `ADMIN_EMAIL`, `DATABASE_URL`, and `OPENAI_API_KEY` as server environment variables. Do not expose or commit these values.

The application requires a server runtime; it is not a static-only deployment. SQLite data is stored in `data/alphacn.db`; provide persistent storage at `/app/data` in the container.

## Project structure

```text
.
├── .env.example                        Environment template; copy to .env.local
├── server.js                          Process entry point and development/production hosting
├── server/
│   ├── app.js                          Express API routes and middleware
│   ├── auth.js                         Password hashing and session-token helpers
│   ├── authorization.js                Role-based route authorization
│   ├── config.js                       Local environment and database settings
│   ├── database.js                     Prisma migration runner
│   ├── generate-skill.js               Server-side OpenAI skill generator
│   ├── realtime.js                     Authenticated WebSocket analysis updates
│   ├── serializers.js                  Public-user and API response mapping
│   ├── store.js                        Prisma account and workspace repository
│   ├── validation.js                   Request validation and record limits
│   ├── x402.js                         x402 challenges, verification, and settlement
│   ├── x402-client.js                  A paying client: challenge, sign, settle
│   └── local-chain.js                  Simulated Ethereum + USDC ledger for demos
├── prisma/
│   ├── schema.prisma                   SQLite data models and relations
│   └── migrations/                     Versioned database migrations
├── docs/
│   ├── agent-setup.md                  Paste-and-go setup for a coding agent
│   ├── api.md                          HTTP and WebSocket reference
│   ├── local-demo.md                   The simulated chain and the demo kit
│   └── architecture.md                 Data flow and deployment shape
├── public/
│   ├── llm.txt                          Agent guidance, served at /llm.txt
│   ├── alphacn-mark.png                 Logo mark for the top bar (light)
│   ├── alphacn-mark-dark.png            Logo mark for dark mode
│   ├── alphacn-lockup.png               Mark and wordmark, for the catalogue imprint
│   ├── alphacn-lockup-inverse.png       Lockup for dark mode
│   ├── favicon-32.png / icon-192.png    Browser favicons
│   ├── apple-touch-icon.png             180px home-screen icon
│   └── og-image.png                     Social preview card
├── src/
│   ├── App.jsx                         React application, account flows, and workspace UI
│   ├── AdminDashboard.jsx              Role-gated account and analysis overview
│   ├── Marketplace.jsx                 Skill marketplace, x402 purchase details, creator studio
│   ├── backend.js                      Local email/password auth, API, and WebSocket client
│   ├── catalog-data.json               Bundled illustrative catalog and filters
│   ├── starter-skills.json             24 ready-made Skill Studio starters
│   ├── catalog.js                      Catalog exports
│   ├── local-data.mjs                  Backup validation and merge behavior
│   ├── Preview.jsx                     Icons and component-preview miniatures
│   ├── main.jsx                        React entry point and theme initialization
│   └── styles.css                      Base UI and preview styles
├── scripts/demo.mjs                    One-command demo: seed, pay, verify
├── scripts/x402-demo.mjs               x402 client for the demo chain
├── tests/project.test.js               Node.js tests
├── Dockerfile                          Production container build
├── package.json                        Scripts and pinned dependencies
└── vite.config.mjs                     Vite configuration
```

## Troubleshooting

- **The account button says the local account server is unavailable:** restart `npm run dev` and check the server output for an invalid `ADMIN_EMAIL`, a weak `ADMIN_PASSWORD`, or an unreadable data file.
- **The admin account is missing:** set `ADMIN_PASSWORD` in `.env.local`, then restart the server. The default email is `admin@alphacn.local` unless `ADMIN_EMAIL` overrides it.
- **Sign-up reports that an account already exists:** sign in with that email. Account emails are stored lowercase.
- **A password was forgotten:** password-reset email is not configured. For the admin, update `ADMIN_PASSWORD` and restart; ordinary users currently have no self-service reset flow.
- **AI generation is unavailable:** confirm that `OPENAI_API_KEY` is set on the server and that the account is signed in. Local skill drafts remain available without it.
- **Browser-only work is missing after sign-in:** sign out, export a backup from the browser-only workspace, sign in again, and import the backup.
- **A save fails in browser-only mode:** check browser storage permissions and available space; export a backup before clearing site data.
- **A paid skill returns 503:** the server has no x402 settlement backend. Set `X402_FACILITATOR_URL` for real payments, or allow local settlement during development.
- **A paid listing cannot be published:** add a creator payout address to the listing, or set `X402_PAY_TO` on the server.
- **A payment is rejected with `nonce_used`:** that authorization was already settled. Sign a new one instead of retrying it.
