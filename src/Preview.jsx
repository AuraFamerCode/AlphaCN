import React from 'react';

const ICON_CONTENT = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Z" /><path d="m19 14 1.2 2.8L23 18l-2.8 1.1L19 22l-1.1-2.9L15 18l2.9-1.2L19 14Z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
  moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />,
  heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />,
  download: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4m4-5 5 5 5-5m-5 5V3" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  sliders: <><path d="M4 7h16M7 12h10m-7 5h4" /><circle cx="8" cy="7" r="1.5" /><circle cx="15" cy="12" r="1.5" /></>,
  chevron: <path d="m7 10 5 5 5-5" />,
  arrow: <path d="M5 12h14m-7-7 7 7-7 7" />,
  bookmark: <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />,
  flame: <path d="M12 3c1.4 3.3 5.5 4.2 5.5 9a5.5 5.5 0 1 1-11 0c0-2.4 1.4-4.6 3.2-6 .2 2 1.1 3 2.3 3.5.1-2.7-.5-4.6 0-6.5Z" />,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="5" rx="1" /><rect x="13" y="10" width="8" height="11" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8m-8 4h8" /></>,
  panel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>,
  bag: <><path d="M6 7h12l1 14H5L6 7Z" /><path d="M9 7a3 3 0 0 1 6 0" /></>,
  chart: <><path d="M3 3v18h18M8 15v3m5-8v8m5-13v13" /></>,
  list: <><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></>,
  message: <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />,
  window: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M8 9h8m-8 4h8m-8 4h5" /></>,
  palette: <><circle cx="13.5" cy="6.5" r="2.5" /><circle cx="19" cy="12" r="2" /><circle cx="6" cy="12" r="2" /><circle cx="10" cy="18" r="2" /><path d="M12 22a10 10 0 1 1 10-10c0 1.1-.9 2-2 2h-2.2a2 2 0 0 0-1.6 3.2c.4.5.5 1.2.2 1.8A5 5 0 0 1 12 22Z" /></>,
  close: <path d="m18 6-12 12M6 6l12 12" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
};

export function Icon({ name, className = 'icon' }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{ICON_CONTENT[name] || ICON_CONTENT.spark}</svg>;
}

function MiniPanel({ children, className = '' }) {
  return <div className={`mini-panel ${className}`}>{children}</div>;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const CALENDAR_DAYS = Array.from({ length: 35 }, (_, index) => index === 0 ? 31 : index > 30 ? index - 30 : index);
const ACTIVITY = [
  ['JD', 'Jamie updated the dashboard', '2 min ago'],
  ['MK', 'Morgan invited Alex', '1 hour ago'],
  ['AL', 'Alex completed a task', 'Yesterday'],
];

const PREVIEW_CONTENT = {
  bento: <div className="mini-bento"><MiniPanel><small>Total revenue</small><strong>$45,231</strong><span className="mini-positive">↗ 20.1% this month</span></MiniPanel><MiniPanel><small>Subscriptions</small><strong>+2,350</strong><span className="mini-positive">↗ 12.8% this month</span></MiniPanel><MiniPanel className="mini-wide"><b>Overview</b><MiniChart /></MiniPanel></div>,
  command: <MiniPanel className="mini-command"><div className="mini-command-input">⌕ <span>Type a command...</span><kbd>ESC</kbd></div><small>Suggestions</small><div className="mini-selected">⌘ <span>Open project</span><kbd>⌘ P</kbd></div><div className="mini-command-row">◷ <span>View activity</span></div></MiniPanel>,
  signin: <MiniPanel className="mini-signin"><strong>Welcome back</strong><small>Enter your email to sign in to your account.</small><label>Email</label><div className="mini-input">name@example.com</div><div className="mini-submit">Continue with email</div><small className="mini-center">By continuing, you agree to our Terms.</small></MiniPanel>,
  chart: <MiniPanel className="mini-chart-card"><small>Total visitors</small><div><strong>24,812</strong><span className="mini-positive">+12.5%</span></div><MiniChart /><div className="mini-week">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}</div></MiniPanel>,
  sidebar: <MiniPanel className="mini-shell"><nav><b>Acme Inc.</b><span>▦ Dashboard</span><small>◷ Analytics</small><small>⚙ Settings</small></nav><div><strong>Dashboard</strong><small>Welcome back to your workspace.</small><div className="mini-widgets"><i /><i /></div></div></MiniPanel>,
  pricing: <div className="mini-pricing"><MiniPanel><b>Starter</b><strong>$12<small>/mo</small></strong><small>✓ 5 projects<br />✓ Basic analytics</small><span className="mini-outline-button">Get started</span></MiniPanel><div className="mini-pro"><b>Pro <small>Popular</small></b><strong>$24<small>/mo</small></strong><small>✓ Unlimited projects<br />✓ Advanced analytics</small><span>Upgrade</span></div></div>,
  calendar: <MiniPanel className="mini-calendar"><div><strong>September 2025</strong><span>‹ &nbsp;›</span></div><div className="mini-days">{WEEKDAYS.map((day) => <small key={day}>{day}</small>)}{CALENDAR_DAYS.map((day, index) => <span className={index === 18 ? 'is-today' : ''} key={`${day}-${index}`}>{day}</span>)}</div></MiniPanel>,
  kanban: <div className="mini-kanban">{[['To do', 'Design landing page', 'Update dependencies'], ['In progress', 'Build dashboard'], ['Done', 'Set up project']].map(([title, ...cards]) => <div className="mini-kanban-column" key={title}><b>{title}<small>{cards.length}</small></b>{cards.map((card) => <MiniPanel key={card}>{card}<small>◷ &nbsp; Today</small></MiniPanel>)}</div>)}</div>,
  checkout: <div className="mini-checkout"><MiniPanel><b>Shipping details</b><div className="mini-fields">{['First name', 'Last name', 'Address', 'City'].map((field) => <span key={field}>{field}</span>)}</div><div className="mini-submit">Continue to payment</div></MiniPanel><MiniPanel><b>Order summary</b><small>Subtotal <strong>$48.00</strong></small><small>Shipping <strong>$5.00</strong></small><b>Total <strong>$53.00</strong></b></MiniPanel></div>,
  table: <MiniPanel className="mini-table"><b>Recent transactions</b><div className="mini-table-row mini-table-heading"><span>Customer</span><span>Status</span><span>Amount</span></div>{[['Olivia Martin', 'Paid', '$1,999'], ['Jackson Lee', 'Pending', '$39'], ['Isabella Nguyen', 'Paid', '$299']].map((row) => <div className="mini-table-row" key={row[0]}>{row.map((cell) => <span key={cell}>{cell}</span>)}</div>)}</MiniPanel>,
  music: <MiniPanel className="mini-music"><div className="mini-album">♫</div><div><b>Midnight city</b><small>M83 · Hurry Up, We're Dreaming</small><div className="mini-progress"><i /></div><small>1:42 <span>4:03</span></small></div><span>▶</span></MiniPanel>,
  upload: <MiniPanel className="mini-upload"><span>↑</span><b>Drop files here</b><small>or click to browse from your device</small><small>PNG, JPG or PDF · max 10 MB</small></MiniPanel>,
  toast: <div className="mini-toast-stack"><MiniPanel><span className="mini-status-success">✓</span><div><b>Changes saved</b><small>Your settings are up to date.</small></div></MiniPanel><MiniPanel><span className="mini-status-warn">!</span><div><b>Heads up</b><small>Invite link expires in 2 days.</small></div></MiniPanel></div>,
  profile: <MiniPanel className="mini-profile"><div><span className="mini-avatar">JD</span><div><b>Jamie Davis</b><small>jamie@example.com</small></div></div><p>◉ &nbsp;Account settings<br />♙ &nbsp;Team members<br />⚙ &nbsp;Preferences</p><small>↪ &nbsp;Sign out</small></MiniPanel>,
  dialog: <MiniPanel className="mini-dialog"><span>?</span><b>Delete this project?</b><small>This action cannot be undone. The project and its data will be permanently removed.</small><div><span>Cancel</span><strong>Delete project</strong></div></MiniPanel>,
  activity: <MiniPanel className="mini-activity"><b>Recent activity</b>{ACTIVITY.map(([initials, message, time]) => <div key={initials}><span className="mini-avatar">{initials}</span><p><b>{message}</b><small>{time}</small></p></div>)}</MiniPanel>,
  avatars: <div className="mini-avatars"><b>Design team <small>· 8 members</small></b><div>{['JD', 'MK', 'AL', 'SR', '+4'].map((initials) => <span key={initials}>{initials}</span>)}</div><small>Working together on Alpha workspace</small></div>,
  breadcrumb: <MiniPanel className="mini-breadcrumb"><div><span>⌂ Home</span><i>/</i><span>Projects</span><i>/</i><b>Design system</b></div><strong>Design system</strong></MiniPanel>,
  filters: <MiniPanel className="mini-filters"><span>⌕ &nbsp;Search tasks...</span><b>Status⌄</b><b>Assignee⌄</b><strong>+ Filter</strong></MiniPanel>,
  empty: <MiniPanel className="mini-empty"><span>✉</span><b>Your inbox is clear</b><small>When someone reaches out, their message will show up here.</small><strong>Compose a message</strong></MiniPanel>,
};

function MiniChart() {
  return <svg className="mini-chart-line" viewBox="0 0 240 70" aria-hidden="true"><path d="M0 59 24 52 48 57 72 33 96 44 120 22 144 37 168 13 192 30 216 7 240 12" /><path className="mini-chart-fill" d="M0 59 24 52 48 57 72 33 96 44 120 22 144 37 168 13 192 30 216 7 240 12V70H0Z" /></svg>;
}

export function ComponentPreview({ type }) {
  return <div className="mini">{PREVIEW_CONTENT[type] || PREVIEW_CONTENT.bento}</div>;
}

export function formatCount(value) {
  return value >= 1000 ? `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k` : String(value);
}
