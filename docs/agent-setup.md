# Set up AlphaCN with an AI agent

Paste one block into your coding agent — [CC], Codex, Cursor, or anything that can
run shell commands — and it installs, migrates, checks, and starts the app. You do
not need to know the commands yourself; they are listed further down for reference.

The block assumes Node.js **22.12+** and npm. An agent that can run commands in the
repository can do the rest.

## Paste this

Copy everything between the fences into your agent, from a checkout of the
repository. If you have not cloned it yet, run the two commands under
[Fresh machine](#fresh-machine) first.

```text
Set up and run AlphaCN in this repository. Do the whole setup yourself, in order,
and report at the end. Stop only for something you genuinely cannot do, such as a
secret I have not given you.

Environment: Node.js 22.12+ and npm are required. Check `node -v` first and tell me
if it is older.

1. Install dependencies:
   npm ci

2. Create the local environment file, if it is missing:
   cp .env.example .env.local
   Then generate a strong admin password and write it into .env.local as
   ADMIN_PASSWORD, replacing the placeholder:
   node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"
   Leave every other value as it is. Never print the password back to me in full,
   never commit .env.local, and never paste it into a file that git tracks.

3. Generate the Prisma client:
   npm run db:generate
   Do not run `npm run db:deploy` here: the Prisma CLI reads `.env` and not
   `.env.local`, so it would fail with `Environment variable not found:
   DATABASE_URL`. The server applies the committed migrations itself on first
   start, which is the next step. If you do want to apply them by hand first, pass
   the URL explicitly:
   DATABASE_URL="file:../data/alphacn.db" npm run db:deploy

4. Run the checks and keep their output:
   npm test
   npm run build

5. Start the development server in the background on port 5178 and leave it
   running. On startup it loads `.env.local`, applies the pending migrations to
   `data/alphacn.db`, seeds the admin account, and serves the API and the Vite
   frontend from one origin:
   npm run dev

6. Verify it actually works:
   curl -fsS http://localhost:5178/api/health
   which must return {"ok":true,"storage":"sqlite-prisma"}, then
   curl -fsS http://localhost:5178/api/catalog
   which must return a JSON object whose components array has 137 entries.
   Then open http://localhost:5178/ and confirm the page loads with no console
   errors and the catalog grid is populated.

7. Report back: the URL, the admin email from .env.local, that the password was
   generated rather than printed, what `npm test` and `npm run build` reported,
   and anything you could not verify.

Rules:
- Do not change, upgrade, or add dependencies to make a step pass. If a step
  fails, show me the failure and stop.
- Do not enable x402 facilitator settlement, and do not send funds anywhere.
  Local settlement in development moves no money and stays the default.
- OPENAI_API_KEY is optional. Without it, AI skill generation is off and the local
  draft builder and the 24-skill starter library still work. Do not invent a key.
- The catalog is illustrative sample data. Do not describe its entries, download
  counts, or authors as real.
```

## What the agent will do

1. Install the locked dependency set with `npm ci`.
2. Write `.env.local` with a freshly generated `ADMIN_PASSWORD`, so the built-in
   administrator is seeded the first time the server starts.
3. Generate the Prisma client, then start the server, which applies the committed
   migrations to `data/alphacn.db` on first start.
4. Run the test suite and a production build.
5. Start the Express server with Vite middleware in the background, and leave it up.
6. Check `/api/health`, `/api/catalog`, and the page itself.
7. Tell you the URL and what passed, without revealing the password.

Expect about a minute, most of it in `npm ci`.

## Fresh machine

```sh
git clone https://github.com/AuraFamerCode/AlphaCN.git
cd AlphaCN
```

Then paste the block above.

## Run it yourself

The same steps, if you would rather type them:

```sh
npm ci
cp .env.example .env.local
node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"
# put that value in .env.local as ADMIN_PASSWORD
npm run db:generate
npm test
npm run build
npm run dev
```

The server applies pending migrations on start, so `npm run db:deploy` is not
needed here. Run it on its own only with the URL in the environment, because the
Prisma CLI does not read `.env.local`:

```sh
DATABASE_URL="file:../data/alphacn.db" npm run db:deploy
```

The server listens on `http://localhost:5178`. Sign in as `admin@alphacn.local`
with the password you set, unless `ADMIN_EMAIL` says otherwise.

| Command | What it does |
| --- | --- |
| `npm run dev` | Express with Vite middleware; applies pending migrations at startup |
| `npm run build` | Builds the frontend into `dist/` |
| `npm start` | Serves the built frontend in production mode |
| `npm test` | Runs `tests/project.test.js` |
| `npm run db:deploy` | Applies committed Prisma migrations; needs `DATABASE_URL` in the environment |
| `npm run db:migrate -- --name <name>` | Creates a new development migration |
| `npm run db:studio` | Opens Prisma Studio against the SQLite file |
| `npm run x402:demo -- <slug>` | Exercises the x402 handshake against a local-mode server |

## Set up the Next.js app instead

`nextjs/` is the same application on Next.js 15. It has its own lockfile and its
own `.env.local`, it applies migrations on start the same way, and it listens on
port 3000:

```sh
cd nextjs
npm ci
cp .env.example .env.local
npm run db:generate
npm test
npm run build
npm run dev
```

An agent needs one sentence more for this path: *"Do the same setup in `nextjs/`,
using its own package.json and `.env.example`, and serve it on port 3000."*

## If a step fails

| Symptom | Cause and fix |
| --- | --- |
| `npm ci` stops on a Node version | Node is older than 22.12; upgrade before continuing |
| `Environment variable not found: DATABASE_URL` | You ran a Prisma CLI command on its own; let `npm run dev` apply migrations, or pass `DATABASE_URL` explicitly |
| The admin account is missing | `ADMIN_PASSWORD` is unset in `.env.local`; set it and restart |
| Sign-in works but the admin dashboard does not appear | The seeded email differs; check `ADMIN_EMAIL`, or promote the account through `PATCH /api/admin/users/:id/role` |
| `P1001` or a SQLite open error | `data/` is missing or not writable; `mkdir -p data` and retry |
| Some tests fail with `listen EPERM` | The tests bind a loopback port; a restricted sandbox blocks that. Run them outside it |
| The page loads but the catalog is empty | The server is not running, so the app fell back to the bundled catalog; check `/api/health` |
| AI generation returns `503` | `OPENAI_API_KEY` is not set; local drafts and the starter library are unaffected |
| A paid listing returns `503` | No facilitator is configured; leave local settlement on for development |
| Port 5178 is in use | `npm run dev -- --port 3000`, or stop the process holding it |

## Notes

- `.env.local` is ignored by Git. `.env.example` is the tracked template; edit that
  when a new setting is added, not your local file.
- The database is a single SQLite file. It is for one instance, not a cluster, and
  `data/` is ignored by Git.
- Nothing in the setup publishes anything or reaches the internet beyond `npm ci`.
  Email verification and password reset are not configured, so a forgotten password
  cannot be recovered through the app.
- For agents reading this repository's own guidance, `public/llm.txt` is served at
  `/llm.txt` and describes the catalog, skills, and x402 endpoints.
