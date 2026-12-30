-- ────────────────────────────────────────────────────────────────────────────
-- 006 · Personal lockdown
--
-- The app is single-user. Until now every policy was "any authenticated user
-- can read and write everything", which is unsafe when the Supabase project is
-- shared with another app (same auth.users). After this migration a user only
-- sees and changes rows that belong to projects they own.
--
-- Safe to re-run.
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Ownership helpers ─────────────────────────────────────────────────────
-- security definer so they can be used inside policies without recursing into
-- the policies of jira.projects / jira.issues.

create or replace function jira.owns_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = jira, pg_temp
as $$
  select exists (
    select 1 from jira.projects p
    where p.id = p_project_id and p.owner_id = auth.uid()
  );
$$;

create or replace function jira.owns_issue(p_issue_id uuid)
returns boolean
language sql
stable
security definer
set search_path = jira, pg_temp
as $$
  select exists (
    select 1
    from jira.issues i
    join jira.projects p on p.id = i.project_id
    where i.id = p_issue_id and p.owner_id = auth.uid()
  );
$$;

-- ── 2. Adopt ownerless projects when it is unambiguous ───────────────────────
do $$
declare
  n_profiles int;
  n_orphans  int;
begin
  select count(*) into n_profiles from jira.profiles;
  select count(*) into n_orphans from jira.projects where owner_id is null;
  if n_orphans > 0 and n_profiles = 1 then
    update jira.projects set owner_id = (select id from jira.profiles limit 1)
    where owner_id is null;
  elsif n_orphans > 0 then
    raise warning
      '% project(s) in jira.projects have no owner and will be invisible. Fix with: update jira.projects set owner_id = ''<your auth user id>'' where owner_id is null;',
      n_orphans;
  end if;
end $$;

-- ── 3. Replace every policy in the jira schema ───────────────────────────────
do $$
declare
  pol record;
begin
  for pol in select policyname, tablename from pg_policies where schemaname = 'jira' loop
    execute format('drop policy %I on jira.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- Own profile only.
create policy "own profile" on jira.profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Own projects only.
create policy "own projects" on jira.projects
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Tables that hang off a project.
do $$
declare
  t text;
begin
  foreach t in array array[
    'project_members', 'project_counters', 'sprints', 'issues', 'project_tags',
    'github_settings', 'github_sync_items', 'activity_feed',
    'automation_rules', 'custom_field_defs'
  ] loop
    execute format('alter table jira.%I enable row level security', t);
    execute format(
      'create policy "own project rows" on jira.%I for all to authenticated
         using (jira.owns_project(project_id))
         with check (jira.owns_project(project_id))', t);
  end loop;
end $$;

-- Tables that hang off an issue.
do $$
declare
  t text;
begin
  foreach t in array array[
    'issue_checklists', 'issue_links', 'issue_comments',
    'time_entries', 'issue_dependencies', 'custom_field_values'
  ] loop
    execute format('alter table jira.%I enable row level security', t);
    execute format(
      'create policy "own issue rows" on jira.%I for all to authenticated
         using (jira.owns_issue(issue_id))
         with check (jira.owns_issue(issue_id))', t);
  end loop;
end $$;

create policy "own issue rows" on jira.issue_relations
  for all to authenticated
  using (jira.owns_issue(from_issue_id))
  with check (jira.owns_issue(from_issue_id) and jira.owns_issue(to_issue_id));

create policy "own rule rows" on jira.automation_logs
  for all to authenticated
  using (exists (
    select 1 from jira.automation_rules r
    where r.id = rule_id and jira.owns_project(r.project_id)))
  with check (exists (
    select 1 from jira.automation_rules r
    where r.id = rule_id and jira.owns_project(r.project_id)));

-- ── 4. Grants: nothing for anonymous visitors ────────────────────────────────
revoke all on schema jira from anon;
revoke all on all tables in schema jira from anon;
revoke all on all sequences in schema jira from anon;
grant usage on schema jira to authenticated, service_role;
grant all on all tables in schema jira to authenticated, service_role;
grant all on all sequences in schema jira to authenticated, service_role;

-- ── 5. Ticket counter: only for your own project, key read from the table ────
create or replace function jira.get_next_ticket_id(p_project_id uuid, p_project_key text)
returns text
language plpgsql
security definer
set search_path = jira, pg_temp
as $$
declare
  ticket_num  integer;
  project_key text;
begin
  select p.key into project_key
  from jira.projects p
  where p.id = p_project_id and p.owner_id = auth.uid();

  if project_key is null then
    raise exception 'Project not found or not owned by the current user';
  end if;

  insert into jira.project_counters (project_id, counter)
  values (p_project_id, 2)
  on conflict (project_id) do update
    set counter = jira.project_counters.counter + 1
  returning counter - 1 into ticket_num;

  return project_key || '-' || ticket_num;
end;
$$;

-- The legacy importer is a one-off admin tool: run it from the SQL editor only.
revoke execute on all functions in schema jira from public, anon;
grant execute on function jira.owns_project(uuid) to authenticated, service_role;
grant execute on function jira.owns_issue(uuid) to authenticated, service_role;
grant execute on function jira.get_next_ticket_id(uuid, text) to authenticated, service_role;
do $$
begin
  if to_regprocedure('jira.import_legacy_main_board()') is not null then
    revoke execute on function jira.import_legacy_main_board() from authenticated;
  end if;
end $$;

-- ── 6. Stop creating a jira profile for every sign-up in the project ─────────
-- Migration 002 installed public.handle_new_user + on_auth_user_created, which
-- fires for every user of every app sharing this Supabase project. The app
-- already creates the profile on first login, so the trigger is not needed.
-- Only removed if it is still the jira version (another app may have replaced it).
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'handle_new_user'
      and p.prosrc like '%jira.profiles%'
  ) then
    drop trigger if exists on_auth_user_created on auth.users;
    drop function public.handle_new_user();
  end if;
end $$;

-- ── 7. completed_at: real completion date for burndown ───────────────────────
alter table jira.issues add column if not exists completed_at timestamptz;

-- updated_at now ignores pure re-ordering, so dragging cards around does not
-- make every task look "recently updated".
create or replace function jira.update_updated_at()
returns trigger
language plpgsql
as $$
begin
  if (to_jsonb(new) - 'order_rank' - 'updated_at')
     is distinct from (to_jsonb(old) - 'order_rank' - 'updated_at') then
    new.updated_at = now();
  else
    new.updated_at = old.updated_at;
  end if;
  return new;
end;
$$;

create or replace function jira.set_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status is distinct from 'done' or new.completed_at is null then
      new.completed_at = coalesce(new.completed_at, now());
    end if;
  else
    new.completed_at = null;
  end if;
  return new;
end;
$$;

-- Backfill before the trigger exists; updated_at is the best guess we have.
alter table jira.issues disable trigger issues_updated_at;
update jira.issues set completed_at = updated_at
where status = 'done' and completed_at is null;
alter table jira.issues enable trigger issues_updated_at;

drop trigger if exists issues_completed_at on jira.issues;
create trigger issues_completed_at
  before insert or update on jira.issues
  for each row execute procedure jira.set_completed_at();

-- ── 8. Indexes for the queries the app actually runs ─────────────────────────
create index if not exists issues_project_idx on jira.issues (project_id, is_archived);
create index if not exists issues_sprint_idx  on jira.issues (sprint_id);
create index if not exists issues_parent_idx  on jira.issues (parent_id);
