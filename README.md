# MyTask

Personal day-to-day to-do app, in Spanish: a **Hoy** view (overdue, today, in
progress), board, calendar, recurring tasks, simple automations and a morning
e-mail. Installable on a phone (Add to Home Screen).
React + TypeScript + Vite + Supabase. Deployed on Vercel.

It is a **single-user app**: there is no sign-up screen, and the database only
lets each account see the projects it owns.

## Setup

1. `cp .env.example .env` and fill in your Supabase URL and anon key.
2. Expose the `jira` schema to the API: Supabase → Settings → API → *Exposed schemas*, add `jira`
   (or run `alter role authenticator set pgrst.db_schemas = 'public, graphql_public, jira'; notify pgrst, 'reload config';`).
   For live board updates, also run `alter publication supabase_realtime add table jira.issues;`.
3. Run the files in `supabase/migrations/` in order (002 → 010, running `010` only after your account exists) in the SQL editor.
   `001` is the old `public`-schema layout and is not needed for a new install.
4. Create your account in Supabase → Authentication → Users → *Add user*, then allow it:
   `insert into jira.allowed_users (user_id) values ('<auth user id>');`
5. `npm install && npm run dev`

### Upgrading an existing database

Run `004` to `010`; all of them are safe to re-run. `007` drops the GitHub
sync tables and adds recurring tasks; `008` sets up the morning e-mail. `006` replaces every
policy in the `jira` schema with owner-only access. If it prints a warning about
projects without an owner, assign them to yourself:

```sql
update jira.projects set owner_id = '<your auth user id>' where owner_id is null;
```

## Security

- **Owner-only rows**: every table is limited to the account that owns the project (`006`).
- **Allowlist**: only accounts in `jira.allowed_users` can read or write anything,
  even if another app in the same Supabase project lets people sign up (`009`).
- **Closed sign-up**: a trigger on `auth.users` rejects every new account in the
  whole Supabase project (`010`). Drop it temporarily to add one on purpose.
- **Two-step verification**: turn it on in the app under *Ajustes*. From then on
  the database itself rejects sessions that have not entered the code (`009`).
  If you lose the authenticator, remove the factor in Supabase →
  Authentication → Users, or with `delete from auth.mfa_factors where user_id = '<id>';`.
- **Browser hardening**: `vercel.json` sends a strict Content-Security-Policy
  (scripts only from this site, network only to Supabase), HSTS and no-framing headers.
- The morning e-mail carries counts only, never task titles.

## Scripts

| Command             | What it does                    |
| ------------------- | ------------------------------- |
| `npm run dev`       | Local dev server                |
| `npm run build`     | Type-check and production build |
| `npm test`          | Unit tests (Vitest)             |
| `npm run typecheck` | Type-check only                 |

## Notes

- **Automations** run in the browser. Time-based rules ("stale in status",
  "due date reached") are evaluated when the app is open (on load and every
  5 minutes), not while it is closed.
- **Recurring tasks** are handled by a database trigger: marking a recurring
  task as done creates the next occurrence (in the owner's time zone).
- **Morning e-mail**: `pg_cron` runs `jira.send_daily_digests()` hourly and
  e-mails, through Resend, whoever has 6 am local time and pending tasks.
  It needs a Resend API key stored in Supabase Vault (never in the repo):
  `select vault.create_secret('<key>', 'resend_api_key');`
  Turn it off per user in the app, under *Ajustes*.
- Columns left over from removed features (sprints, story points, assignee,
  issue type, custom fields, activity feed) are still in the schema but unused.
