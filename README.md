# AlphaCN

AlphaCN is a standalone component-catalog prototype with an AI skill builder. It uses plain HTML, CSS, and browser JavaScript; the only server endpoint is the Vercel function in `api/`.

## Features

- Browse, search, sort, and filter sample component previews.
- Save component favorites, generated skills, and component submissions in this browser's local storage.
- Create starter `SKILL.md` drafts locally, or optionally generate with AI; save or download either version.
- Export locally saved component submissions as JSON.
- Switch between light and dark themes.

The catalog entries, creator names, and counts are illustrative. They do not point to published component source, so the detail view identifies them as previews rather than showing a non-working install command. Saved items and submissions are not shared between browsers or devices.

## Run locally

The core app is local-first and needs no account, database, package install, or API key. Serve the project folder with any static web server (for example, `python3 -m http.server 8000`) and open the local URL it prints. The browser runs `local-skill.js` to create starter `SKILL.md` drafts; saved skills, favorites, submissions, prompt text, and theme are browser-local.

AI generation is optional. To enable it, install and authenticate the Vercel CLI, link this folder with `vercel link`, set `OPENAI_API_KEY` in a local `.env.local` file, and run `vercel dev`. The AI button sends the prompt to the server endpoint; if that endpoint or key is unavailable, the app creates a local starter draft instead. Never commit `.env.local` or put the key in browser code.

## Tests

Run the built-in Node.js tests from the project root:

```sh
node --test tests/project.test.js
```

The suite covers the local draft generator and the API handler using a mocked provider response; it does not make live API calls.

## Deploy

Deploy this folder with the Vercel CLI (`vercel --prod`) or connect its repository in the Vercel dashboard. No frontend build step or package installation is required. Add `OPENAI_API_KEY` to the Vercel project's server-side environment variables and redeploy to enable skill generation.

The generator uses OpenAI's Chat Completions API and keeps the key on the server. Generation prompts are sent to OpenAI, so do not include secrets or private project data. The current request limit is in-memory and best-effort per running function instance; it is not a shared, durable rate limiter.

## Project layout

- `index.html` — catalog, skill studio, and browser-only interactions.
- `local-skill.js` — dependency-free local starter-draft generator.
- `api/generate-skill.js` — optional server-side AI generation endpoint.
- `tests/project.test.js` — Node.js tests for the local generator and API handler.
