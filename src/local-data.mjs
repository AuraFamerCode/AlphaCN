const SKILL_STORAGE_KEY = 'alphacnSkills';
const SUBMISSION_STORAGE_KEY = 'alphacnSubmissions';
const PROMPT_STORAGE_KEY = 'alphacnSkillPrompt';
const THEME_STORAGE_KEY = 'marketTheme';

export function isSkillRecord(item) {
  return Boolean(
    item &&
      typeof item.id === 'string' && item.id.length <= 120 &&
      typeof item.name === 'string' && item.name.length <= 120 &&
      typeof item.markdown === 'string' && item.markdown.length <= 120_000 &&
      typeof item.savedAt === 'string',
  );
}

export function isSubmissionRecord(item) {
  if (
    !item ||
    typeof item.name !== 'string' || item.name.trim().length < 2 || item.name.length > 80 ||
    typeof item.url !== 'string' || item.url.length > 2048 ||
    typeof item.createdAt !== 'string'
  ) {
    return false;
  }

  try {
    return ['http:', 'https:'].includes(new URL(item.url).protocol);
  } catch {
    return false;
  }
}

function mergeRecords(existing, incoming, key, limit) {
  const merged = new Map();
  [...incoming, ...existing].forEach((item) => {
    if (item) merged.set(key(item), item);
  });
  return [...merged.values()].slice(0, limit);
}

export function mergeBackupData(backup, current, availableComponentIds) {
  const data = backup?.data;
  if (
    backup?.format !== 'alphacn-local-backup' ||
    backup.version !== 1 ||
    !data ||
    !Array.isArray(data.savedComponents) ||
    !Array.isArray(data.skills) ||
    !Array.isArray(data.submissions) ||
    typeof data.prompt !== 'string' ||
    data.prompt.length > 3000 ||
    !['light', 'dark'].includes(data.theme)
  ) {
    throw new Error('This file is not a supported AlphaCN backup.');
  }

  const savedComponents = [...new Set([
    ...current.savedComponents,
    ...data.savedComponents.filter((id) => typeof id === 'string' && availableComponentIds.has(id)),
  ])];
  const skills = mergeRecords(
    current.skills.filter(isSkillRecord),
    data.skills.filter(isSkillRecord),
    (item) => item.id,
    20,
  );
  const submissions = mergeRecords(
    current.submissions.filter(isSubmissionRecord),
    data.submissions.filter(isSubmissionRecord),
    (item) => `${item.url.toLowerCase()}|${item.name.toLowerCase()}`,
    50,
  );

  return { savedComponents, skills, submissions, prompt: data.prompt, theme: data.theme };
}

export function persistBackupData(storage, backupData) {
  const entries = [
    ['savedComponents', backupData.savedComponents, true],
    [SKILL_STORAGE_KEY, backupData.skills, true],
    [SUBMISSION_STORAGE_KEY, backupData.submissions, true],
    [PROMPT_STORAGE_KEY, backupData.prompt, false],
    [THEME_STORAGE_KEY, backupData.theme, false],
  ];
  const previous = new Map(entries.map(([key]) => [key, storage.getItem(key)]));

  try {
    entries.forEach(([key, value, isJson]) => {
      storage.setItem(key, isJson ? JSON.stringify(value) : value);
    });
  } catch (error) {
    previous.forEach((value, key) => {
      try {
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
      } catch {
        // Best-effort rollback if the browser is out of storage space.
      }
    });
    throw error;
  }
}
