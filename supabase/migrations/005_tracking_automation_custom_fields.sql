-- ────────────────────────────────────────────────────────────────────────────
-- 005 · Time tracking, dependencies, activity feed, automations, custom fields
-- These tables were used by the app but had no migration. Everything is
-- `if not exists`, so running this on a database where they were created by
-- hand is safe. Access policies are defined in 006_personal_lockdown.sql.
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists jira.time_entries (
  id            uuid primary key default gen_random_uuid(),
  issue_id      uuid not null references jira.issues(id) on delete cascade,
  user_id       uuid not null references jira.profiles(id) on delete cascade,
  started_at    timestamptz not null default now(),
  stopped_at    timestamptz,
  duration_secs integer,
  note          text,
  created_at    timestamptz not null default now()
);
create index if not exists time_entries_issue_idx on jira.time_entries (issue_id);

create table if not exists jira.issue_dependencies (
  id            uuid primary key default gen_random_uuid(),
  issue_id      uuid not null references jira.issues(id) on delete cascade,
  depends_on_id uuid not null references jira.issues(id) on delete cascade,
  created_at    timestamptz not null default now(),
  unique (issue_id, depends_on_id),
  check (issue_id <> depends_on_id)
);

create table if not exists jira.activity_feed (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references jira.projects(id) on delete cascade,
  issue_id   uuid references jira.issues(id) on delete set null,
  user_id    uuid references jira.profiles(id) on delete set null,
  actor_name text not null,
  action     text not null,
  detail     text,
  created_at timestamptz not null default now()
);
create index if not exists activity_feed_project_idx
  on jira.activity_feed (project_id, created_at desc);

create table if not exists jira.automation_rules (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references jira.projects(id) on delete cascade,
  name          text not null,
  is_active     boolean not null default true,
  trigger_type  text not null,
  trigger_value jsonb,
  action_type   text not null,
  action_value  jsonb,
  run_count     integer not null default 0,
  last_run_at   timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists jira.automation_logs (
  id       uuid primary key default gen_random_uuid(),
  rule_id  uuid not null references jira.automation_rules(id) on delete cascade,
  issue_id uuid references jira.issues(id) on delete cascade,
  result   text not null,
  detail   text,
  ran_at   timestamptz not null default now()
);
create index if not exists automation_logs_rule_idx
  on jira.automation_logs (rule_id, ran_at desc);

create table if not exists jira.custom_field_defs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references jira.projects(id) on delete cascade,
  name        text not null,
  field_type  text not null default 'text',
  options     jsonb,
  is_required boolean not null default false,
  order_rank  integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists jira.custom_field_values (
  id         uuid primary key default gen_random_uuid(),
  issue_id   uuid not null references jira.issues(id) on delete cascade,
  field_id   uuid not null references jira.custom_field_defs(id) on delete cascade,
  value      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (issue_id, field_id)
);

alter table jira.time_entries        enable row level security;
alter table jira.issue_dependencies  enable row level security;
alter table jira.activity_feed       enable row level security;
alter table jira.automation_rules    enable row level security;
alter table jira.automation_logs     enable row level security;
alter table jira.custom_field_defs   enable row level security;
alter table jira.custom_field_values enable row level security;
