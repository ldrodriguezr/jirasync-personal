-- ────────────────────────────────────────────────────────────────────────────
-- 004 · GitHub sync
-- Per-project GitHub connection settings and the list of already-synced items.
-- Access policies are defined in 006_personal_lockdown.sql.
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists jira.github_settings (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null unique references jira.projects(id) on delete cascade,
  owner          text not null,
  repo           text not null,
  token          text,
  sync_prs       boolean not null default true,
  sync_issues    boolean not null default false,
  default_type   text not null default 'task',
  last_synced_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists jira.github_sync_items (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references jira.projects(id) on delete cascade,
  github_number integer not null,
  github_type   text not null check (github_type in ('pr', 'issue')),
  issue_id      uuid references jira.issues(id) on delete set null,
  synced_at     timestamptz not null default now(),
  unique (project_id, github_number, github_type)
);

alter table jira.github_settings enable row level security;
alter table jira.github_sync_items enable row level security;
