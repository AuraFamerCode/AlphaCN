# AlphaCN HTTP and WebSocket API

Both servers expose the same API from the origin that serves the React application: the Express app runs on `http://localhost:5178` and the Next.js export on `http://localhost:3000`. Examples below use `http://localhost:5178`; replace it with the origin you are calling. API responses are not cached.

Except for the public routes listed below, requests require:

```http
Authorization: Bearer <session-token>
```

JSON request bodies must use `Content-Type: application/json`. Errors use `{ "error": "..." }`. Account and workspace records are stored in SQLite through Prisma; see [Architecture](architecture.md) for migration and deployment details.

## Public and authentication routes

### `GET /api/health`

Returns server health and the storage type:

```json
{ "ok": true, "storage": "sqlite-prisma" }
```

### `GET /api/config`

Returns the authentication mode, whether an administrator account is configured, the supported roles, and the payment configuration. It does not expose the password or other credentials:

```json
{
  "configured": true,
  "auth": "email-password",
  "storage": "sqlite-prisma",
  "adminConfigured": true,
  "roles": ["admin", "creator", "buyer"],
  "payments": {
    "enabled": true,
    "mode": "local",
    "network": "eip155:11155111",
    "asset": "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    "assetName": "USDC",
    "payToConfigured": false
  }
}
```

`payments.mode` is `facilitator`, `local`, or `disabled`. Only `facilitator` verifies signatures and moves funds. The default network is Ethereum Sepolia (`eip155:11155111`); Base (`eip155:8453`), Base Sepolia (`eip155:84532`), and Ethereum mainnet (`eip155:1`) are also registered. `payments.assetName` is the EIP-712 domain name for the selected USDC contract, taken from `X402_ASSET_NAME` when a network needs a different name.

### `GET /api/catalog`

Returns the bundled sample catalog as `{ "components": [...] }`: 137 illustrative previews across 12 categories. It returns preview metadata only, never component source code or install instructions. The Skill Studio starter library is bundled with the frontend and has no API route.

### `POST /api/auth/signup`

Create an account and an initial session:

```json
{
  "email": "person@example.com",
  "password": "at-least-eight-characters"
}
```

Success (`200`):

```json
{
  "session": {
    "access_token": "<opaque-token>",
    "user": {
      "id": "<uuid>",
      "email": "person@example.com",
      "role": "buyer",
      "createdAt": "<ISO-8601 timestamp>"
    }
  }
}
```

Emails are trimmed and lowercased. Passwords must be 8–128 characters. Invalid input returns `400`; an existing email returns `409`. Sign-up and sign-in are rate-limited to 10 attempts per IP per 15-minute window in each server process (`429` when exceeded).

### `POST /api/auth/signin`

Accepts the same `email` and `password` fields as sign-up. Success returns the same session shape. Invalid input returns `400`; incorrect credentials return `401` with a generic message.

### `GET /api/auth/session`

Requires a valid Bearer token. Returns `{ "user": { "id", "email", "role", "createdAt" } }`. Sessions expire after 30 days.

### `POST /api/auth/signout`

Requires a valid Bearer token, revokes that session, and returns `204 No Content`.

### `GET /api/admin/users`

Requires an authenticated user with `role: "admin"`. Returns `{ "users": [...] }` containing only public fields (`id`, `email`, `role`, and `createdAt`). Non-admin users receive `403`.

### `GET /api/admin/overview`

Requires an authenticated administrator. Non-admin users receive `403`; requests without a valid session receive `401`. The overview contains aggregate counts, per-account record counts, the bundled catalog size, and up to 10 recent analysis jobs. It does not include passwords, session tokens, saved skill Markdown, or saved idea contents.

```json
{
  "generatedAt": "<ISO-8601 timestamp>",
  "catalogComponents": 137,
  "totals": {
    "users": 3,
    "activeSessions": 2,
    "favorites": 4,
    "skills": 2,
    "ideas": 1,
    "analysisJobs": 5,
    "runningJobs": 1,
    "listings": 2,
    "purchases": 3,
    "grossVolumeMicros": 1500000
  },
  "users": [
    {
      "id": "<uuid>",
      "email": "person@example.com",
      "role": "buyer",
      "createdAt": "<ISO-8601 timestamp>",
      "favoriteCount": 2,
      "skillCount": 1,
      "ideaCount": 0,
      "analysisJobCount": 3
    }
  ],
  "recentAnalysisJobs": [
    {
      "id": "<uuid>",
      "kind": "skill_generation",
      "status": "completed",
      "message": "Skill draft generated.",
      "createdAt": "<ISO-8601 timestamp>",
      "updatedAt": "<ISO-8601 timestamp>",
      "email": "person@example.com"
    }
  ]
}
```

## Roles

Every account carries exactly one role, returned as `role` by the authentication routes.

| Role | Access |
| --- | --- |
| `buyer` | Default for new accounts. Workspace routes, purchases, and the buyer library. |
| `creator` | Buyer access plus publishing and managing listings and reading `GET /api/creator/overview`. |
| `admin` | Creator access plus `/api/admin/*`, including role assignment. |

`POST /api/roles/creator` promotes the signed-in buyer to `creator` and is idempotent; a creator or administrator gets their current account back. `PATCH /api/admin/users/:id/role` assigns any role to another account; changing your own role returns `409`, an unknown role returns `400`, and an unknown account returns `404`. A route the caller's role may not use answers `403`; a missing or expired session answers `401`.

## User workspace routes

All workspace records are scoped to the authenticated user. A valid session is required.

### Favorites

- `GET /api/favorites` → `{ "favorites": ["component-id", ...] }`
- `PUT /api/favorites/:componentId` → add a favorite; returns `204` (adding an existing favorite is harmless)
- `DELETE /api/favorites/:componentId` → remove a favorite; returns `204`

Component IDs must start with a lowercase letter or digit and contain up to 80 lowercase letters, digits, or hyphens.

### Saved skills

- `GET /api/skills` → `{ "skills": [...] }`, newest saved first
- `PUT /api/skills` → create or replace a skill with the same ID
- `DELETE /api/skills/:id` → remove the current user's skill; returns `204`

PUT body:

```json
{
  "id": "accessibility-review",
  "name": "Accessibility review",
  "markdown": "# Review checklist"
}
```

A successful PUT returns `200` with `{ "skill": { "id", "name", "markdown", "savedAt" } }`. The ID is limited to 120 letters, digits, underscores, or hyphens, and the name to 120 characters. Markdown is limited to 120,000 characters. Each account may keep 20 skills; exceeding the limit returns `409`.

### Component ideas

- `GET /api/ideas` → `{ "ideas": [...] }`, newest first
- `POST /api/ideas` → create an idea; returns `201` with `{ "idea": { "id", "name", "url", "createdAt" } }`
- `DELETE /api/ideas/:id` → remove the current user's idea; returns `204`

POST body:

```json
{
  "name": "Responsive command menu",
  "url": "https://github.com/example/command-menu"
}
```

Names must be 2–80 characters; URLs must be HTTP or HTTPS and at most 2,048 characters. Duplicate name/URL pairs and the 51st idea return `409`.

### Analysis jobs

`GET /api/analysis` returns up to 20 of the current user's recent jobs:

```json
{
  "jobs": [
    {
      "id": "<uuid>",
      "kind": "skill_generation",
      "status": "running",
      "message": "Skill generation started.",
      "createdAt": "<ISO-8601 timestamp>",
      "updatedAt": "<ISO-8601 timestamp>"
    }
  ]
}
```

Jobs are created by skill-generation requests. Their running and final states are also emitted over WebSocket.

## Marketplace and x402 payments

Listing metadata is public. The `SKILL.md` body is released only to a free listing, the listing's creator, an administrator, a buyer with a recorded purchase, or a client that pays.

### `GET /api/marketplace`

Returns published listings and the payment configuration:

```json
{
  "listings": [
    {
      "id": "<uuid>",
      "slug": "accessibility-review",
      "name": "Accessibility review",
      "summary": "A reusable accessibility review workflow for agents.",
      "category": "Testing",
      "priceMicros": 500000,
      "priceUsdc": "0.5",
      "creatorName": "Aura",
      "payoutAddress": "0x…",
      "status": "published",
      "createdAt": "<ISO-8601 timestamp>",
      "updatedAt": "<ISO-8601 timestamp>",
      "salesCount": 3
    }
  ],
  "payments": {
    "enabled": true,
    "mode": "local",
    "network": "eip155:11155111",
    "asset": "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    "assetName": "USDC",
    "payToConfigured": false
  }
}
```

`?q=<text>` filters by name, summary, creator, or category. `salesCount` counts recorded purchases, and skill Markdown is never included.

### `GET /api/marketplace/:slug`

Returns `{ listing, access, payments }`, where `access` is `{ free, purchased, creator, admin }` for the caller; all are `false` without a session. Archived listings return `404` to everyone except their creator and administrators.

### `GET /api/marketplace/:slug/content`

Returns `text/markdown` for a free listing, the listing's creator, an administrator, or a buyer with a purchase. Otherwise it answers with the x402 flow:

- **No payment header** — `402` with a `PaymentRequired` object in the base64 `PAYMENT-REQUIRED` response header and in the JSON body.
- **`PAYMENT-SIGNATURE` header** (legacy `X-PAYMENT` is also accepted) — the payload is validated, its `(network, nonce)` pair reserved, and the payment verified and settled. Success returns `200 text/markdown` with `PAYMENT-RESPONSE`, `X-AlphaCN-Settlement`, and `X-AlphaCN-Transaction` headers. A rejection returns `402` with the challenge and `PAYMENT-RESPONSE.success: false`.
- **No settlement backend** — `503`, because the server cannot verify payments.

The challenge carries an x402 v2 requirement plus a v1-shaped copy for older clients:

```json
{
  "x402Version": 2,
  "error": "Payment is required to access this skill.",
  "resource": {
    "url": "https://<host>/api/marketplace/<slug>/content",
    "description": "Accessibility review — a coding-agent skill by Aura.",
    "mimeType": "text/markdown",
    "serviceName": "AlphaCN Skills",
    "tags": ["skills", "agents"]
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:11155111",
      "amount": "500000",
      "asset": "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      "payTo": "0x…",
      "maxTimeoutSeconds": 60,
      "extra": { "name": "USDC", "version": "2", "assetTransferMethod": "eip3009" }
    },
    {
      "scheme": "exact",
      "network": "sepolia",
      "maxAmountRequired": "500000",
      "asset": "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      "payTo": "0x…",
      "maxTimeoutSeconds": 60
    }
  ]
}
```

Validation rules: network, asset, and payee must match the requirement; the authorized `value` must cover the price; `validAfter`/`validBefore` must bracket the current time; the signature must be 65 bytes and the nonce 32 bytes; each `(network, nonce)` settles at most once, so a reused authorization is rejected with `invalid_exact_evm_payload_authorization_nonce_used`. Sending a bearer token with a successful payment records the purchase for that account; without one the purchase is anonymous and the content is returned once. Payment attempts are limited to 30 per IP per minute (`429`).

### Listing management — creator or admin

- `POST /api/marketplace/listings` — publish a saved skill; returns `201` with `{ listing }`.
- `PATCH /api/marketplace/listings/:id` — update name, summary, category, creator name, price, payout address, or status.
- `DELETE /api/marketplace/listings/:id` — archive the listing; returns `204`.

```json
{
  "skillId": "accessibility-review",
  "name": "Accessibility review",
  "summary": "A reusable accessibility review workflow for agents.",
  "category": "Testing",
  "creatorName": "Aura",
  "priceUsdc": "0.5",
  "payoutAddress": "0x…"
}
```

Names are 3–80 characters, summaries 10–400, categories one of `General`, `Frontend`, `Backend`, `Testing`, `Security`, `Data`, `DevOps`, `Writing`, and creator names 2–60. Prices take up to six decimals and cap at 1,000 USDC; a price of 0 publishes a free listing. A paid listing needs a payout address or a server-level `X402_PAY_TO`, otherwise the request returns `400`. The slug is generated from the name. Only the creator or an administrator may change or archive a listing; anyone else receives `403`.

### `GET /api/creator/overview`

Creator or admin. Returns the caller's listings with `salesCount`, totals (`listings`, `published`, `sales`, `buyers`, `grossMicros`, `grossUsdc`), and the 10 most recent sales. It never exposes another account's saved skills.

### `GET /api/purchases`

Authenticated. Returns the caller's library, newest first:

```json
{
  "purchases": [
    {
      "id": "<uuid>",
      "listing": { "slug": "accessibility-review", "name": "Accessibility review", "priceUsdc": "0.5", "…": "listing metadata" },
      "amountMicros": 500000,
      "amountUsdc": "0.5",
      "network": "eip155:11155111",
      "transaction": "0x…",
      "createdAt": "<ISO-8601 timestamp>"
    }
  ]
}
```

## Demo chain (simulated payments)

These routes exist only when the server starts with `X402_CHAIN=local`. They back
the offline demo described in `docs/local-demo.md`: a ledger in
`data/local-chain.json` with real secp256k1 signatures, no network, and no funds.
Outside that mode every route below answers `404` with an error that names the
variable.

| Route | Body | Returns |
| --- | --- | --- |
| `GET /api/demo/chain` | — | network, chain id, asset, accounts with balances, recent transfers, transfer total |
| `POST /api/demo/chain/wallets` | `{ label?, fundMicros? }` | `201` with `{ wallet: { address, balanceMicros, balanceUsdc }, chain }` |
| `POST /api/demo/chain/fund` | `{ address, micros? }` | minted balance for any address; `400` on a bad address or an amount over the cap |
| `POST /api/demo/chain/sign` | `{ address, authorization }` | `{ signature }` for a wallet the chain holds, so a client can build its own payload |
| `POST /api/demo/chain/reset` | — | the emptied chain |
| `POST /api/demo/pay` | `{ slug, address }` | challenge → sign → settle in one call; `{ paid, markdown, settlement, chain }` |

`POST /api/demo/pay` forwards the caller's bearer token, so the purchase is
recorded for that account when one is sent. The default faucet amount is 100.00
USDC and the cap is 10,000.00 USDC per call. Every settlement appends a transfer
with its hash, both addresses, the amount, and the listing memo.

A settlement in this mode reports `PAYMENT-RESPONSE` with
`X-AlphaCN-Settlement: simulated` and a `network` of `eip155:31337`. It is not a
payment on any chain: never present it as one.

## Skill generation

### `POST /api/generate-skill`

Requires authentication and `OPENAI_API_KEY`. Body:

```json
{ "prompt": "Describe the reusable workflow in at least 20 characters." }
```

The prompt must contain 20–3,000 characters. Success (`200`) returns `{ "markdown": "..." }`. The 24 ready-made starters in Skill Studio are bundled with the frontend (`src/starter-skills.json`, `nextjs/components/starter-skills.json`); choosing one loads its prompt and Markdown into the editor without a request. Missing provider configuration returns `503`; invalid prompts return `400`; provider or network failures return a suitable `502`, `504`, or `429` error. This endpoint applies an in-memory limit of five requests per IP per minute.

## WebSocket: `/ws`

Connect to `ws://<host>/ws` locally or `wss://<host>/ws` over HTTPS. The browser client connects to the same origin as the HTTP API. If an `Origin` header is provided, the server requires it to match the request's effective origin.

Within five seconds of connecting, send the session token as the first message:

```json
{ "type": "auth", "accessToken": "<session-token>" }
```

A valid token receives:

```json
{ "type": "ready" }
```

Analysis updates are JSON messages with this shape:

```json
{
  "type": "analysis.update",
  "job": {
    "id": "<uuid>",
    "kind": "skill_generation",
    "status": "completed",
    "message": "Skill draft generated.",
    "createdAt": "<ISO-8601 timestamp>",
    "updatedAt": "<ISO-8601 timestamp>"
  }
}
```

Regular users receive only `analysis.update` messages for their own jobs. An authenticated administrator also receives the content-free notification `{ "type": "admin.analysis.update" }` whenever any analysis job is created or updated; the admin client uses it to refresh `GET /api/admin/overview`. If an administrator owns the updated job, that connection also receives the normal `analysis.update` message for that user's job. The server also accepts `{ "type": "ping" }` and replies `{ "type": "pong" }`. The current client reconnects with backoff after a dropped connection. REST remains the source of truth if a client misses an event.

Malformed JSON or unsupported messages close the connection with code `4400`; invalid or expired tokens use `4401`; failure to authenticate within five seconds uses `4408`. WebSocket payloads are limited to 4 KiB. The event publisher is process-local, so it does not relay between multiple server instances.
