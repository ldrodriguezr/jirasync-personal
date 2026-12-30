# MyTask

Personal task tracker (board, backlog, sprints, calendar, Gantt, automations).
React + TypeScript + Vite + Supabase. Deployed on Vercel.

It is a **single-user app**: there is no sign-up screen, and the database only
lets each account see the projects it owns.

## Setup

1. `cp .env.example .env` and fill in your Supabase URL and anon key.
2. Expose the `jira` schema to the API: Supabase → Settings → API → *Exposed schemas*, add `jira`
   (or run `alter role authenticator set pgrst.db_schemas = 'public, graphql_public, jira'; notify pgrst, 'reload config';`).
   For live board updates, also run `alter publication supabase_realtime add table jira.issues;`.
3. Run the files in `supabase/migrations/` in order (002 → 006) in the SQL editor.
   `001` is the old `public`-schema layout and is not needed for a new install.
4. Create your account in Supabase → Authentication → Users → *Add user*.
5. `npm install && npm run dev`

### Upgrading an existing database

Run `004`, `005` and `006`; all three are safe to re-run. `006` replaces every
policy in the `jira` schema with owner-only access. If it prints a warning about
projects without an owner, assign them to yourself:

```sql
update jira.projects set owner_id = '<your auth user id>' where owner_id is null;
```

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
- **GitHub sync** stores the personal access token in `jira.github_settings`,
  readable only by the project owner. Use a fine-grained, read-only token.
