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
  bot: <><rect x="4" y="8" width="16" height="12" rx="3" /><path d="M12 8V4M9 14h.01M15 14h.01M9 18h6" /></>,
  megaphone: <><path d="M4 10v4a1 1 0 0 0 1 1h2l7 4V5L7 9H5a1 1 0 0 0-1 1Z" /><path d="M18 9a4 4 0 0 1 0 6" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></>,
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
  metrics: <div className="mini-metrics">{[['Active users', '8,942', '↗ 6.4%', 'up'], ['Conversion', '3.8%', '↗ 0.9%', 'up'], ['Churn', '1.2%', '↘ 0.3%', 'down']].map(([label, value, delta, trend]) => <MiniPanel key={label}><small>{label}</small><strong>{value}</strong><span className={trend === 'up' ? 'mini-positive' : 'mini-negative'}>{delta}</span></MiniPanel>)}</div>,
  chat: <MiniPanel className="mini-chat"><div className="mini-chat-head"><span className="mini-avatar">AC</span><div><b>Support assistant</b><small>Online · replies in seconds</small></div></div><p className="mini-bubble mini-bubble-in">How do I export a backup?</p><p className="mini-bubble mini-bubble-out">Settings → Backup → Export backup</p><div className="mini-chat-input"><span>Write a reply…</span><b>↑</b></div></MiniPanel>,
  agent: <MiniPanel className="mini-agent"><div className="mini-agent-head"><b>Agent run</b><span>2 of 4 steps</span></div>{[['Read repository', 'done'], ['Check accessibility', 'done'], ['Draft review notes', 'active'], ['Post summary', 'idle']].map(([label, step]) => <div className="mini-agent-step" data-step={step} key={label}><i>{step === 'done' ? '✓' : step === 'active' ? '●' : '○'}</i><span>{label}</span><small>{step === 'active' ? 'working' : step === 'done' ? 'done' : ''}</small></div>)}</MiniPanel>,
  composer: <MiniPanel className="mini-composer"><div className="mini-composer-box"><span>Ask anything about this repository…</span></div><div className="mini-composer-bar">{['Explain', 'Review', 'Test'].map((chip) => <span key={chip}>{chip}</span>)}<b>Sonnet 4.5 ↑</b></div></MiniPanel>,
  models: <MiniPanel className="mini-models"><div className="mini-models-head"><b>Choose a model</b><small>3 available</small></div>{[['Sonnet 4.5', 'Balanced speed and depth', 'Fast', true], ['Opus 4.1', 'Deepest reasoning', 'Slow', false], ['Haiku 3.5', 'Quick drafts', 'Instant', false]].map(([name, note, badge, selected]) => <div className="mini-model" data-selected={selected ? 'true' : undefined} key={name}><i /><div><b>{name}</b><small>{note}</small></div><span>{badge}</span></div>)}</MiniPanel>,
  prompts: <div className="mini-prompts">{[['Review a diff', 'Accessibility'], ['Write a migration', 'Database'], ['Triage bugs', 'Support'], ['Draft release notes', 'Release']].map(([title, tag]) => <MiniPanel key={title}><b>{title}</b><small>{tag}</small><span>Use</span></MiniPanel>)}</div>,
  settings: <MiniPanel className="mini-settings"><b>Preferences</b>{[['Email notifications', true], ['Weekly digest', true], ['Beta features', false]].map(([label, on]) => <div className="mini-setting-row" key={label}><span>{label}</span><i data-on={on ? 'true' : undefined} /></div>)}</MiniPanel>,
  usage: <MiniPanel className="mini-usage"><b>Plan usage</b>{[['Seats', '6 of 10', 60], ['Storage', '18.4 of 50 GB', 36], ['API calls', '92k of 100k', 92]].map(([label, note, value]) => <div className="mini-usage-row" key={label}><span>{label}<small>{note}</small></span><div className="mini-progress"><i style={{ width: `${value}%` }} /></div></div>)}</MiniPanel>,
  integrations: <div className="mini-integrations">{[['GitHub', 'Connected'], ['Linear', 'Connect'], ['Slack', 'Connected'], ['Notion', 'Connect']].map(([name, state]) => <MiniPanel key={name}><span className="mini-integration-mark">{name[0]}</span><div><b>{name}</b><small>{state === 'Connected' ? 'Syncing this workspace' : 'Available to connect'}</small></div><strong data-linked={state === 'Connected' ? 'true' : undefined}>{state}</strong></MiniPanel>)}</div>,
  security: <MiniPanel className="mini-security"><div className="mini-security-head"><b>Security</b><span className="mini-status-success">✓</span></div>{[['Two-factor authentication', 'Authenticator app'], ['Active sessions', '2 devices'], ['Recovery codes', '8 unused']].map(([label, note]) => <div className="mini-security-row" key={label}><div><b>{label}</b><small>{note}</small></div><span>Manage</span></div>)}</MiniPanel>,
  billing: <MiniPanel className="mini-billing"><div className="mini-billing-head"><div><small>Current plan</small><b>Team · $24/mo</b></div><span className="mini-pill">Active</span></div><div className="mini-billing-card"><small>Visa ending 4242</small><span>Expires 08/28</span></div><div className="mini-billing-foot"><span>Next invoice · Oct 1</span><b>$24.00</b></div></MiniPanel>,
  invoice: <MiniPanel className="mini-invoice"><div className="mini-invoice-head"><b>Invoice #1042</b><span>Paid</span></div>{[['Design system audit', '$1,200'], ['Component library', '$860'], ['Support retainer', '$240']].map(([label, amount]) => <div className="mini-invoice-row" key={label}><span>{label}</span><b>{amount}</b></div>)}<div className="mini-invoice-total"><span>Total due</span><b>$2,300</b></div></MiniPanel>,
  cart: <MiniPanel className="mini-cart"><div className="mini-cart-head"><b>Your cart</b><span>3 items</span></div>{[['Command menu', '$32'], ['Data table', '$28'], ['Checkout form', '$24']].map(([label, price]) => <div className="mini-cart-row" key={label}><span className="mini-thumb" /><span>{label}</span><b>{price}</b></div>)}<div className="mini-cart-total"><span>Subtotal</span><b>$84.00</b></div><span className="mini-submit">Checkout</span></MiniPanel>,
  reviews: <MiniPanel className="mini-reviews"><div className="mini-reviews-head"><b>4.8</b><span>★★★★★</span><small>128 reviews</small></div>{[['Alex R.', 'Ships fast and stays tidy.'], ['Jamie L.', 'Exactly what our team needed.']].map(([name, note]) => <div className="mini-review" key={name}><span className="mini-avatar">{name.slice(0, 2).toUpperCase()}</span><div><b>{name}</b><small>{note}</small></div><i>★★★★★</i></div>)}</MiniPanel>,
  landing: <div className="mini-landing"><span className="mini-pill">Now in beta</span><b>Ship interfaces that feel finished.</b><small>Components, previews, and skills in one place.</small><div><span className="mini-submit">Start free</span><span className="mini-outline-button">See the catalog</span></div></div>,
  newsletter: <MiniPanel className="mini-newsletter"><b>One useful pattern, every Tuesday.</b><small>Short notes on interface craft. No noise.</small><div className="mini-newsletter-field"><span>you@studio.com</span><b>Subscribe</b></div></MiniPanel>,
  quote: <MiniPanel className="mini-quote"><span>“</span><p>We replaced three internal pages with two components from this catalog.</p><div><span className="mini-avatar">MK</span><div><b>Morgan K.</b><small>Design lead, Northwind</small></div></div></MiniPanel>,
  faq: <MiniPanel className="mini-faq"><b>Frequently asked</b>{[['Do downloads include source?', true], ['Can I use these commercially?', false], ['How does syncing work?', false]].map(([question, open]) => <div className="mini-faq-row" key={question}><span>{question}</span><i>{open ? '−' : '+'}</i>{open ? <small>Previews ship as standalone HTML snapshots; source is not included.</small> : null}</div>)}</MiniPanel>,
  carousel: <div className="mini-carousel"><div className="mini-carousel-track">{[['Gallery', '01'], ['Pricing', '02'], ['Overview', '03']].map(([label, index]) => <MiniPanel key={label}><span className="mini-thumb" /><b>{label}</b><small>Slide {index}</small></MiniPanel>)}</div><div className="mini-carousel-bar"><span>←</span><span>→</span><i data-active="true" /><i /><i /></div></div>,
  footer: <div className="mini-footer"><b>AlphaCN</b><div>{[['Product', ['Catalog', 'Marketplace']], ['Company', ['About', 'Careers']], ['Legal', ['Privacy', 'Terms']]].map(([title, links]) => <div key={title}><small>{title}</small>{links.map((link) => <span key={link}>{link}</span>)}</div>)}</div><small>© 2026 AlphaCN · Illustrative preview</small></div>,
  wizard: <MiniPanel className="mini-wizard"><div className="mini-wizard-steps">{[1, 2, 3].map((step) => <i data-done={step <= 2 ? 'true' : undefined} key={step} />)}</div><b>Add a workspace</b><small>Step 2 of 3 · Members</small><div className="mini-fields"><span>Name</span><span>Role</span></div><div className="mini-wizard-actions"><span>Back</span><b>Continue</b></div></MiniPanel>,
  verify: <MiniPanel className="mini-verify"><b>Enter the code</b><small>We sent a 6-digit code to jamie@example.com.</small><div className="mini-otp">{['4', '8', '2', '1'].map((digit, index) => <span data-focus={index === 3 ? 'true' : undefined} key={index}>{digit}</span>)}</div><div className="mini-submit">Verify</div><small className="mini-center">Resend code in 0:24</small></MiniPanel>,
  date: <MiniPanel className="mini-date"><div className="mini-date-head"><span>Last 30 days</span><small>Sep 2 – Oct 1</small></div><div className="mini-date-presets">{['7d', '30d', '90d', 'YTD'].map((preset) => <span data-active={preset === '30d' ? 'true' : undefined} key={preset}>{preset}</span>)}</div><div className="mini-date-foot"><span>Custom range</span><b>Apply</b></div></MiniPanel>,
  signup: <MiniPanel className="mini-signup"><b>Create your account</b><div className="mini-social">{['Google', 'GitHub'].map((provider) => <span key={provider}>{provider}</span>)}</div><small className="mini-center">or</small><div className="mini-input">you@studio.com</div><div className="mini-submit">Create account</div></MiniPanel>,
  tabs: <MiniPanel className="mini-tabs"><div>{['Overview', 'Activity', 'Settings'].map((tab, index) => <span data-active={index === 0 ? 'true' : undefined} key={tab}>{tab}</span>)}</div><b>Overview</b><small>Tab bar with an ink underline for the current panel.</small></MiniPanel>,
  stepper: <MiniPanel className="mini-stepper">{['Cart', 'Shipping', 'Payment', 'Review'].map((step, index) => <div data-state={index < 2 ? 'done' : index === 2 ? 'current' : 'idle'} key={step}><i>{index < 2 ? '✓' : index + 1}</i><span>{step}</span></div>)}</MiniPanel>,
  search: <MiniPanel className="mini-search"><div className="mini-search-field">⌕ <span>data table</span><kbd>⏎</kbd></div><small>4 results</small>{[['Data table', 'Data display'], ['Table filters', 'Data display'], ['Row actions', 'Data display']].map(([name, where]) => <div className="mini-search-row" key={name}><b>{name}</b><small>{where}</small></div>)}</MiniPanel>,
  inbox: <MiniPanel className="mini-inbox">{[['Olivia Martin', 'Contract renewal', '2 min', true], ['Jackson Lee', 'Design review notes', '1 hr', false], ['Isabella Nguyen', 'Invoice question', '3 hr', false]].map(([name, subject, time, unread]) => <div className="mini-inbox-row" data-unread={unread ? 'true' : undefined} key={name}><span className="mini-avatar">{name.split(' ').map((part) => part[0]).join('')}</span><div><b>{name}</b><small>{subject}</small></div><span>{time}</span></div>)}</MiniPanel>,
  timeline: <div className="mini-timeline">{[['Version 2.4 released', 'Today · 09:12'], ['Accessibility review passed', 'Yesterday'], ['Design tokens synced', 'Monday']].map(([label, when]) => <div key={label}><i /><div><b>{label}</b><small>{when}</small></div></div>)}</div>,
  code: <MiniPanel className="mini-code"><div className="mini-code-head"><span>button.jsx</span><small>Copy</small></div><pre>{`export function Button({
  children, ...props
}) {
  return (
    <button {...props}>
      {children}
    </button>
  );
}`}</pre></MiniPanel>,
  palette: <MiniPanel className="mini-palette"><b>Ink and paper</b><div className="mini-swatches">{[['#111613', 'Ink'], ['#454d48', 'Graphite'], ['#d8dcd5', 'Rule'], ['#f3f4f1', 'Paper'], ['#2b3ed4', 'Accent']].map(([hex, label]) => <span key={hex} style={{ background: hex }} title={label} />)}</div><small>5 tokens · light and dark</small></MiniPanel>,
  type: <MiniPanel className="mini-type"><div><b className="mini-type-display">Display</b><small>Archivo 600 · 56/52</small></div><div><b className="mini-type-heading">Heading</b><small>Archivo 600 · 32/34</small></div><div><b className="mini-type-body">Body copy for longer runs of text.</b><small>Archivo 400 · 15/24</small></div></MiniPanel>,
  notifications: <MiniPanel className="mini-notifications"><div className="mini-notifications-head"><b>Notifications</b><span>Mark all read</span></div>{[['Morgan invited you', 'Workspace · 2 min', true], ['Build finished', 'CI · 40 min', false]].map(([label, note, unread]) => <div className="mini-notification-row" data-unread={unread ? 'true' : undefined} key={label}><i /><div><b>{label}</b><small>{note}</small></div></div>)}</MiniPanel>,
  comments: <MiniPanel className="mini-comments"><b>3 comments</b>{[['AL', 'Alex Rivera', 'The focus ring needs more contrast.'], ['MK', 'Morgan Kim', 'Agreed — switched it to ink.']].map(([initials, name, note]) => <div className="mini-comment" key={name}><span className="mini-avatar">{initials}</span><div><b>{name}</b><small>{note}</small></div></div>)}<div className="mini-comment-box"><span>Write a comment…</span><b>Post</b></div></MiniPanel>,
  fields: <MiniPanel className="mini-fields-card"><b>Project details</b><label>Name<div className="mini-input">Design system</div></label><label>Owner<div className="mini-input">jamie@example.com</div></label><small>Used in the header and in exported previews.</small><div className="mini-submit">Save changes</div></MiniPanel>,
  drawer: <MiniPanel className="mini-drawer"><div className="mini-drawer-head"><b>Filters</b><span>Esc</span></div>{[['Category', 'Data display'], ['Author', 'Any author'], ['Likes', '100 and up']].map(([label, value]) => <div className="mini-drawer-row" key={label}><small>{label}</small><span>{value}</span></div>)}<div className="mini-drawer-actions"><span>Reset</span><b>Apply filters</b></div></MiniPanel>,
  popover: <MiniPanel className="mini-popover"><div className="mini-popover-row" data-selected="true">Duplicate<span>⌘D</span></div><div className="mini-popover-row">Rename<span>⌘R</span></div><div className="mini-popover-row">Move to…<span>⌘M</span></div><div className="mini-popover-row mini-popover-danger">Delete<span>⌫</span></div></MiniPanel>,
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
