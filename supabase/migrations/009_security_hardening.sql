-- ============================================================
-- 009 · Security hardening
--   · Only accounts on an explicit allowlist can use the jira schema, even if
--     someone else manages to sign up in the same Supabase project.
--   · Once an account turns on two-step verification, the database refuses
--     any session that has not passed the second step.
--   · The morning e-mail no longer contains task titles, only counts.
--   · Fixed search_path on every function; helper no longer callable by anon.
-- Safe to run more than once.
--
-- To give another account access:
--   insert into jira.allowed_users (user_id) values ('<auth user id>');
-- ============================================================

create table if not exists jira.allowed_users (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
-- RLS on and no policies: nobody reads or changes the list through the API.
alter table jira.allowed_users enable row level security;
revoke all on jira.allowed_users from anon, authenticated;

-- Whoever already uses the app stays in.
insert into jira.allowed_users (user_id)
select id from jira.profiles
on conflict do nothing;

create or replace function jira.session_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from jira.allowed_users a where a.user_id = (select auth.uid()))
     and (
       coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
       or not exists (
         select 1 from auth.mfa_factors f
          where f.user_id = (select auth.uid()) and f.status = 'verified'
       )
     );
$$;

revoke all on function jira.session_ok() from public, anon;
grant execute on function jira.session_ok() to authenticated;

-- A restrictive policy is AND-ed with the owner-only policies from 006.
do $$
declare
  t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'jira' and tablename <> 'allowed_users'
  loop
    execute format('alter table jira.%I enable row level security', t);
    execute format('drop policy if exists session_ok on jira.%I', t);
    execute format(
      'create policy session_ok on jira.%I as restrictive for all to authenticated
         using ((select jira.session_ok())) with check ((select jira.session_ok()))', t);
  end loop;
end $$;

-- Ticket numbers are handed out by a SECURITY DEFINER function, which skips
-- the policies above, so it checks the session itself.
create or replace function jira.get_next_ticket_id(p_project_id uuid, p_project_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ticket_num  integer;
  project_key text;
begin
  if not jira.session_ok() then
    raise exception 'Session not allowed' using errcode = '42501';
  end if;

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

revoke all on function jira.get_next_ticket_id(uuid, text) from public, anon;
grant execute on function jira.get_next_ticket_id(uuid, text) to authenticated, service_role;

-- ── Morning e-mail without task titles ───────────────────────────────────────
-- E-mail travels through third parties and sits in an inbox, so it only says
-- how many tasks are waiting; the details stay in the app.
create or replace function jira.daily_digest(p_user uuid, p_today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  n_overdue int;
  n_today   int;
  v_line    text;
begin
  select count(*) filter (where i.due_date < p_today),
         count(*) filter (where i.due_date = p_today)
    into n_overdue, n_today
    from jira.issues i
    join jira.projects p on p.id = i.project_id
   where p.owner_id = p_user
     and i.status <> 'done'
     and not i.is_archived
     and i.due_date <= p_today;

  if n_overdue + n_today = 0 then
    return null;
  end if;

  v_line := n_today || case when n_today = 1 then ' tarea' else ' tareas' end || ' para hoy'
    || case when n_overdue > 0
         then ' y ' || n_overdue || case when n_overdue = 1 then ' vencida' else ' vencidas' end
         else '' end;

  return jsonb_build_object(
    'subject', 'MyTask: ' || v_line,
    'html',
      '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111827;max-width:520px">'
      || '<p style="margin:0 0 14px">Tenés ' || v_line || '.</p>'
      || '<p style="margin:0 0 18px"><a href="https://mytask-personal.vercel.app/hoy" style="color:#2563eb">Abrir MyTask</a></p>'
      || '<p style="font-size:12px;color:#6b7280;margin:0">Este correo se desactiva en MyTask, en Ajustes.</p></div>'
  );
end;
$$;

revoke all on function jira.daily_digest(uuid, date) from public, anon, authenticated;
drop function if exists jira.html_escape(text);

-- ── Fixed search_path on the remaining functions ─────────────────────────────
alter function jira.set_completed_at() set search_path = '';
alter function jira.update_updated_at() set search_path = '';
alter function jira.spawn_next_occurrence() set search_path = '';
alter function jira.next_occurrence(date, text, date) set search_path = '';

notify pgrst, 'reload schema';
