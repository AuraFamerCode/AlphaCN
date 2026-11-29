# AlphaCN

AlphaCN is a local-first component catalog and skill studio built with React and Vite. The optional AI skill generator is a Vercel serverless endpoint in `api/`.

## Features

- Browse, search, sort, and filter sample component previews.
- Save component favorites, skills, and component ideas in this browser.
- Create starter `SKILL.md` drafts locally, or optionally generate with AI; edit, save, and download either version.
- Export submissions, or back up and restore favorites, skills, submissions, prompt text, and theme locally.
- Switch between light and dark themes.

Catalog entries, creator names, and counts are illustrative. They do not point to published component source. Saved items and submissions are not shared between browsers or devices.

## Run locally

Install the pinned dependencies and start the Vite development server:

```sh
npm install
npm run dev
```

The core app needs no account, database, or API key. Browser-local data stays in this browser; use Skill Studio’s backup controls to export a JSON copy or merge it into another browser. Keep exported backups somewhere safe.

AI generation is optional. To enable the Vercel function locally, install and authenticate the Vercel CLI, link this folder with `vercel link`, set `OPENAI_API_KEY` in a local `.env.local` file, and run `vercel dev`. The AI button falls back to a local starter draft if the endpoint or key is unavailable. Never commit `.env.local` or put the key in browser code.

## Build and test

```sh
npm run build
npm test
```

The built-in Node.js tests cover the local draft generator, backup merging and storage serialization, and the API handler using a mocked provider response. They do not make live API calls.

## Deploy

Deploy this Vite project with the Vercel CLI (`vercel --prod`) or connect its repository in the Vercel dashboard. Vercel builds the frontend into `dist/`. Add `OPENAI_API_KEY` to the project’s server-side environment variables and redeploy to enable AI generation.

The generator uses OpenAI's Chat Completions API and keeps the key on the server. Generation prompts are sent to OpenAI, so do not include secrets or private project data. The current request limit is in-memory and best-effort per running function instance; it is not a shared, durable rate limiter.

## Project layout

- `src/App.jsx` — React application and local-first interactions.
- `src/catalog.js` — illustrative component catalog data.
- `src/Preview.jsx` — reusable component preview miniatures and icons.
- `src/local-data.mjs` — validated backup merge and persistence helpers.
- `local-skill.js` — dependency-free local starter-draft generator.
- `api/generate-skill.js` — optional server-side AI generation endpoint.
- `tests/project.test.js` — Node.js tests for local generation, backup behavior, and the API handler.
