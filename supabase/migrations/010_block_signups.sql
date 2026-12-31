-- ============================================================
-- 010 · Nobody else can create an account
--
-- Rejects every new row in auth.users, so sign-up is closed no matter what
-- the Auth settings say. This applies to the WHOLE Supabase project, including
-- other apps that share it and "Add user" in the dashboard.
--
-- To add an account on purpose:
--   drop trigger block_new_signups on auth.users;
--   -- create the user, add it to jira.allowed_users, then re-run this file.
-- Safe to run more than once.
-- ============================================================

create or replace function jira.block_new_signups()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Sign-ups are closed for this project' using errcode = '42501';
end;
$$;

revoke all on function jira.block_new_signups() from public, anon, authenticated;

drop trigger if exists block_new_signups on auth.users;
create trigger block_new_signups
  before insert on auth.users
  for each row execute function jira.block_new_signups();
