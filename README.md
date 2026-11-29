# AlphaCN

AlphaCN is a local-first component catalog and agent-skill workspace. Browse illustrative UI patterns, keep favorites in your browser, and turn a repeatable task into a portable `SKILL.md` file. The frontend is built with React and Vite; the optional AI generator runs through a Vercel serverless function.

The project is a self-contained prototype, not a public component marketplace. Its catalog entries, creator names, preview artwork, and engagement numbers are examples. Component source code and installation links are not provided.

## Highlights

- **Explore the catalog:** search by component name, description, category, or creator; browse categories; and filter by latest, popular, or recommended.
- **Save patterns:** favorite sample components and revisit them with the Saved filter.
- **Create agent skills:** generate a structured starter `SKILL.md` locally without an account or network request, then edit, save, or download it.
- **Optional AI drafting:** use the server-side generator to draft a skill from a task description. If the endpoint is unavailable, the app offers a local starter draft instead.
- **Keep a local idea queue:** record a component name and repository URL for your own review. This does not publish or submit the idea.
- **Back up browser data:** export and import favorites, saved skills, queued ideas, the current prompt, and the theme.
- **Choose a theme:** switch between light and dark mode; the preference is stored in this browser.

## Requirements

- Node.js **20.19 or newer**, or **22.12 or newer**.
- npm (included with Node.js).

These minimum Node versions are required by the pinned Vite toolchain.

## Run locally

From the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The frontend works without an account, database, or API key. `npm run dev` starts Vite only; it does not start the optional Vercel API function. Local skill drafting, editing, saving, and downloading are available without that function.

To create a production build and serve it locally:

```sh
npm run build
npm run preview
```

Vite writes the static frontend to `dist/`.

## Using the app

### Catalog

Use the category list, search field, and catalog tabs to narrow the sample listings. The search field also supports `/` as a keyboard shortcut when focus is outside another text field. Select a preview to see its details, or use its save control to add or remove it from the Saved category. The catalog is illustrative: its counts and profiles are sample data, not live usage statistics.

### Skill Studio

Enter a task description of 20–3,000 characters and select **Create local draft** to create a starter skill without sending the prompt anywhere. Review and edit the Markdown before saving it in this browser or downloading it as `SKILL.md`. Saved skills can be reopened or deleted from the local list.

**Generate with AI** uses the optional endpoint described below. The prompt is sent to the configured server, which forwards it to OpenAI. Do not include credentials, private source code, or other sensitive information in a prompt.

### Component idea queue

The add-component form checks that the name has at least two non-space characters and that the repository address uses HTTP or HTTPS. Valid entries are saved only in this browser. They are not sent to AlphaCN, published, or shared. You can export the queue as JSON from the form.

### Backup and restore

Use **Export backup** to download a JSON backup and **Import backup** to merge a backup into the current browser. Imports preserve existing records, add valid imported records, ignore component IDs that are not in the current catalog, and validate skill and idea records. Import accepts AlphaCN backup format version 1 and files up to 1 MB.

A backup is an ordinary, unencrypted JSON file. Store it somewhere private if it contains skill text or other information you do not want to share.

## Local data and privacy

AlphaCN has no account system or shared database. Favorites, skills, idea-queue entries, the Skill Studio prompt, and the theme are stored in this browser's `localStorage`. Browser storage is specific to the browser profile and site origin; it does not automatically sync to another browser, device, or deployment. Clearing site data can remove it, so export a backup before clearing storage or moving your work.

| Data | Browser storage key |
| --- | --- |
| Saved component IDs | `savedComponents` |
| Saved skills | `alphacnSkills` |
| Local component idea queue | `alphacnSubmissions` |
| Skill Studio prompt | `alphacnSkillPrompt` |
| Theme preference | `marketTheme` |

The AI option is different from local drafting: it sends the prompt to the configured serverless function and then to OpenAI for generation. The API credential stays on the server and must never be added to frontend code or committed to the repository.

## Optional AI generation

The AI feature requires a Vercel-compatible serverless environment and an OpenAI API key. It is optional; the rest of the app does not depend on it.

### Run the API locally

1. Install and authenticate the Vercel CLI if it is not already available.
2. Link the repository to a Vercel project:

   ```sh
   vercel login
   vercel link
   ```

3. Create a local `.env.local` file in the repository root with your key:

   ```dotenv
   OPENAI_API_KEY=your_key_here
   ```

4. Start the Vercel development environment:

   ```sh
   vercel dev
   ```

The `.env.local` file is ignored by Git. Keep the real key private and never place it in a `VITE_*` variable, which would expose it to browser code. Without the Vercel function, the normal Vite server still works, and AI generation falls back to the local draft generator.

### API behavior

The function is available at `POST /api/generate-skill`. It validates prompts (20–3,000 characters), rejects other HTTP methods, and uses `OPENAI_API_KEY` on the server to call OpenAI's Chat Completions API with `gpt-4o-mini`. A best-effort in-memory limit allows up to five requests per minute per client IP per running function instance. This is not a durable or globally shared rate limiter; it should not be treated as a security boundary.

The function does not make provider requests in the automated tests. Provider failures are returned as errors, and the frontend falls back to a local starter draft when an AI request cannot complete.

## Build, test, and quality checks

```sh
npm test
npm run build
```

`npm test` uses Node's built-in test runner. The tests cover local skill-draft formatting and prompt limits, API method and input validation, a mocked successful provider response, and backup merge and storage serialization. They do not call OpenAI or require a live API key.

## Deploy to Vercel

The repository includes a static Vite frontend and the optional function in `api/`. Import the repository into Vercel or deploy it with the Vercel CLI:

```sh
vercel --prod
```

Vercel builds the frontend with `npm run build` and serves the output from `dist/`; the `api/generate-skill.js` function handles AI requests. To enable AI generation in a deployment, add `OPENAI_API_KEY` as a server-side environment variable in the Vercel project settings, then redeploy. Do not expose it as a client-side variable.

If deploying the frontend to a different static host, the pages and local features can still work, but that host must also provide a compatible server-side endpoint for `/api/generate-skill` to enable AI generation.

## Project structure

```text
.
├── api/
│   └── generate-skill.js   Optional Vercel AI-generation function
├── src/
│   ├── App.jsx             React application and interactions
│   ├── catalog.js          Illustrative catalog entries and filters
│   ├── Preview.jsx         Icons and component-preview miniatures
│   ├── local-data.mjs      Backup validation, merge, and persistence
│   ├── main.jsx            React entry point and theme initialization
│   └── styles.css          Base and preview styles
├── tests/
│   └── project.test.js     Node.js tests for local and API behavior
├── index.html              Vite HTML entry point
├── local-skill.js          Dependency-free local skill-draft generator
├── professional.css        Responsive visual refinements
├── package.json            Scripts and pinned dependencies
└── vite.config.mjs         Vite configuration
```

## Troubleshooting

- **`npm ci` or Vite reports an unsupported Node version:** use Node.js 20.19+ or 22.12+.
- **The page works but AI generation is unavailable:** `npm run dev` does not start the Vercel function. Run `vercel dev` with the project linked and `OPENAI_API_KEY` configured, or use local drafting.
- **A saved item is missing in another browser:** browser storage is not synced. Export a backup from the original browser and import it in the destination browser.
- **A local save fails:** check whether the browser allows site storage and whether storage is full; export any data that is still accessible before clearing it.
