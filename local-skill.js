'use strict';

function createLocalSkillDraft(prompt) {
  const task = String(prompt || '').trim().replace(/\s+/g, ' ');
  if (task.length < 20 || task.length > 3000) {
    throw new Error('Describe the task in 20–3000 characters.');
  }

  const baseName = task
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const name = `${(baseName.slice(0, 39).replace(/-+$/g, '') || 'custom-task')}-guide`;
  const title = (task.split(/[.!?]/, 1)[0] || 'Custom task').trim().slice(0, 80);
  const descriptionText = task.length > 108 ? `${task.slice(0, 105).trimEnd()}…` : task;
  const description = JSON.stringify(`A local starter workflow for: ${descriptionText}`);

  return `---
name: ${name}
description: ${description}
---

# ${title}

## When to use
Use this skill when asked to: ${task}

## Workflow
1. Confirm the requested outcome, constraints, and definition of done.
2. Inspect relevant files and follow the project's existing conventions.
3. Make the smallest complete change that satisfies the request.
4. Run relevant checks and report results and limitations accurately.

## Guidelines
- Keep changes scoped and preserve unrelated user work.
- Never expose credentials or private data.
- Ask before destructive changes or actions that affect external services.
- Do not claim tests or capabilities that were not verified.

## Output format
- Summary of the result.
- Files changed and important decisions.
- Checks performed and any remaining limitations.
`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = createLocalSkillDraft;
} else {
  globalThis.createLocalSkillDraft = createLocalSkillDraft;
}
