-- ────────────────────────────────────────────────────────────────────────────
-- 007 · Personal daily use
--   · GitHub sync removed
--   · Recurring tasks: completing one creates the next occurrence
--   · Per-user settings for the daily e-mail digest
-- Safe to re-run.
-- ────────────────────────────────────────────────────────────────────────────

-- ── GitHub sync is gone ──────────────────────────────────────────────────────
drop table if exists jira.github_sync_items;
drop table if exists jira.github_settings;

-- ── User settings ────────────────────────────────────────────────────────────
alter table jira.profiles
  add column if not exists timezone text not null default 'America/Costa_Rica',
  add column if not exists digest_enabled boolean not null default true;

-- ── Recurring tasks ──────────────────────────────────────────────────────────
alter table jira.issues add column if not exists recurrence text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'issues_recurrence_check') then
    alter table jira.issues add constraint issues_recurrence_check
      check (recurrence in ('daily', 'weekdays', 'weekly', 'monthly', 'yearly'));
  end if;
end $$;

-- Next due date after `p_from` that is strictly later than `p_today`.
create or replace function jira.next_occurrence(p_from date, p_recurrence text, p_today date)
returns date
language plpgsql
immutable
as $$
declare
  d date := p_from;
  n int := 0;
begin
  loop
    n := n + 1;
    d := case p_recurrence
      when 'daily'    then p_from + n
      when 'weekdays' then p_from + n
      when 'weekly'   then p_from + n * 7
      when 'monthly'  then (p_from + make_interval(months => n))::date
      when 'yearly'   then (p_from + make_interval(years => n))::date
    end;
    if d is null then return null; end if;
    continue when p_recurrence = 'weekdays' and extract(isodow from d) in (6, 7);
    exit when d > p_today;
  end loop;
  return d;
end;
$$;

-- When a recurring task is completed, create its next occurrence (same fields,
-- checklist reset) and stop the completed one from recurring again.
create or replace function jira.spawn_next_occurrence()
returns trigger
language plpgsql
as $$
declare
  tz       text;
  today    date;
  next_due date;
  new_id   uuid;
begin
  if new.recurrence is null or new.status <> 'done' or old.status = 'done' then
    return new;
  end if;

  select coalesce(pr.timezone, 'UTC') into tz
  from jira.projects p left join jira.profiles pr on pr.id = p.owner_id
  where p.id = new.project_id;

  today := (now() at time zone coalesce(tz, 'UTC'))::date;
  next_due := jira.next_occurrence(coalesce(new.due_date, today), new.recurrence, today);

  insert into jira.issues (
    project_id, ticket_id, title, description, type, status, priority,
    assignee_id, reporter_id, due_date, tag, recurrence, order_rank
  ) values (
    new.project_id, jira.get_next_ticket_id(new.project_id, ''), new.title, new.description,
    new.type, 'todo', new.priority, new.assignee_id, new.reporter_id, next_due, new.tag,
    new.recurrence, new.order_rank
  ) returning id into new_id;

  insert into jira.issue_checklists (issue_id, text, order_rank)
  select new_id, c.text, c.order_rank from jira.issue_checklists c where c.issue_id = new.id;

  new.recurrence := null;
  return new;
end;
$$;

drop trigger if exists issues_spawn_next on jira.issues;
create trigger issues_spawn_next
  before update on jira.issues
  for each row execute procedure jira.spawn_next_occurrence();

revoke execute on function jira.next_occurrence(date, text, date) from public, anon;
revoke execute on function jira.spawn_next_occurrence() from public, anon;
grant execute on function jira.next_occurrence(date, text, date) to authenticated, service_role;
grant execute on function jira.spawn_next_occurrence() to authenticated, service_role;
