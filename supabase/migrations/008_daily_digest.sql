-- ============================================================
-- Morning e-mail: overdue tasks and tasks due today.
--
-- Everything runs inside the database: pg_cron calls
-- jira.send_daily_digests() every hour, and it e-mails (through the Resend
-- API, via pg_net) each profile whose local time is 6 am.
--
-- One-time setup, in the Supabase SQL editor (never commit the key):
--   select vault.create_secret('<Resend API key>', 'resend_api_key');
-- Optional, to send from your own verified domain:
--   select vault.create_secret('MyTask <tareas@tu-dominio.com>', 'digest_from');
-- Safe to run more than once.
-- ============================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

create or replace function jira.html_escape(p text)
returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- Builds the message for one person. Returns null when there is nothing to report.
create or replace function jira.daily_digest(p_user uuid, p_today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_app     constant text := 'https://mytask-personal.vercel.app/hoy';
  v_overdue text;
  v_today   text;
  n_overdue int;
  n_today   int;
  v_html    text;
begin
  select count(*) filter (where i.due_date < p_today),
         count(*) filter (where i.due_date = p_today),
         string_agg(
           '<li style="margin:0 0 6px">' || jira.html_escape(i.title)
             || ' <span style="color:#b91c1c;font-size:12px">· venció el ' || to_char(i.due_date, 'DD/MM') || '</span>'
             || ' <span style="color:#6b7280;font-size:12px">· ' || jira.html_escape(p.name) || '</span></li>',
           '' order by i.due_date, i.created_at) filter (where i.due_date < p_today),
         string_agg(
           '<li style="margin:0 0 6px">' || jira.html_escape(i.title)
             || ' <span style="color:#6b7280;font-size:12px">· ' || jira.html_escape(p.name) || '</span></li>',
           '' order by i.created_at) filter (where i.due_date = p_today)
    into n_overdue, n_today, v_overdue, v_today
    from jira.issues i
    join jira.projects p on p.id = i.project_id
   where p.owner_id = p_user
     and i.status <> 'done'
     and not i.is_archived
     and i.due_date <= p_today;

  if coalesce(n_overdue, 0) + coalesce(n_today, 0) = 0 then
    return null;
  end if;

  v_html := '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111827;max-width:520px">';
  if n_today > 0 then
    v_html := v_html || '<h2 style="font-size:16px;margin:0 0 8px">Para hoy</h2><ul style="padding-left:20px;margin:0 0 18px">' || v_today || '</ul>';
  end if;
  if n_overdue > 0 then
    v_html := v_html || '<h2 style="font-size:16px;margin:0 0 8px;color:#b91c1c">Vencidas</h2><ul style="padding-left:20px;margin:0 0 18px">' || v_overdue || '</ul>';
  end if;
  v_html := v_html || '<p style="margin:0 0 18px"><a href="' || v_app || '" style="color:#2563eb">Abrir MyTask</a></p>'
    || '<p style="font-size:12px;color:#6b7280;margin:0">Este correo se desactiva en MyTask, en Ajustes.</p></div>';

  return jsonb_build_object(
    'subject', 'Hoy: ' || n_today || case when n_today = 1 then ' tarea' else ' tareas' end
               || case when n_overdue > 0 then ' · ' || n_overdue || case when n_overdue = 1 then ' vencida' else ' vencidas' end else '' end,
    'html', v_html
  );
end;
$$;

-- Sends the digest to everyone whose local time is 6 am (or to everyone with
-- p_force, for testing). Returns how many e-mails were queued.
create or replace function jira.send_daily_digests(p_force boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key  text;
  v_from text;
  v_msg  jsonb;
  v_sent int := 0;
  r      record;
begin
  select decrypted_secret into v_key  from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into v_from from vault.decrypted_secrets where name = 'digest_from';
  if v_key is null then
    raise notice 'daily digest skipped: vault secret "resend_api_key" is not set';
    return 0;
  end if;

  for r in
    select pr.id, pr.email, (now() at time zone pr.timezone)::date as today
      from jira.profiles pr
     where pr.digest_enabled
       and pr.email <> ''
       and (p_force or extract(hour from now() at time zone pr.timezone) = 6)
  loop
    v_msg := jira.daily_digest(r.id, r.today);
    continue when v_msg is null;
    perform net.http_post(
      url     := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
      body    := jsonb_build_object(
        'from', coalesce(v_from, 'MyTask <onboarding@resend.dev>'),
        'to', jsonb_build_array(r.email),
        'subject', v_msg->>'subject',
        'html', v_msg->>'html')
    );
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

-- Only the scheduler (database owner) may run these.
revoke all on function jira.daily_digest(uuid, date) from public, anon, authenticated;
revoke all on function jira.send_daily_digests(boolean) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'mytask-daily-digest';
select cron.schedule('mytask-daily-digest', '0 * * * *', 'select jira.send_daily_digests()');
