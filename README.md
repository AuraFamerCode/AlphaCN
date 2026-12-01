# AlphaCN

AlphaCN is a component-pattern catalog and workspace for reusable coding-agent skills. The React and Vite frontend is served by an Express application. Accounts use email/password authentication, with account records and saved workspace data stored in a local JSON file on the server.

The catalog is a seeded collection of illustrative previews, not a public marketplace. Component source code, installation links, creator names, and engagement numbers are examples.

## Features

- Browse, search, filter, and sort a shared sample component catalog.
- Sign up and sign in with an email address and password.
- Save favorites, reusable skills, and component ideas to a per-user workspace.
- Create a local `SKILL.md` draft without sending a network request; edit, save, or download it.
- Optionally generate a skill with the server-side OpenAI integration.
- Receive live updates for skill-generation analysis jobs over an authenticated WebSocket.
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

Create a root `.env.local` file for server settings. It is ignored by Git:

```dotenv
# Required to seed the built-in admin account. Use a unique password (8–128 characters).
ADMIN_PASSWORD=replace-with-a-strong-local-password
# Optional; defaults to admin@alphacn.local
ADMIN_EMAIL=admin@alphacn.local
# Optional; defaults to data/alphacn.json
DATA_FILE=data/alphacn.json
# Optional; enables AI skill generation
OPENAI_API_KEY=your-openai-api-key
```

The admin account is created or promoted when the server starts with `ADMIN_PASSWORD` set. Its default email is `admin@alphacn.local`; `ADMIN_EMAIL` can override it. The password is deliberately supplied through the environment rather than embedded in source. If `ADMIN_PASSWORD` is unset, regular sign-up and sign-in still work, but no admin account is seeded. Changing `ADMIN_PASSWORD` updates the seeded admin password at the next server start.

The server reads `.env.local` in development and reads environment variables directly in production. `DATA_FILE` may be an absolute path or a path relative to the project root. The default data file is `data/alphacn.json`; it contains password hashes and hashed session tokens, not plaintext passwords or tokens. Keep backups of this file private.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ADMIN_PASSWORD` | Recommended | Seeds the default administrator account; 8–128 characters |
| `ADMIN_EMAIL` | Optional | Administrator email; defaults to `admin@alphacn.local` |
| `DATA_FILE` | Optional | JSON account/workspace data path; defaults to `data/alphacn.json` |
| `OPENAI_API_KEY` | Optional | Enables AI skill generation; create one at [OpenAI API keys](https://platform.openai.com/api-keys) |

Email addresses are login identifiers only. Email verification, password-reset email, and account recovery are not configured. Users who forget a password cannot reset it through the app. There is no hardcoded admin password.

## Storage and deployment limits

The JSON file store is intended for local development and a single server process. It is not a database service: it does not provide multi-instance coordination or automated backups. Do not run multiple server instances against the same JSON file.

The included Docker deployment can use the same local JSON store, but container files may be lost on restart or redeployment unless the host provides a persistent mounted volume at the data path. Configure a durable volume and back it up before relying on it for important data. For production with multiple instances or durable managed storage, replace the file store with a database before deployment.

## Using the workspace

### Accounts and saved data

Sign up or sign in from the header. Favorites, saved skills, ideas, and analysis-job history are scoped to the signed-in user and stored on the application server. Signing out returns to browser-only storage. The Skill Studio prompt and theme preference remain local to the browser.

Existing browser-only data is not silently moved into an account. Before signing in on a browser with work to keep, export a backup. After signing in, import that backup to merge its favorites, skills, and ideas into the account. Backups are regular, unencrypted JSON files; store them privately.

### Catalog and ideas

Catalog data comes from the bundled sample catalog. Catalog content and statistics are illustrative. Use **Add a component** to save a private idea with its name and repository URL. Ideas are not published or submitted to a third party.

### Skill Studio

Choose **Create local draft** to turn a task description (20–3,000 characters) into a structured starter without sending the prompt anywhere. Edit the Markdown, then save it locally or to the signed-in account, or download it as `SKILL.md`.

**Generate with AI** requires a signed-in account and `OPENAI_API_KEY` on the server. The prompt is sent to the server, then to OpenAI's Chat Completions API using `gpt-4o-mini`. Do not include credentials, private source code, or sensitive information. If AI generation is unavailable, AlphaCN offers a local starter draft instead. The server applies a best-effort in-memory limit of five requests per minute per client IP; this is not a globally shared rate limiter.

### Backup and restore

Export creates an AlphaCN JSON backup containing favorites, skills, ideas, the current prompt, and theme. Import validates version 1 backups and merges them with the current data, keeping current records when IDs or idea names/URLs match. A backup is limited to 1 MB. The local prompt and theme remain local even when the rest of the imported data is stored on the server.

## Backend API

The Express server exposes:

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Health and local-storage status |
| `GET /api/config` | Account mode and whether an admin is configured |
| `GET /api/catalog` | Bundled sample catalog |
| `POST /api/auth/signup` | Create an email/password account and session |
| `POST /api/auth/signin` | Sign in and create a session |
| `GET /api/auth/session` | Validate the current bearer token |
| `POST /api/auth/signout` | Revoke the current session |
| `GET /api/admin/users` | List public user fields; administrator only |
| `/api/favorites` | Authenticated list, add, and remove favorites |
| `/api/skills` | Authenticated list, save/update, and delete saved skills |
| `/api/ideas` | Authenticated list, create, and delete component ideas |
| `GET /api/analysis` | Authenticated recent analysis-job history |
| `POST /api/generate-skill` | Authenticated AI skill generation and job status updates |
| `ws(s)://<app-origin>/ws` | Authenticated analysis-job updates from the local store |

Authenticated REST routes require `Authorization: Bearer <session token>`. The WebSocket client authenticates with its first message, `{"type":"auth","accessToken":"<session token>"}`. Passwords are hashed with scrypt; session tokens are random opaque values and only their hashes are persisted. User responses and the admin user list never include password hashes.

## Build and test

```sh
npm test
npm run build
```

Tests use Node's built-in test runner and temporary JSON stores. They do not require external services or API credentials.

`npm run preview` builds the frontend and serves it through the production Express server. To run the production server separately after building, use `npm start`.

## Deploy

Deploy AlphaCN as a Node server/container that runs the included `Dockerfile`. The container builds the Vite assets and starts Express on `0.0.0.0:$PORT` (default port `8080`). Configure `ADMIN_PASSWORD`, and optionally `ADMIN_EMAIL`, `DATA_FILE`, and `OPENAI_API_KEY` as server environment variables. Do not expose or commit these values.

The application requires a server runtime; it is not a static-only deployment. Persistent storage must be provided externally if the host does not preserve container files.

## Project structure

```text
.
├── server.js                          Process entry point and development/production hosting
├── server/
│   ├── app.js                          Express API routes and middleware
│   ├── auth.js                         Password hashing and session-token helpers
│   ├── config.js                       Local environment and admin/data-file settings
│   ├── generate-skill.js               Server-side OpenAI skill generator
│   ├── realtime.js                     Authenticated WebSocket analysis updates
│   ├── serializers.js                  Public-user and API response mapping
│   ├── store.js                        Local JSON account and workspace store
│   └── validation.js                   Request validation and record limits
├── src/
│   ├── App.jsx                         React application, account flows, and workspace UI
│   ├── backend.js                      Local email/password auth, API, and WebSocket client
│   ├── catalog-data.json               Bundled illustrative catalog and filters
│   ├── catalog.js                      Catalog exports
│   ├── local-data.mjs                  Backup validation and merge behavior
│   ├── Preview.jsx                     Icons and component-preview miniatures
│   ├── main.jsx                        React entry point and theme initialization
│   └── styles.css                      Base UI and preview styles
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
