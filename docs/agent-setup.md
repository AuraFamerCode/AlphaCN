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
   Then generate a strong admin password and write it into `.env.local`, replacing
   the placeholder. This one command does both, and prints only a confirmation:
   node -e "const fs=require('fs');const p='.env.local';const pw=require('node:crypto').randomBytes(24).toString('base64url');const s=fs.readFileSync(p,'utf8');if(!s.includes('ADMIN_PASSWORD=replace-with-a-strong-local-password')){console.error('placeholder missing');process.exit(1)}fs.writeFileSync(p,s.replace('ADMIN_PASSWORD=replace-with-a-strong-local-password','ADMIN_PASSWORD='+pw));console.log('admin password written to .env.local')"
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

5. Start the development server in the background and leave it running. On startup
   it loads `.env.local`, applies the pending migrations to `data/alphacn.db`,
   seeds the admin account, and serves the API and the Vite frontend from one
   origin:
   npm run dev
   Use port 5178 unless something already listens there. Check first with
   `curl -fsS -o /dev/null http://localhost:5178/api/health`; if that succeeds,
   another copy is already running, so start this one with a free port instead,
   for example `npm run dev -- --port 5180`, and use that port in step 6. Do not
   stop a server you did not start.

6. Verify it actually works, on the port the server reported in its last log line:
   curl -fsS http://localhost:<port>/api/health
   which must return {"ok":true,"storage":"sqlite-prisma"}, then
   curl -fsS http://localhost:<port>/api/catalog
   which must return a JSON object whose components array has 137 entries.
   Then open http://localhost:<port>/ and confirm the page loads with no console
   errors and the catalog grid is populated. Signing in as the admin email with the
   generated password should return a session with the admin role.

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

Expect about a minute for the root app, most of it in `npm ci`. The Next.js app
adds roughly two more, for its install and `next build`.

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
| `npm run x402:demo -- <slug>` | Pays for a listing with a demo wallet and prints the challenge, receipt, and refusal |
| `npm run demo` | Starts a seeded server on the simulated chain and leaves it running |
| `npm run demo:check` | Runs the whole paid-skill flow with PASS/FAIL and an exit code |

## Check payments without a testnet

Once the server is up, `npm run demo:check` exercises the x402 flow from end to
end on a simulated chain: an agent gets a 402 challenge, signs an authorization
with a demo wallet, settles, and the balances move. It prints PASS/FAIL and exits
non-zero on failure, so it works as a smoke test in a script. See
[local-demo.md](local-demo.md).

## Set up the Next.js app instead

`nextjs/` is the same application on Next.js 15. It has its own lockfile and its
own `.env.local`, it applies migrations on start the same way, and it listens on
port 3000:

```sh
cd nextjs
npm ci
cp .env.example .env.local
npm run db:generate
npm run build
npm test
npm run dev
```

**Build before you test here.** The Next.js integration tests start the production
`server.js`, which needs a `.next` build; without one they fail with *"Could not
find a production build in the '.next' directory"* after a 30-second timeout. This
is the opposite of the root app, where `npm test` needs no build.

An agent needs one sentence more for this path: *"Do the same setup in `nextjs/`,
using its own package.json and `.env.example`, build before testing, and serve it
on port 3000."*

## If a step fails

| Symptom | Cause and fix |
| --- | --- |
| `npm ci` stops on a Node version | Node is older than 22.12; upgrade before continuing |
| `npm ci` fails with `EACCES`, `EPERM`, or `TAR_ENTRY_ERROR`, then suggests `sudo chown -R … ~/.npm` | A sandboxed agent cannot write npm's cache in your home directory. Rerun with a cache inside the project: `npm ci --cache ./.npm-cache`. Do not run `sudo chown` for this |
| `Environment variable not found: DATABASE_URL` | You ran a Prisma CLI command on its own; let `npm run dev` apply migrations, or pass `DATABASE_URL` explicitly |
| `EADDRINUSE` on port 5178 | Another copy is already running. Start on a free port with `npm run dev -- --port 5180` and verify that port |
| The admin account is missing | `ADMIN_PASSWORD` is unset in `.env.local`; set it and restart |
| Sign-in works but the admin dashboard does not appear | The seeded email differs; check `ADMIN_EMAIL`, or promote the account through `PATCH /api/admin/users/:id/role` |
| `P1001` or a SQLite open error | `data/` is missing or not writable; `mkdir -p data` and retry |
| Root tests fail with `listen EPERM` | The tests bind a loopback port, which a restricted sandbox can block. They pass 15/15 outside it; run them there rather than changing the tests |
| Next.js tests fail with *"Could not find a production build"* | `npm run build` before `npm test` in `nextjs/`; its tests start the production server |
| Next.js dev logs `Watchpack Error … EMFILE` | The file watcher hit the open-file limit. It is noise and the server still runs; raise `ulimit -n` if it stops serving |
| The page loads but the catalog is empty | The server is not running, so the app fell back to the bundled catalog; check `/api/health` |
| AI generation returns `503` | `OPENAI_API_KEY` is not set; local drafts and the starter library are unaffected |
| A paid listing returns `503` | No facilitator is configured; leave local settlement on for development |

## What was tested

This guide was run end to end against a fresh checkout of `main` (commit `1e803f2`)
on macOS with Node 22.23.4, following the block above literally:

| Step | Result |
| --- | --- |
| `npm ci` | Installs 113 packages in about 40 s; needs `--cache ./.npm-cache` in a sandbox |
| `.env.example` → `.env.local` with a generated password | Works; the seeded admin signs in with it and returns the `admin` role |
| `npm run db:generate` | Generates Prisma Client 6.19.3 |
| `npm test` (root) | 15 of 15 pass, about 5 s |
| `npm run build` (root) | Passes; 378 kB JS, 69 kB CSS |
| `npm run dev` from an empty `data/` | Creates the SQLite file, applies both migrations, seeds the admin, listens |
| `/api/health`, `/api/catalog` | `{"ok":true,"storage":"sqlite-prisma"}` and 137 components across 12 categories |
| The page | Loads with no console errors; the grid is populated |
| `nextjs/`: `npm ci`, `db:generate`, `build`, `test`, `dev` | 7 of 7 tests pass after the build; the dev server answers on port 3000 |

Two things the run found, both fixed above: the Next.js tests need the build
first, and port 5178 is often already taken when a copy of the app is running.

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
