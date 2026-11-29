-- Apply this migration in the Supabase SQL Editor before using the shared backend.

create table if not exists public.catalog_components (
  id text primary key,
  name text not null check (char_length(name) between 1 and 120),
  category text not null check (char_length(category) between 1 and 80),
  description text not null check (char_length(description) <= 500),
  author text not null check (char_length(author) <= 120),
  initials text not null check (char_length(initials) between 1 and 8),
  downloads integer not null default 0 check (downloads >= 0),
  likes integer not null default 0 check (likes >= 0),
  updated integer not null default 0,
  kind text,
  type text not null check (char_length(type) between 1 and 80),
  tag text,
  created_at timestamptz not null default now()
);

create table if not exists public.user_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  component_id text not null references public.catalog_components(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, component_id)
);

create table if not exists public.saved_skills (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (char_length(id) between 1 and 120),
  name text not null check (char_length(name) between 1 and 120),
  markdown text not null check (char_length(markdown) between 1 and 120000),
  saved_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.component_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  url text not null check (char_length(url) between 1 and 2048),
  created_at timestamptz not null default now(),
  constraint component_ideas_http_url check (url ~* '^https?://')
);

create unique index if not exists component_ideas_user_name_url_unique
  on public.component_ideas (user_id, lower(name), lower(url));

create table if not exists public.analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_type text not null check (job_type in ('skill_generation')),
  status text not null check (status in ('running', 'completed', 'failed')),
  message text not null check (char_length(message) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists analysis_jobs_user_created_idx
  on public.analysis_jobs (user_id, created_at desc);

alter table public.catalog_components enable row level security;
alter table public.user_favorites enable row level security;
alter table public.saved_skills enable row level security;
alter table public.component_ideas enable row level security;
alter table public.analysis_jobs enable row level security;

drop policy if exists "Catalog is readable by everyone" on public.catalog_components;
create policy "Catalog is readable by everyone"
  on public.catalog_components for select to anon, authenticated using (true);

drop policy if exists "Users manage their own favorites" on public.user_favorites;
create policy "Users manage their own favorites"
  on public.user_favorites for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their own skills" on public.saved_skills;
create policy "Users manage their own skills"
  on public.saved_skills for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their own ideas" on public.component_ideas;
create policy "Users manage their own ideas"
  on public.component_ideas for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their own analysis jobs" on public.analysis_jobs;
create policy "Users manage their own analysis jobs"
  on public.analysis_jobs for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select on public.catalog_components to anon, authenticated;
grant select, insert, update, delete on public.user_favorites to authenticated;
grant select, insert, update, delete on public.saved_skills to authenticated;
grant select, insert, update, delete on public.component_ideas to authenticated;
grant select, insert, update, delete on public.analysis_jobs to authenticated;

insert into public.catalog_components
  (id, name, category, description, author, initials, downloads, likes, updated, kind, type, tag)
values
  ('bento-dashboard', 'Bento dashboard', 'Dashboard', 'A modular dashboard layout with useful widgets.', 'shadcn', 'S', 2840, 218, 12, 'block', 'bento', 'New'),
  ('command-menu', 'Command menu', 'Navigation', 'A keyboard-first command menu for your app.', 'maria.codes', 'M', 1960, 146, 8, null, 'command', null),
  ('sign-in-card', 'Sign in card', 'Forms', 'A simple, welcoming sign-in experience.', 'linear', 'L', 1730, 132, 15, null, 'signin', null),
  ('analytics-chart', 'Analytics overview', 'Data display', 'A clean stats grid with a weekly activity chart.', 'ari.dev', 'A', 1480, 109, 3, null, 'chart', 'New'),
  ('sidebar-shell', 'Sidebar navigation', 'Navigation', 'Responsive app shell with collapsible navigation.', 'shadcn', 'S', 2540, 194, 7, 'block', 'sidebar', null),
  ('pricing-table', 'Pricing comparison', 'Commerce', 'Clear plans with a highlighted popular tier.', 'daniel', 'D', 1290, 98, 23, 'block', 'pricing', null),
  ('calendar-view', 'Calendar view', 'Productivity', 'Monthly calendar with an at-a-glance schedule.', 'emily.dev', 'E', 1060, 86, 4, null, 'calendar', null),
  ('kanban-board', 'Kanban board', 'Productivity', 'A lightweight board for keeping work moving.', 'jules', 'J', 980, 81, 18, 'block', 'kanban', null),
  ('checkout-form', 'Checkout form', 'Commerce', 'A tidy, two-column checkout for your store.', 'maria.codes', 'M', 867, 70, 29, 'block', 'checkout', null),
  ('data-table', 'Data table', 'Data display', 'A flexible table with selection and status.', 'shadcn', 'S', 3110, 237, 6, null, 'table', null),
  ('music-player', 'Music player', 'Dashboard', 'A minimal player with a crisp album preview.', 'ari.dev', 'A', 750, 64, 11, null, 'music', null),
  ('file-upload', 'File upload', 'Forms', 'A drag-and-drop dropzone with file details.', 'daniel', 'D', 680, 53, 19, null, 'upload', null),
  ('toast-stack', 'Toast notifications', 'Feedback', 'A compact notification stack with clear status.', 'riley.dev', 'R', 645, 49, 2, null, 'toast', 'New'),
  ('profile-menu', 'Profile dropdown', 'Navigation', 'Account menu with quick links and sign out.', 'ella.ui', 'E', 590, 46, 5, null, 'profile', null),
  ('confirmation-dialog', 'Confirmation dialog', 'Overlays', 'A focused prompt for important decisions.', 'sam.codes', 'S', 525, 42, 9, null, 'dialog', null),
  ('activity-feed', 'Activity feed', 'Data display', 'A readable timeline for team updates.', 'ari.dev', 'A', 470, 38, 1, null, 'activity', 'New'),
  ('team-avatars', 'Team avatar group', 'Productivity', 'A friendly way to show people on a project.', 'jules', 'J', 420, 34, 13, null, 'avatars', null),
  ('breadcrumb-trail', 'Breadcrumb trail', 'Navigation', 'Compact page context for nested routes.', 'maria.codes', 'M', 385, 31, 16, null, 'breadcrumb', null),
  ('filter-toolbar', 'Filter toolbar', 'Data display', 'Search, status filters, and view controls in one row.', 'daniel', 'D', 330, 27, 10, null, 'filters', null),
  ('empty-inbox', 'Empty inbox state', 'Feedback', 'A helpful first-run state with a clear next step.', 'ella.ui', 'E', 290, 23, 14, null, 'empty', null),
  ('midnight-theme', 'Midnight dashboard theme', 'Themes', 'A polished dark palette for analytics dashboards.', 'riley.dev', 'R', 265, 21, 17, null, 'bento', null),
  ('studio-theme', 'Studio workspace theme', 'Themes', 'A crisp neutral workspace with warm accent details.', 'sam.codes', 'S', 210, 18, 20, null, 'sidebar', null)
on conflict (id) do update set
  name = excluded.name,
  category = excluded.category,
  description = excluded.description,
  author = excluded.author,
  initials = excluded.initials,
  downloads = excluded.downloads,
  likes = excluded.likes,
  updated = excluded.updated,
  kind = excluded.kind,
  type = excluded.type,
  tag = excluded.tag;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['user_favorites', 'saved_skills', 'component_ideas', 'analysis_jobs'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;
