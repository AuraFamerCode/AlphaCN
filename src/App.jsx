import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORY_FILTERS, COMPONENTS } from './catalog.js';
import { ComponentPreview, formatCount, Icon } from './Preview.jsx';
import { apiRequest, connectAnalysisSocket, loadAuthClient } from './backend.js';
import {
  isSkillRecord,
  isSubmissionRecord,
  mergeBackupData,
  persistBackupData,
} from './local-data.mjs';

const SKILL_STORAGE_KEY = 'alphacnSkills';
const SUBMISSION_STORAGE_KEY = 'alphacnSubmissions';
const PROMPT_STORAGE_KEY = 'alphacnSkillPrompt';
const AVAILABLE_COMPONENT_IDS = new Set(COMPONENTS.map((component) => component.id));
const PROMPT_EXAMPLES = [
  ['Accessibility review', 'Review React pull requests for accessibility. Check semantic HTML, keyboard navigation, form labels, focus states, and WCAG contrast. Report findings by severity with file and line references, then give a concise summary.'],
  ['Feature implementation', 'Help me plan and build a responsive React feature. First inspect existing patterns, propose a small implementation plan, reuse project conventions, write tests, and report any checks that could not be run.'],
  ['Solana security review', 'Review Solana Anchor programs for security. Inspect account constraints, signer and ownership checks, PDA seeds, arithmetic, CPI authorization, and error handling. Report only evidence-backed findings with severity and code locations.'],
];

function getStorageItem(key, fallback = null) {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function readJsonList(key, validate = () => true) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter(validate) : [];
  } catch {
    return [];
  }
}

function saveLocalValue(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function saveJsonValue(key, value) {
  return saveLocalValue(key, JSON.stringify(value));
}

function downloadJSON(filename, value) {
  const blob = new Blob([`${JSON.stringify(value, null, 2)}\n`], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function safeSkillFilename(markdown) {
  const match = markdown.match(/^name:\s*([a-z0-9][a-z0-9-]{0,48})\s*$/im);
  return `${match ? match[1] : 'agent-skill'}.md`;
}

function ComponentCard({ component, isSaved, onToggleSave, onOpen }) {
  return (
    <article className="component-card">
      <div className="card-preview">
        <ComponentPreview type={component.type} />
        <button
          className={`favorite${isSaved ? ' saved' : ''}`}
          type="button"
          aria-label={`${isSaved ? 'Remove' : 'Save'} ${component.name}`}
          aria-pressed={isSaved}
          onClick={() => onToggleSave(component.id)}
        >
          <Icon name="heart" />
        </button>
        <button
          className="preview-open"
          type="button"
          aria-label={`View ${component.name}`}
          onClick={(event) => onOpen(component, event.currentTarget)}
        />
      </div>
      <div className="card-info">
        <div className="card-title-row">
          <span className="card-title">{component.name}</span>
          {component.tag ? <span className="badge-new">{component.tag}</span> : null}
        </div>
        <p className="card-description">{component.description}</p>
        <div className="card-meta">
          <span className="author"><span className="avatar">{component.initials}</span><span className="author-name">{component.author}</span></span>
          <span className="card-stats">
            <span className="stat"><Icon name="download" />{formatCount(component.downloads)}</span>
            <span className="stat"><Icon name="heart" />{formatCount(component.likes)}</span>
          </span>
        </div>
      </div>
    </article>
  );
}

function Dialog({ title, subtitle, closeRef, onClose, onKeyDown, children }) {
  return (
    <div className="backdrop open" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="activeDialogTitle" onKeyDown={onKeyDown}>
        <header className="dialog-head">
          <div><div className="dialog-title" id="activeDialogTitle">{title}</div><div className="dialog-sub">{subtitle}</div></div>
          <button className="icon-button close-dialog" type="button" aria-label="Close dialog" onClick={onClose} ref={closeRef}><Icon name="close" /></button>
        </header>
        {children}
      </section>
    </div>
  );
}

export default function App() {
  const [category, setCategory] = useState('All');
  const [activeTab, setActiveTab] = useState('Recommended');
  const [sortOrder, setSortOrder] = useState('Recommended');
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(12);
  const [catalogItems, setCatalogItems] = useState(COMPONENTS);
  const [catalogError, setCatalogError] = useState('');
  const [saved, setSaved] = useState(() => new Set(readJsonList('savedComponents', (id) => typeof id === 'string' && AVAILABLE_COMPONENT_IDS.has(id))));
  const [theme, setTheme] = useState(() => getStorageItem('marketTheme', 'light') === 'dark' ? 'dark' : 'light');
  const [dialogType, setDialogType] = useState(null);
  const [selectedComponent, setSelectedComponent] = useState(null);
  const [activeNav, setActiveNav] = useState('components');
  const [sortOpen, setSortOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [prompt, setPrompt] = useState(() => getStorageItem(PROMPT_STORAGE_KEY, '') || '');
  const [markdown, setMarkdown] = useState('');
  const [skills, setSkills] = useState(() => readJsonList(SKILL_STORAGE_KEY, isSkillRecord));
  const [submissions, setSubmissions] = useState(() => readJsonList(SUBMISSION_STORAGE_KEY, isSubmissionRecord));
  const [backendStatus, setBackendStatus] = useState('loading');
  const [backendMessage, setBackendMessage] = useState('');
  const [authClient, setAuthClient] = useState(null);
  const [session, setSession] = useState(null);
  const [accountMode, setAccountMode] = useState('sign-in');
  const [accountError, setAccountError] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [analysisJobs, setAnalysisJobs] = useState([]);
  const [analysisConnection, setAnalysisConnection] = useState('disconnected');
  const [skillStatus, setSkillStatus] = useState({ message: 'Create a local starter draft, or sign in to save it across devices.', state: '' });
  const [draftMeta, setDraftMeta] = useState('Your draft will appear here.');
  const [draftBadge, setDraftBadge] = useState('DRAFT');
  const [generating, setGenerating] = useState(false);
  const [submissionName, setSubmissionName] = useState('');
  const [submissionUrl, setSubmissionUrl] = useState('');
  const [submissionError, setSubmissionError] = useState('');
  const [submissionBusy, setSubmissionBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState({ message: 'Export a backup to keep a portable copy of your work.', state: '' });
  const searchRef = useRef(null);
  const sortWrapRef = useRef(null);
  const dialogCloseRef = useRef(null);
  const lastTriggerRef = useRef(null);
  const previousDialogRef = useRef(false);
  const importInputRef = useRef(null);
  const submissionNameRef = useRef(null);
  const toastTimerRef = useRef(null);

  const matchingItems = useMemo(() => {
    const normalizedQuery = query.toLowerCase();
    const items = catalogItems.filter((component) => {
      const matchesCategory = category === 'All' || (
        category === 'Saved' ? saved.has(component.id) :
          category === 'Popular' ? component.likes >= 100 :
            category === 'Blocks' ? component.kind === 'block' :
              component.category === category
      );
      const matchesQuery = `${component.name} ${component.description} ${component.category} ${component.author}`.toLowerCase().includes(normalizedQuery);
      const matchesTab = activeTab !== 'Popular' || component.likes >= 50;
      return matchesCategory && matchesQuery && matchesTab;
    });

    if (sortOrder === 'Most loved' || activeTab === 'Popular') items.sort((left, right) => right.likes - left.likes);
    else if (sortOrder === 'Recently added' || activeTab === 'Latest') items.sort((left, right) => left.updated - right.updated);
    return items;
  }, [activeTab, catalogItems, category, query, saved, sortOrder]);
  const visibleItems = matchingItems.slice(0, visibleLimit);
  const isDark = theme === 'dark';

  useEffect(() => {
    let active = true;
    let subscription;

    async function initializeAccounts() {
      try {
        const result = await loadAuthClient();
        if (!active) return;
        if (!result.configured || !result.client) {
          setBackendStatus('local');
          setBackendMessage('Cloud accounts are not configured. Your browser-only workspace is still available.');
          return;
        }

        setAuthClient(result.client);
        setBackendStatus('ready');
        const authState = result.client.auth.onAuthStateChange((event, nextSession) => {
          if (!active) return;
          setSession(nextSession);
          if (event === 'PASSWORD_RECOVERY') {
            setAccountMode('update-password');
            setAccountError('');
            setAccountNotice('Choose a new password for your account.');
            setDialogType('account');
          }
        });
        subscription = authState.data.subscription;
        const { data, error } = await result.client.auth.getSession();
        if (error) throw error;
        if (active) setSession(data.session);
      } catch (error) {
        if (!active) return;
        setBackendStatus('error');
        setBackendMessage(error.message || 'Account services could not be reached.');
      }
    }

    initializeAccounts();
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (backendStatus !== 'ready') return undefined;
    let active = true;
    apiRequest('/api/catalog')
      .then((result) => {
        if (!active) return;
        if (!Array.isArray(result.components) || result.components.length === 0) throw new Error('The shared catalog is empty or invalid. Showing the sample catalog instead.');
        setCatalogItems(result.components);
        setCatalogError('');
      })
      .catch((error) => {
        if (active) setCatalogError(error.message || 'The shared catalog could not be loaded. Showing the sample catalog instead.');
      });
    return () => { active = false; };
  }, [backendStatus]);

  useEffect(() => {
    if (!session?.access_token) {
      setSaved(new Set(readJsonList('savedComponents', (id) => typeof id === 'string' && AVAILABLE_COMPONENT_IDS.has(id))));
      setSkills(readJsonList(SKILL_STORAGE_KEY, isSkillRecord));
      setSubmissions(readJsonList(SUBMISSION_STORAGE_KEY, isSubmissionRecord));
      setAnalysisJobs([]);
      setAnalysisConnection('disconnected');
      setAccountLoading(false);
      return undefined;
    }

    let active = true;
    const token = session.access_token;
    setAccountLoading(true);
    setBackendMessage('');
    setSaved(new Set());
    setSkills([]);
    setSubmissions([]);
    setAnalysisJobs([]);
    Promise.all([
      apiRequest('/api/favorites', { token }),
      apiRequest('/api/skills', { token }),
      apiRequest('/api/ideas', { token }),
      apiRequest('/api/analysis', { token }),
    ]).then(([favoriteResult, skillResult, ideaResult, analysisResult]) => {
      if (!active) return;
      setSaved(new Set(favoriteResult.favorites || []));
      setSkills(skillResult.skills || []);
      setSubmissions(ideaResult.ideas || []);
      setAnalysisJobs(analysisResult.jobs || []);
    }).catch((error) => {
      if (active) setBackendMessage(error.message || 'Your shared workspace could not be loaded.');
    }).finally(() => {
      if (active) setAccountLoading(false);
    });

    const disconnect = connectAnalysisSocket(token, (message) => {
      if (message.type !== 'analysis.update' || !message.job) return;
      setAnalysisJobs((current) => [message.job, ...current.filter((job) => job.id !== message.job.id)]
        .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))
        .slice(0, 20));
    }, (status) => {
      if (active) setAnalysisConnection(status);
    });
    return () => {
      active = false;
      disconnect();
    };
  }, [session?.access_token]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark-mode', isDark);
    return undefined;
  }, [isDark]);

  useEffect(() => {
    if (dialogType) {
      dialogCloseRef.current?.focus();
    } else if (previousDialogRef.current) {
      lastTriggerRef.current?.focus();
      lastTriggerRef.current = null;
    }
    previousDialogRef.current = Boolean(dialogType);
  }, [dialogType]);

  useEffect(() => {
    if (!toastMessage) return undefined;
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(''), 1900);
    return () => window.clearTimeout(toastTimerRef.current);
  }, [toastMessage]);

  useEffect(() => {
    if (!sortOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!sortWrapRef.current?.contains(event.target)) setSortOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [sortOpen]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const target = event.target;
      const isTyping = target instanceof HTMLElement && (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable
      );
      if (event.key === '/' && !isTyping && !dialogType) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === 'Escape') {
        if (dialogType) setDialogType(null);
        else if (sortOpen) setSortOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [dialogType, sortOpen]);

  function showToast(message) {
    setToastMessage(message);
  }

  function changeCategory(nextCategory) {
    setCategory(nextCategory);
    setVisibleLimit(12);
  }

  async function toggleSaved(id) {
    const wasSaved = saved.has(id);
    const next = new Set(saved);
    if (wasSaved) next.delete(id);
    else next.add(id);
    setSaved(next);

    if (session?.access_token) {
      try {
        await apiRequest(`/api/favorites/${encodeURIComponent(id)}`, {
          token: session.access_token,
          method: wasSaved ? 'DELETE' : 'PUT',
        });
      } catch (error) {
        setSaved((current) => {
          const restored = new Set(current);
          if (wasSaved) restored.add(id);
          else restored.delete(id);
          return restored;
        });
        showToast(error.message || 'Could not update this favorite.');
      }
      return;
    }

    if (!saveJsonValue('savedComponents', [...next])) {
      setSaved(saved);
      showToast('Could not save locally. Check browser storage settings.');
    }
  }

  function openDetail(component, trigger) {
    lastTriggerRef.current = trigger;
    setSelectedComponent(component);
    setDialogType('detail');
  }

  function openSubmission(trigger) {
    lastTriggerRef.current = trigger;
    setSubmissionError('');
    setDialogType('submission');
  }

  function openAccount(trigger) {
    if (trigger) lastTriggerRef.current = trigger;
    setAccountMode(session ? 'account' : 'sign-in');
    setAccountError('');
    setAccountNotice('');
    setDialogType('account');
  }

  async function handleAccountSubmit(event) {
    event.preventDefault();
    if (!authClient) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    const newPassword = String(form.get('newPassword') || '');
    setAuthBusy(true);
    setAccountError('');
    setAccountNotice('');

    try {
      if (accountMode === 'sign-up') {
        const { data, error } = await authClient.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) {
          setDialogType(null);
          showToast('Account created. Your workspace is syncing.');
        } else {
          setAccountNotice('Check your email for a confirmation link, then sign in.');
        }
      } else if (accountMode === 'forgot') {
        const { error } = await authClient.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setAccountNotice('If an account exists for that address, a password reset link is on its way.');
      } else if (accountMode === 'update-password') {
        const { error } = await authClient.auth.updateUser({ password: newPassword });
        if (error) throw error;
        setAccountMode('account');
        setAccountNotice('Your password has been updated.');
      } else {
        const { error } = await authClient.auth.signInWithPassword({ email, password });
        if (error) throw error;
        setDialogType(null);
        showToast('Signed in. Your workspace is syncing.');
      }
    } catch (error) {
      setAccountError(error.message || 'The account request could not be completed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    if (!authClient) return;
    setAuthBusy(true);
    const { error } = await authClient.auth.signOut();
    setAuthBusy(false);
    if (error) {
      setAccountError(error.message || 'Could not sign out.');
      return;
    }
    setDialogType(null);
    showToast('Signed out. Browser-only data is active.');
  }

  function closeDialog() {
    setDialogType(null);
    setSelectedComponent(null);
  }

  function handleDialogKeyDown(event) {
    if (event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled)')]
      .filter((element) => element.offsetParent !== null);
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function changeTheme() {
    const nextTheme = isDark ? 'light' : 'dark';
    setTheme(nextTheme);
    if (!saveLocalValue('marketTheme', nextTheme)) showToast('Could not save your theme preference.');
  }

  function generateLocalDraft() {
    try {
      const draft = globalThis.createLocalSkillDraft(prompt);
      setMarkdown(draft);
      setDraftBadge('DRAFT');
      setDraftMeta('Local starter draft · edit before saving.');
      setSkillStatus({ message: 'Local starter draft created. Review it, then save it or download the file.', state: 'success' });
    } catch (error) {
      setSkillStatus({ message: error.message || 'Could not create the local draft.', state: 'error' });
    }
  }

  async function generateAiDraft() {
    const task = prompt.trim();
    if (task.length < 20 || task.length > 3000) {
      setSkillStatus({ message: 'Describe the task in 20–3,000 characters before generating.', state: 'error' });
      return;
    }
    if (!session?.access_token) {
      setSkillStatus({ message: 'Sign in to generate a skill with AI. Local drafts do not need an account.', state: 'error' });
      return;
    }

    setGenerating(true);
    setSkillStatus({ message: 'Sending the prompt to the configured AI service.', state: '' });
    try {
      const result = await apiRequest('/api/generate-skill', {
        token: session.access_token,
        method: 'POST',
        body: { prompt: task },
      });
      if (typeof result.markdown !== 'string' || !result.markdown.trim()) throw new Error('The server returned an empty skill.');
      setMarkdown(result.markdown.trim());
      setDraftBadge('DRAFT');
      setDraftMeta('AI-generated just now · review and edit before saving.');
      setSkillStatus({ message: 'AI skill generated. Review it, then save it to your account or download it.', state: 'success' });
    } catch {
      try {
        const draft = globalThis.createLocalSkillDraft(task);
        setMarkdown(draft);
        setDraftBadge('DRAFT');
        setDraftMeta('Local starter draft · AI unavailable.');
        setSkillStatus({ message: 'AI generation was unavailable; a local starter draft was created instead.', state: 'success' });
      } catch (error) {
        setSkillStatus({ message: error.message || 'Could not generate a skill.', state: 'error' });
      }
    } finally {
      setGenerating(false);
    }
  }

  async function saveSkill() {
    const content = markdown.trim();
    if (!content) return;
    const frontmatterName = (content.match(/^name:\s*(.+)\s*$/im) || [])[1];
    const headingName = (content.match(/^#\s+(.+)$/m) || [])[1];
    const name = frontmatterName || headingName || 'Untitled skill';
    const idFromFrontmatter = (content.match(/^name:\s*([a-z0-9][a-z0-9-]{0,48})\s*$/im) || [])[1];
    const id = idFromFrontmatter || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 49) || `skill-${Date.now()}`;
    const savedSkill = { id, name, markdown: content, savedAt: new Date().toISOString() };

    if (session?.access_token) {
      try {
        const result = await apiRequest('/api/skills', { token: session.access_token, method: 'PUT', body: savedSkill });
        setSkills((current) => [result.skill, ...current.filter((skill) => skill.id !== id)].slice(0, 20));
        setDraftBadge('SAVED');
        setDraftMeta('Saved to your account.');
        setSkillStatus({ message: 'Skill saved to your account and synced across devices.', state: 'success' });
      } catch (error) {
        setSkillStatus({ message: error.message || 'Could not save this skill to your account.', state: 'error' });
      }
      return;
    }

    const next = [savedSkill, ...skills.filter((skill) => skill.id !== id)].slice(0, 20);
    if (!saveJsonValue(SKILL_STORAGE_KEY, next)) {
      setSkillStatus({ message: 'Could not save locally; your draft is still here. Try downloading it instead.', state: 'error' });
      return;
    }
    setSkills(next);
    setDraftBadge('SAVED');
    setDraftMeta('Saved on this device.');
    setSkillStatus({ message: 'Skill saved in this browser. Sign in to sync it across devices.', state: 'success' });
  }

  function loadSkill(skill) {
    setMarkdown(skill.markdown);
    setDraftBadge('SAVED');
    setDraftMeta(`Saved ${new Date(skill.savedAt).toLocaleString()}`);
    setSkillStatus({ message: 'Saved skill loaded. Your edits will remain a draft until saved.', state: 'success' });
  }

  async function deleteSkill(id) {
    if (session?.access_token) {
      try {
        await apiRequest(`/api/skills/${encodeURIComponent(id)}`, { token: session.access_token, method: 'DELETE' });
        setSkills((current) => current.filter((skill) => skill.id !== id));
        showToast('Saved skill deleted');
      } catch (error) {
        showToast(error.message || 'Could not delete the saved skill.');
      }
      return;
    }

    const next = skills.filter((skill) => skill.id !== id);
    if (!saveJsonValue(SKILL_STORAGE_KEY, next)) {
      showToast('Could not delete the saved skill.');
      return;
    }
    setSkills(next);
    showToast('Saved skill deleted');
  }

  async function handleSubmission(event) {
    event.preventDefault();
    const name = submissionName.trim();
    const url = submissionUrl.trim();
    if (name.length < 2) {
      setSubmissionError('Enter a component name with at least two non-space characters.');
      submissionNameRef.current?.focus();
      return;
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      setSubmissionError('Enter a valid repository URL.');
      return;
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      setSubmissionError('Use a valid HTTP or HTTPS repository URL.');
      return;
    }

    setSubmissionBusy(true);
    try {
      if (session?.access_token) {
        const result = await apiRequest('/api/ideas', {
          token: session.access_token,
          method: 'POST',
          body: { name, url },
        });
        setSubmissions((current) => [result.idea, ...current].slice(0, 50));
      } else {
        const next = [{ name, url, createdAt: new Date().toISOString() }, ...submissions].slice(0, 50);
        if (!saveJsonValue(SUBMISSION_STORAGE_KEY, next)) {
          throw new Error('Could not save locally. Check browser storage settings and try again.');
        }
        setSubmissions(next);
      }
      setSubmissionName('');
      setSubmissionUrl('');
      setSubmissionError('');
      showToast(session ? 'Idea saved to your account' : 'Idea saved in this browser');
    } catch (error) {
      setSubmissionError(error.message || 'Could not save this component idea.');
    } finally {
      setSubmissionBusy(false);
    }
  }

  async function deleteSubmission(item) {
    if (session?.access_token && item.id) {
      try {
        await apiRequest(`/api/ideas/${encodeURIComponent(item.id)}`, { token: session.access_token, method: 'DELETE' });
      } catch (error) {
        showToast(error.message || 'Could not delete this idea.');
        return;
      }
    }
    const next = submissions.filter((submission) => submission !== item);
    if (!session?.access_token && !saveJsonValue(SUBMISSION_STORAGE_KEY, next)) {
      showToast('Could not delete this idea from browser storage.');
      return;
    }
    setSubmissions(next);
    showToast('Idea deleted');
  }

  function exportSubmissions() {
    downloadJSON('alphacn-ideas.json', submissions);
    showToast(session ? 'Account ideas exported' : 'Browser ideas exported');
  }

  function exportBackup() {
    const backup = {
      format: 'alphacn-local-backup',
      version: 1,
      createdAt: new Date().toISOString(),
      data: {
        savedComponents: [...saved],
        skills,
        submissions,
        prompt,
        theme,
      },
    };
    downloadJSON(`alphacn-backup-${backup.createdAt.slice(0, 10)}.json`, backup);
    setBackupStatus({ message: 'Backup downloaded. Store the file somewhere safe.', state: 'success' });
    showToast('Backup exported');
  }

  async function importBackup(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    try {
      if (file.size > 1_000_000) throw new Error('Choose an AlphaCN backup smaller than 1 MB.');
      const backup = JSON.parse(await file.text());
      const next = mergeBackupData(backup, {
        savedComponents: [...saved],
        skills,
        submissions,
        prompt,
        theme,
      }, new Set(catalogItems.map((component) => component.id)));

      if (session?.access_token) {
        const token = session.access_token;
        await Promise.all(next.savedComponents.map((id) => apiRequest(`/api/favorites/${encodeURIComponent(id)}`, { token, method: 'PUT' })));
        await Promise.all(next.skills.map((skill) => apiRequest('/api/skills', { token, method: 'PUT', body: skill })));
        const existingIdeaKeys = new Set(submissions.map((item) => `${item.name.toLowerCase()}|${item.url.toLowerCase()}`));
        const existingIdeaIds = new Set(submissions.map((item) => item.id).filter(Boolean));
        for (const idea of next.submissions) {
          const key = `${idea.name.toLowerCase()}|${idea.url.toLowerCase()}`;
          if (existingIdeaIds.has(idea.id) || existingIdeaKeys.has(key)) continue;
          await apiRequest('/api/ideas', { token, method: 'POST', body: { name: idea.name, url: idea.url } });
          existingIdeaKeys.add(key);
        }
        const [favoriteResult, skillResult, ideaResult] = await Promise.all([
          apiRequest('/api/favorites', { token }),
          apiRequest('/api/skills', { token }),
          apiRequest('/api/ideas', { token }),
        ]);
        setSaved(new Set(favoriteResult.favorites || []));
        setSkills(skillResult.skills || []);
        setSubmissions(ideaResult.ideas || []);
        setPrompt(next.prompt);
        setTheme(next.theme);
        try {
          persistBackupData(window.localStorage, {
            ...next,
            savedComponents: favoriteResult.favorites || [],
            skills: skillResult.skills || [],
            submissions: ideaResult.ideas || [],
          });
        } catch {
          // Cloud data is already imported; browser storage is only a convenience copy.
        }
        setBackupStatus({ message: 'Backup merged into your account. Existing cloud records were kept.', state: 'success' });
      } else {
        persistBackupData(window.localStorage, next);
        setSaved(new Set(next.savedComponents));
        setSkills(next.skills);
        setSubmissions(next.submissions);
        setPrompt(next.prompt);
        setTheme(next.theme);
        setBackupStatus({ message: 'Backup imported and merged with this browser’s data.', state: 'success' });
      }
      showToast('Backup imported');
    } catch (error) {
      setBackupStatus({ message: error.message || 'Could not import this backup. Choose a valid AlphaCN backup and try again.', state: 'error' });
    } finally {
      input.value = '';
    }
  }

  function resetFilters() {
    setCategory('All');
    setActiveTab('Recommended');
    setSortOrder('Recommended');
    setQuery('');
    setVisibleLimit(12);
    setSortOpen(false);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="AlphaCN home"><span className="brand-mark"><Icon name="grid" /></span><span>AlphaCN</span></a>
        <nav className="top-nav" aria-label="Main navigation">
          <a className={activeNav === 'components' ? 'active' : ''} href="#catalog" aria-current={activeNav === 'components' ? 'page' : undefined} onClick={() => { setActiveNav('components'); changeCategory('All'); }}>Components</a>
          <a className={activeNav === 'skills' ? 'active' : ''} href="#skill-lab" aria-current={activeNav === 'skills' ? 'page' : undefined} onClick={() => setActiveNav('skills')}>Skill Studio</a>
          <a className={activeNav === 'about' ? 'active' : ''} href="#about" aria-current={activeNav === 'about' ? 'page' : undefined} onClick={() => setActiveNav('about')}>About</a>
        </nav>
        <div className="top-actions">
          <button className="icon-button" type="button" onClick={changeTheme} aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`} title="Toggle theme"><Icon name={isDark ? 'sun' : 'moon'} /></button>
          <button className="button account-button" type="button" onClick={(event) => openAccount(event.currentTarget)} aria-label={session?.user?.email ? `Account for ${session.user.email}` : 'Sign in to AlphaCN'} title={session?.user?.email || 'Account'}>
            <Icon name="user" /><span className="account-label">{session?.user?.email || (backendStatus === 'loading' ? 'Loading…' : 'Sign in')}</span>
          </button>
          <span className="top-separator" aria-hidden="true" />
          <button className="button dark" id="submitButton" type="button" onClick={(event) => openSubmission(event.currentTarget)} aria-label="Add a component idea"><span className="add-mark" aria-hidden="true">+</span><span className="submit-label">Add a component</span></button>
        </div>
      </header>

      <main id="top" className="page">
        <section className="hero" aria-labelledby="page-title">
          <div className="hero-copy">
            <div className="eyebrow"><Icon name="spark" className="icon spark" />A catalog and workspace for coding agents</div>
            <h1 id="page-title">Find your next useful UI pattern.</h1>
            <p>Explore a shared catalog, keep component ideas and reusable skills in one account, and pick up your work from another device.</p>
            <div className="hero-meta" aria-label="Product details"><span>{catalogItems.length} catalog previews</span><span>{session ? 'Synced to your account' : 'Browser-only until sign in'}</span><span>Portable SKILL.md files</span></div>
          </div>
          <div className="hero-actions"><a className="button dark" href="#catalog"><Icon name="list" />Explore components</a><a className="button" href="#skill-lab"><Icon name="spark" />Open Skill Studio</a></div>
        </section>
        {backendMessage ? <p className="cloud-status" data-state={session ? 'error' : ''} role="status">{backendMessage}</p> : null}
        {session && accountLoading ? <p className="cloud-status" role="status">Loading your shared workspace…</p> : null}

        <div className="market-layout" id="catalog">
          <aside className="sidebar" aria-label="Marketplace categories">
            <p className="side-heading">Browse</p>
            <div className="side-list">
              {CATEGORY_FILTERS.slice(0, 4).map((filter) => <CategoryButton key={filter.name} filter={filter} active={category === filter.name} count={filter.name === 'All' ? catalogItems.length : filter.name === 'Saved' ? saved.size : null} onClick={() => changeCategory(filter.name)} />)}
            </div>
            <p className="side-heading">Categories</p>
            <div className="side-list categories">
              {CATEGORY_FILTERS.slice(4).map((filter) => <CategoryButton key={filter.name} filter={filter} active={category === filter.name} onClick={() => changeCategory(filter.name)} />)}
            </div>
            <div className="side-promo"><span className="promo-icon"><Icon name="spark" /></span><strong>A catalog in progress</strong><p>These sample listings preview how community components can be shared.</p><a href="#catalog" className="text-link">Browse listings <Icon name="arrow" /></a></div>
          </aside>

          <section className="catalog" aria-label="Components">
            <div className="catalog-heading"><h2>Component catalog</h2><p>Browse the shared catalog, then save patterns to your personal favorites.</p></div>
            {catalogError ? <p className="cloud-status" data-state="error" role="status">{catalogError}</p> : null}
            <div className="catalog-top">
              <div className="tabs" role="group" aria-label="Filter components">
                {['Recommended', 'Latest', 'Popular'].map((tab) => <button key={tab} className={`tab${activeTab === tab ? ' active' : ''}`} type="button" aria-pressed={activeTab === tab} onClick={() => { setActiveTab(tab); setSortOrder('Recommended'); setVisibleLimit(12); }}>{tab}</button>)}
              </div>
              <div className="catalog-tools">
                <label className="search-box"><Icon name="search" /><input ref={searchRef} type="search" aria-label="Search components" placeholder="Search components..." value={query} onChange={(event) => { setQuery(event.target.value); setVisibleLimit(12); }} /><kbd className="key">/</kbd></label>
                <div className="sort-wrap" ref={sortWrapRef}>
                  <button className="select-button" type="button" aria-haspopup="true" aria-expanded={sortOpen} onClick={() => setSortOpen((open) => !open)}><Icon name="sliders" /><span>{sortOrder === 'Recommended' ? 'Sort by' : sortOrder}</span><Icon name="chevron" /></button>
                  <div className={`sort-menu${sortOpen ? ' open' : ''}`} role="group" aria-label="Sort order" hidden={!sortOpen}>
                    {['Recommended', 'Most loved', 'Recently added'].map((order) => <button key={order} className={`sort-option${sortOrder === order ? ' active' : ''}`} type="button" aria-pressed={sortOrder === order} onClick={() => { setSortOrder(order); setSortOpen(false); }}>{order}</button>)}
                  </div>
                </div>
              </div>
            </div>
            <div className="result-summary"><span>Showing <strong>{visibleItems.length}</strong> {visibleItems.length === 1 ? 'component' : 'components'}</span><span>{backendStatus === 'ready' && !catalogError ? 'Shared catalog' : 'Sample catalog'}</span></div>
            {visibleItems.length ? <div className="component-grid" aria-live="polite">{visibleItems.map((component) => <ComponentCard key={component.id} component={component} isSaved={saved.has(component.id)} onToggleSave={toggleSaved} onOpen={openDetail} />)}</div> : <div className="empty-state"><span className="promo-icon"><Icon name="search" /></span><strong>No components found</strong><p>Try a different search or reset your filters.</p><button className="button small" type="button" onClick={resetFilters}>Reset filters</button></div>}
            <div className="catalog-footer">{visibleItems.length < matchingItems.length ? <button className="button load-more" type="button" onClick={() => setVisibleLimit((limit) => limit + 6)}>Load more components</button> : null}</div>
            <p className="footer-note" id="about">Catalog entries and engagement counts are illustrative; component source is not available yet. {session ? 'Your favorites are saved to your account.' : 'Sign in to sync favorites across devices; without an account, they stay in this browser.'}</p>
          </section>
        </div>

        <section className="skill-studio" id="skill-lab" aria-labelledby="skill-heading">
          <div className="skill-intro"><div><div className="eyebrow"><Icon name="spark" className="icon spark" />AlphaCN Skill Studio</div><h2 id="skill-heading">Turn repeatable work into a reusable skill.</h2><p>Describe a workflow, create a portable <code>SKILL.md</code>, then save it to your account or keep it in this browser.</p></div><span className="skill-format">For SKILL.md-compatible agents</span></div>
          <div className="skill-layout">
            <section className="skill-builder" aria-label="Local and AI skill builder">
              <label className="field-label" htmlFor="skillPrompt">What should your coding agent do?</label>
              <textarea id="skillPrompt" rows="5" maxLength="3000" placeholder="Example: Review React pull requests for accessibility. Check keyboard support, labels, focus states, and contrast, then report actionable findings." value={prompt} onChange={(event) => { setPrompt(event.target.value); saveLocalValue(PROMPT_STORAGE_KEY, event.target.value); }} />
              <div className="prompt-examples"><span>Try:</span>{PROMPT_EXAMPLES.map(([label, example]) => <button key={label} type="button" className="prompt-chip" onClick={() => { setPrompt(example); saveLocalValue(PROMPT_STORAGE_KEY, example); setSkillStatus({ message: 'Example prompt loaded. Edit it to fit your workflow.', state: '' }); }}>{label}</button>)}</div>
              <div className="skill-form-actions"><span className="skill-privacy">Local drafts stay here. AI generation sends your prompt to the configured service; sign in is required.</span><button className="button dark" type="button" onClick={generateLocalDraft}>Create local draft</button><button className="button skill-ai-button" type="button" onClick={generateAiDraft} disabled={generating} aria-busy={generating}><Icon name="spark" />{generating ? 'Generating…' : 'Generate with AI'}</button></div>
              <p className="skill-status" data-state={skillStatus.state} role="status" aria-live="polite">{skillStatus.message}</p>
              {session ? <div className="analysis-activity" data-state={analysisConnection} role="status"><span className="analysis-indicator" aria-hidden="true" />{analysisConnection === 'connected' ? 'Live analysis updates connected' : analysisConnection === 'connecting' ? 'Connecting to live updates' : 'Live updates reconnecting'}{analysisJobs[0] ? <span>{analysisJobs[0].message}</span> : null}</div> : null}
            </section>
            <section className="skill-result" aria-label="Generated skill editor">
              <div className="skill-result-head"><div><strong>SKILL.md</strong><span>{draftMeta}</span></div><span className="draft-badge">{draftBadge}</span></div>
              <textarea value={markdown} onChange={(event) => { setMarkdown(event.target.value); setDraftBadge('UNSAVED'); setDraftMeta('Edits are kept in this draft until you save.'); }} rows="18" aria-label="Edit generated SKILL.md" spellCheck="false" placeholder="Your SKILL.md content will appear here. Edit it before saving or downloading." />
              <div className="skill-result-actions"><button className="button small" type="button" disabled={!markdown.trim() || Boolean(session && accountLoading)} onClick={saveSkill}>{session ? 'Save to account' : 'Save on this device'}</button><button className="button dark small" type="button" disabled={!markdown.trim()} onClick={() => { const blob = new Blob([`${markdown.trim()}\n`], { type: 'text/markdown;charset=utf-8' }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = safeSkillFilename(markdown); document.body.append(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 0); setSkillStatus({ message: 'SKILL.md downloaded.', state: 'success' }); }}>Download SKILL.md</button></div>
              <div className="saved-skills" aria-live="polite"><span className="saved-skills-label">{session ? 'Saved to your account' : 'Saved on this device'}</span><div className="saved-skill-list">{skills.length ? skills.map((skill) => <div className="saved-skill-item" key={skill.id}><button className="saved-skill-open" type="button" onClick={() => loadSkill(skill)}>{skill.name}</button><button className="saved-skill-delete" type="button" aria-label={`Delete ${skill.name}`} onClick={() => deleteSkill(skill.id)}>Delete</button></div>) : <p className="saved-empty">No saved skills yet. Create a draft to get started.</p>}</div></div>
            </section>
          </div>
          <section className="local-data-tools" aria-labelledby="backup-heading"><div><strong id="backup-heading">Keep a copy of your work</strong><p>Export or restore favorites, skills, ideas, prompts, and preferences. Imports merge with your current workspace.</p></div><div className="local-data-actions"><button className="button small" type="button" onClick={exportBackup}>Export backup</button><button className="button small" type="button" onClick={() => importInputRef.current?.click()}>Import backup</button><input ref={importInputRef} type="file" accept="application/json,.json" hidden onChange={importBackup} /></div><p className="backup-status" data-state={backupStatus.state} role="status" aria-live="polite">{backupStatus.message}</p></section>
          <p className="skill-storage-note">{session ? 'Favorites, skills, and ideas sync to your account. Prompts and theme preferences stay in this browser.' : 'Sign in to sync favorites, skills, and ideas across devices. Until then, saved work stays in this browser; keep an exported backup.'}</p>
        </section>
      </main>

      {dialogType === 'account' ? <Dialog
        title={accountMode === 'account' ? 'Your account' : accountMode === 'sign-up' ? 'Create an account' : accountMode === 'forgot' ? 'Reset your password' : accountMode === 'update-password' ? 'Choose a new password' : 'Sign in'}
        subtitle={backendStatus === 'ready' ? 'Your personal AlphaCN workspace' : 'Account services are not available yet'}
        closeRef={dialogCloseRef}
        onClose={closeDialog}
        onKeyDown={handleDialogKeyDown}
      >
        <div className="dialog-body">
          {backendStatus === 'loading' ? <p className="account-copy" role="status">Checking account services…</p> : backendStatus !== 'ready' ? <>
            <p className="account-copy">Browsing and local drafts work without an account. To enable shared accounts, configure Supabase and apply the database migration.</p>
            <p className="cloud-status" data-state={backendStatus === 'error' ? 'error' : ''}>{backendStatus === 'error' ? backendMessage : 'Set SUPABASE_URL and SUPABASE_ANON_KEY on the server, then run supabase/migrations/001_initial_schema.sql in your Supabase project.'}</p>
          </> : accountLoading && accountMode !== 'update-password' ? <p className="account-copy" role="status">Loading your shared workspace…</p> : session && accountMode !== 'update-password' ? <>
            <p className="account-copy">Signed in as <strong>{session.user.email}</strong>. Your favorites, saved skills, and ideas are shared across your devices.</p>
            <div className="analysis-activity" data-state={analysisConnection}><span className="analysis-indicator" aria-hidden="true" />Live analysis updates: {analysisConnection}</div>
            <div className="submission-actions"><button className="button dark" type="button" onClick={signOut} disabled={authBusy}>{authBusy ? 'Signing out…' : 'Sign out'}</button></div>
          </> : <>
            <p className="account-copy">{accountMode === 'sign-up' ? 'Create an account to sync your personal workspace.' : accountMode === 'forgot' ? 'Enter your account email and we’ll send a reset link if it matches an account.' : accountMode === 'update-password' ? 'Choose a strong password you have not used elsewhere.' : 'Sign in to sync favorites, skills, and ideas across devices.'}</p>
            <form className="account-form" onSubmit={handleAccountSubmit}>
              {accountMode !== 'update-password' ? <label className="field-label">Email<input name="email" type="email" autoComplete="email" required maxLength="254" /></label> : null}
              {accountMode === 'sign-in' || accountMode === 'sign-up' ? <label className="field-label">Password<input name="password" type="password" autoComplete={accountMode === 'sign-up' ? 'new-password' : 'current-password'} required minLength="8" /></label> : null}
              {accountMode === 'update-password' ? <label className="field-label">New password<input name="newPassword" type="password" autoComplete="new-password" required minLength="8" /></label> : null}
              {accountError ? <p className="account-error" role="alert">{accountError}</p> : null}
              {accountNotice ? <p className="account-notice" role="status">{accountNotice}</p> : null}
              <div className="submission-actions"><button className="button dark" type="submit" disabled={authBusy}>{authBusy ? 'Working…' : accountMode === 'sign-up' ? 'Create account' : accountMode === 'forgot' ? 'Send reset link' : accountMode === 'update-password' ? 'Update password' : 'Sign in'}</button></div>
            </form>
            {accountMode === 'sign-in' ? <div className="account-links"><button className="text-link" type="button" onClick={() => { setAccountMode('sign-up'); setAccountError(''); setAccountNotice(''); }}>Create an account</button><button className="text-link" type="button" onClick={() => { setAccountMode('forgot'); setAccountError(''); setAccountNotice(''); }}>Forgot password?</button></div> : accountMode !== 'update-password' ? <div className="account-links"><button className="text-link" type="button" onClick={() => { setAccountMode('sign-in'); setAccountError(''); setAccountNotice(''); }}>Back to sign in</button></div> : null}
          </>}
        </div>
      </Dialog> : null}

      {dialogType === 'detail' && selectedComponent ? <Dialog title={selectedComponent.name} subtitle={`${selectedComponent.category} component · by ${selectedComponent.author}`} closeRef={dialogCloseRef} onClose={closeDialog} onKeyDown={handleDialogKeyDown}><div className="dialog-body"><div className="dialog-preview"><ComponentPreview type={selectedComponent.type} /></div><div className="dialog-section-title">Availability</div><p className="availability-note">This is an illustrative preview. Component source and install links are not published yet.</p><div className="dialog-foot"><span>Illustrative stats · {formatCount(selectedComponent.downloads)} installs · {formatCount(selectedComponent.likes)} likes</span><button className="button dark small" type="button" aria-pressed={saved.has(selectedComponent.id)} onClick={() => toggleSaved(selectedComponent.id)}><Icon name="bookmark" />{saved.has(selectedComponent.id) ? 'Saved' : 'Save component'}</button></div></div></Dialog> : null}

      {dialogType === 'submission' ? <Dialog title="Add a component idea" subtitle={session ? 'Save it to your account for review later.' : 'Save it in this browser, or sign in to sync it.'} closeRef={dialogCloseRef} onClose={closeDialog} onKeyDown={handleDialogKeyDown}><div className="dialog-body"><p className="submission-disclaimer">Ideas are private to your account and are not published or submitted to anyone.</p><form id="submissionForm" onSubmit={handleSubmission} noValidate>
        <label className="field-label" htmlFor="submissionName">Component name</label><input ref={submissionNameRef} id="submissionName" type="text" autoComplete="name" required minLength="2" maxLength="80" placeholder="e.g. Responsive command menu" value={submissionName} aria-invalid={submissionError ? 'true' : undefined} aria-describedby={submissionError ? 'submissionError' : undefined} onChange={(event) => { setSubmissionName(event.target.value); setSubmissionError(''); }} />
        <label className="field-label" htmlFor="submissionUrl">Repository URL</label><input id="submissionUrl" type="url" autoComplete="url" inputMode="url" maxLength="2048" required placeholder="https://github.com/you/component" value={submissionUrl} aria-invalid={submissionError && submissionError.includes('URL') ? 'true' : undefined} aria-describedby={submissionError && submissionError.includes('URL') ? 'submissionError' : undefined} onChange={(event) => { setSubmissionUrl(event.target.value); setSubmissionError(''); }} />
        {submissionError ? <p className="field-error" id="submissionError" role="alert">{submissionError}</p> : null}
        <div className="submission-actions"><button className="button dark" type="submit" disabled={submissionBusy}>{submissionBusy ? 'Saving…' : session ? 'Save idea to account' : 'Save idea in browser'}</button></div>
      </form>
      {submissions.length ? <div className="submission-queue"><div className="queue-head"><strong>{submissions.length} saved idea{submissions.length === 1 ? '' : 's'}</strong><button className="text-link" type="button" onClick={exportSubmissions}>Export JSON</button></div><div className="submission-list">{submissions.map((item) => <div className="submission-item" key={item.id || `${item.url}|${item.name}|${item.createdAt}`}><div className="idea-row"><div><strong>{item.name}</strong><br /><a href={item.url} target="_blank" rel="noopener noreferrer">Open repository ↗</a></div><button className="idea-delete" type="button" onClick={() => deleteSubmission(item)} aria-label={`Delete ${item.name}`}>Delete</button></div></div>)}</div></div> : null}
      </div></Dialog> : null}

      {toastMessage ? <div className="toast show" role="status" aria-live="polite">{toastMessage}</div> : null}
    </div>
  );
}

function CategoryButton({ filter, active, count, onClick }) {
  return <button className={`side-link${active ? ' selected' : ''}`} type="button" aria-pressed={active} onClick={onClick}><Icon name={filter.icon} />{filter.label}{count !== null && count !== undefined ? <span className="side-count">{count}</span> : null}</button>;
}
