# AlphaCN HTTP and WebSocket API

The API is served from the same origin as the React application. Examples below use `http://localhost:5178`; replace it with the deployed origin as appropriate. API responses are not cached.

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

Returns the authentication mode and whether an admin password is configured. It does not expose the password or other credentials:

```json
{
  "configured": true,
  "auth": "email-password",
  "storage": "sqlite-prisma",
  "adminConfigured": true
}
```

### `GET /api/catalog`

Returns the bundled sample catalog as `{ "components": [...] }`.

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
      "role": "user",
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
  "catalogComponents": 24,
  "totals": {
    "users": 3,
    "activeSessions": 2,
    "favorites": 4,
    "skills": 2,
    "ideas": 1,
    "analysisJobs": 5,
    "runningJobs": 1
  },
  "users": [
    {
      "id": "<uuid>",
      "email": "person@example.com",
      "role": "user",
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

## Skill generation

### `POST /api/generate-skill`

Requires authentication and `OPENAI_API_KEY`. Body:

```json
{ "prompt": "Describe the reusable workflow in at least 20 characters." }
```

The prompt must contain 20–3,000 characters. Success (`200`) returns `{ "markdown": "..." }`. Missing provider configuration returns `503`; invalid prompts return `400`; provider or network failures return a suitable `502`, `504`, or `429` error. This endpoint applies an in-memory limit of five requests per IP per minute.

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
