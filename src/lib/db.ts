import { supabase } from './supabase';
import { actionUpdate, ruleMatches, SCHEDULED_TRIGGERS, type AutomationIssue } from './automation';
import type {
  AutomationRule, AutomationTrigger, Issue, IssueChecklist, IssueComment, IssueDependency,
  IssueLink, IssueStatus, Priority, Profile, Project, ProjectTag, Recurrence, TimeEntry,
} from '../types';

const jiraDb = supabase.schema('jira');

// Errors are surfaced to the user by the fetch wrapper in ./supabase, so the
// functions here only need to return a fallback (reads) or a success flag (writes).

// ── Profile ───────────────────────────────────────────────────────────────────

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data } = await jiraDb.from('profiles').select('*').eq('id', userId).maybeSingle();
  return data;
}

export async function upsertProfile(profile: Partial<Profile> & { id: string }): Promise<void> {
  await jiraDb.from('profiles').upsert(profile);
}

export async function updateProfile(
  id: string,
  payload: Partial<Pick<Profile, 'full_name' | 'timezone' | 'digest_enabled'>>
): Promise<boolean> {
  const { error } = await jiraDb.from('profiles').update(payload).eq('id', id);
  return !error;
}

// ── Projects ──────────────────────────────────────────────────────────────────

export async function getProjects(): Promise<Project[]> {
  const { data } = await jiraDb.from('projects').select('*').order('created_at', { ascending: true });
  return data ?? [];
}

export async function createProject(
  payload: Pick<Project, 'name' | 'key' | 'description' | 'color'> & { owner_id: string }
): Promise<Project | null> {
  const { data } = await jiraDb.from('projects').insert(payload).select().single();
  return data;
}

export async function updateProject(
  id: string,
  payload: Partial<Pick<Project, 'name' | 'description' | 'color'>>
): Promise<boolean> {
  const { error } = await jiraDb.from('projects').update(payload).eq('id', id);
  return !error;
}

export async function deleteProject(id: string): Promise<boolean> {
  const { error } = await jiraDb.from('projects').delete().eq('id', id);
  return !error;
}

// ── Issues ────────────────────────────────────────────────────────────────────

/** Issues of one project (board, calendar). */
export async function getIssues(projectId: string, includeArchived = false): Promise<Issue[]> {
  let q = jiraDb.from('issues').select('*').eq('project_id', projectId);
  if (!includeArchived) q = q.eq('is_archived', false);
  const { data } = await q.order('order_rank').order('created_at');
  return (data as Issue[]) ?? [];
}

/** Every unfinished issue across all projects (Today view, notifications, search). */
export async function getOpenIssues(): Promise<Issue[]> {
  const { data } = await jiraDb
    .from('issues')
    .select('*')
    .eq('is_archived', false)
    .neq('status', 'done')
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at');
  return (data as Issue[]) ?? [];
}

/** Issues completed since `since` (ISO timestamp), newest first. */
export async function getCompletedSince(since: string): Promise<Issue[]> {
  const { data } = await jiraDb
    .from('issues')
    .select('*')
    .eq('status', 'done')
    .gte('completed_at', since)
    .order('completed_at', { ascending: false });
  return (data as Issue[]) ?? [];
}

export async function getIssue(id: string): Promise<Issue | null> {
  const { data } = await jiraDb
    .from('issues')
    .select('*, checklists:issue_checklists(*), links:issue_links(*), comments:issue_comments(*)')
    .eq('id', id)
    .maybeSingle();
  return data as Issue | null;
}

export async function createIssue(payload: {
  project_id: string;
  title: string;
  description?: string | null;
  status?: IssueStatus;
  priority?: Priority;
  due_date?: string | null;
  tag?: string | null;
  recurrence?: Recurrence | null;
}): Promise<Issue | null> {
  const { data: ticketId, error: ticketError } = await jiraDb.rpc('get_next_ticket_id', {
    p_project_id: payload.project_id,
    p_project_key: '',
  });
  // Never insert an issue without a ticket ID.
  if (ticketError || !ticketId) return null;

  const { data } = await jiraDb
    .from('issues')
    .insert({ status: 'todo', priority: 'medium', type: 'task', ...payload, ticket_id: ticketId as string })
    .select()
    .single();
  const created = data as Issue | null;
  if (created) await runAutomations(created.project_id, created, 'issue_created');
  return created;
}

type IssueFields = Partial<
  Pick<Issue, 'title' | 'description' | 'status' | 'priority' | 'due_date' | 'tag' | 'recurrence' | 'is_archived' | 'order_rank'>
>;

/** Returns false when the update was rejected, so callers can roll back optimistic UI. */
export async function updateIssue(id: string, fields: IssueFields): Promise<boolean> {
  const { error } = await jiraDb.from('issues').update(fields).eq('id', id);
  return !error;
}

/**
 * Changes an issue's status and runs the automations that react to it.
 * Use this instead of updateIssue for anything the user does by hand.
 */
export async function setIssueStatus(issue: Issue, status: IssueStatus): Promise<boolean> {
  if (issue.status === status) return true;
  const ok = await updateIssue(issue.id, { status });
  if (ok) {
    await runAutomations(issue.project_id, { ...issue, status }, 'status_changed', {
      from: issue.status,
      to: status,
    });
  }
  return ok;
}

export async function deleteIssue(id: string): Promise<boolean> {
  const { error } = await jiraDb.from('issues').delete().eq('id', id);
  return !error;
}

/** Persists a new status and/or position for several issues at once. */
export async function saveIssuePositions(
  updates: { id: string; status?: IssueStatus; order_rank: number }[]
): Promise<boolean> {
  const results = await Promise.all(
    updates.map(({ id, ...fields }) => jiraDb.from('issues').update(fields).eq('id', id))
  );
  return results.every((r) => !r.error);
}

// ── Checklist, links, notes ───────────────────────────────────────────────────

export async function addChecklist(issueId: string, text: string, orderRank = 0): Promise<IssueChecklist | null> {
  const { data } = await jiraDb
    .from('issue_checklists')
    .insert({ issue_id: issueId, text, order_rank: orderRank })
    .select()
    .single();
  return data;
}

export async function toggleChecklist(id: string, isCompleted: boolean): Promise<boolean> {
  const { error } = await jiraDb.from('issue_checklists').update({ is_completed: isCompleted }).eq('id', id);
  return !error;
}

export async function deleteChecklist(id: string): Promise<void> {
  await jiraDb.from('issue_checklists').delete().eq('id', id);
}

export async function addLink(issueId: string, url: string, label?: string): Promise<IssueLink | null> {
  const { data } = await jiraDb.from('issue_links').insert({ issue_id: issueId, url, label }).select().single();
  return data;
}

export async function deleteLink(id: string): Promise<void> {
  await jiraDb.from('issue_links').delete().eq('id', id);
}

export async function addComment(payload: {
  issue_id: string;
  author_id: string | null;
  author_name: string;
  body: string;
}): Promise<IssueComment | null> {
  const { data } = await jiraDb.from('issue_comments').insert(payload).select().single();
  return data;
}

export async function deleteComment(id: string): Promise<void> {
  await jiraDb.from('issue_comments').delete().eq('id', id);
}

// ── Tags ──────────────────────────────────────────────────────────────────────

export async function getProjectTags(projectId: string): Promise<ProjectTag[]> {
  const { data } = await jiraDb.from('project_tags').select('*').eq('project_id', projectId).order('name');
  return (data as ProjectTag[]) ?? [];
}

export async function createProjectTag(projectId: string, name: string, color = '#6366f1'): Promise<ProjectTag | null> {
  const { data } = await jiraDb
    .from('project_tags')
    .insert({ project_id: projectId, name: name.trim(), color })
    .select()
    .single();
  return data as ProjectTag | null;
}

export async function deleteProjectTag(id: string): Promise<void> {
  await jiraDb.from('project_tags').delete().eq('id', id);
}

// ── Time tracking ─────────────────────────────────────────────────────────────

export async function getTimeEntries(issueId: string): Promise<TimeEntry[]> {
  const { data } = await jiraDb
    .from('time_entries')
    .select('*')
    .eq('issue_id', issueId)
    .order('started_at', { ascending: false });
  return (data as TimeEntry[]) ?? [];
}

async function closeEntry(entry: TimeEntry): Promise<void> {
  const stoppedAt = new Date();
  const durationSecs = Math.round((stoppedAt.getTime() - new Date(entry.started_at).getTime()) / 1000);
  await jiraDb
    .from('time_entries')
    .update({ stopped_at: stoppedAt.toISOString(), duration_secs: durationSecs })
    .eq('id', entry.id);
}

export async function startTimer(issueId: string, userId: string): Promise<TimeEntry | null> {
  // Only one timer runs at a time: close whatever is still open, with its duration.
  const { data: open } = await jiraDb.from('time_entries').select('*').eq('user_id', userId).is('stopped_at', null);
  await Promise.all(((open as TimeEntry[]) ?? []).map(closeEntry));

  const { data } = await jiraDb
    .from('time_entries')
    .insert({ issue_id: issueId, user_id: userId, started_at: new Date().toISOString() })
    .select()
    .single();
  return data as TimeEntry | null;
}

export async function stopTimer(issueId: string, userId: string): Promise<void> {
  const running = await getRunningTimer(issueId, userId);
  if (running) await closeEntry(running);
}

export async function getRunningTimer(issueId: string, userId: string): Promise<TimeEntry | null> {
  const { data } = await jiraDb
    .from('time_entries')
    .select('*')
    .eq('issue_id', issueId)
    .eq('user_id', userId)
    .is('stopped_at', null)
    .limit(1)
    .maybeSingle();
  return data as TimeEntry | null;
}

export async function logManualTime(issueId: string, userId: string, durationSecs: number): Promise<void> {
  const now = new Date();
  await jiraDb.from('time_entries').insert({
    issue_id: issueId,
    user_id: userId,
    started_at: new Date(now.getTime() - durationSecs * 1000).toISOString(),
    stopped_at: now.toISOString(),
    duration_secs: durationSecs,
  });
}

export async function deleteTimeEntry(id: string): Promise<void> {
  await jiraDb.from('time_entries').delete().eq('id', id);
}

export function formatDuration(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}

// ── Dependencies ("bloqueada por") ────────────────────────────────────────────

const DEPENDS_ON = '*, depends_on:depends_on_id(id, ticket_id, title, status)';

export async function getDependencies(issueId: string): Promise<IssueDependency[]> {
  const { data } = await jiraDb.from('issue_dependencies').select(DEPENDS_ON).eq('issue_id', issueId);
  return (data as IssueDependency[]) ?? [];
}

/** Dependencies for many issues in a single query. */
export async function getDependenciesForIssues(issueIds: string[]): Promise<IssueDependency[]> {
  if (issueIds.length === 0) return [];
  const { data } = await jiraDb.from('issue_dependencies').select(DEPENDS_ON).in('issue_id', issueIds);
  return (data as IssueDependency[]) ?? [];
}

export async function addDependency(issueId: string, dependsOnId: string): Promise<boolean> {
  const { error } = await jiraDb
    .from('issue_dependencies')
    .upsert({ issue_id: issueId, depends_on_id: dependsOnId }, { onConflict: 'issue_id,depends_on_id' });
  return !error;
}

export async function removeDependency(id: string): Promise<void> {
  await jiraDb.from('issue_dependencies').delete().eq('id', id);
}

// ── Automations ───────────────────────────────────────────────────────────────

export async function getAutomationRules(projectId: string): Promise<AutomationRule[]> {
  const { data } = await jiraDb.from('automation_rules').select('*').eq('project_id', projectId).order('created_at');
  return (data as AutomationRule[]) ?? [];
}

export async function createAutomationRule(
  payload: Omit<AutomationRule, 'id' | 'run_count' | 'last_run_at' | 'created_at'>
): Promise<AutomationRule | null> {
  const { data } = await jiraDb.from('automation_rules').insert(payload).select().single();
  return data as AutomationRule | null;
}

export async function updateAutomationRule(id: string, updates: Partial<AutomationRule>): Promise<void> {
  await jiraDb.from('automation_rules').update(updates).eq('id', id);
}

export async function deleteAutomationRule(id: string): Promise<void> {
  await jiraDb.from('automation_rules').delete().eq('id', id);
}

type RuleRunIssue = AutomationIssue & { ticket_id?: string; title?: string };

async function applyRule(rule: AutomationRule, issue: RuleRunIssue): Promise<void> {
  const log = (result: 'success' | 'error', detail: string) =>
    jiraDb.from('automation_logs').insert({ rule_id: rule.id, issue_id: issue.id, result, detail });

  let detail: string;
  if (rule.action_type === 'notify') {
    detail = 'Notificación enviada';
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`⚙️ ${rule.name}`, {
        body: issue.title ?? issue.ticket_id ?? '',
        tag: `rule-${rule.id}-${issue.id}`,
      });
    }
  } else {
    const update = actionUpdate(rule);
    if (!update) {
      await log('error', 'La acción no está configurada');
      return;
    }
    const { error } = await jiraDb.from('issues').update(update.fields).eq('id', issue.id);
    if (error) {
      await log('error', error.message);
      return;
    }
    detail = update.detail;
  }

  await log('success', detail);
  rule.run_count = (rule.run_count ?? 0) + 1;
  await jiraDb
    .from('automation_rules')
    .update({ run_count: rule.run_count, last_run_at: new Date().toISOString() })
    .eq('id', rule.id);
}

/** Runs the rules that react to a user action (status change, creation, …) on one issue. */
export async function runAutomations(
  projectId: string,
  issue: RuleRunIssue,
  trigger: AutomationTrigger,
  triggerMeta?: Record<string, unknown>
): Promise<void> {
  const rules = await getAutomationRules(projectId);
  for (const rule of rules) {
    if (!rule.is_active || rule.trigger_type !== trigger) continue;
    if (ruleMatches(rule, issue, triggerMeta)) await applyRule(rule, issue);
  }
}

/**
 * Runs the time-based rules ("days in status", "due date reached") across all
 * projects. There is no server-side scheduler, so the app calls this when it
 * is opened and periodically while it stays open. A rule is applied at most
 * once per issue until that issue changes again.
 */
export async function runScheduledAutomations(): Promise<number> {
  const { data: ruleRows } = await jiraDb
    .from('automation_rules')
    .select('*')
    .eq('is_active', true)
    .in('trigger_type', SCHEDULED_TRIGGERS as unknown as string[]);
  const rules = (ruleRows as AutomationRule[]) ?? [];
  if (rules.length === 0) return 0;

  const [{ data: issueRows }, { data: logRows }] = await Promise.all([
    jiraDb
      .from('issues')
      .select('id, project_id, ticket_id, title, status, priority, due_date, updated_at')
      .in('project_id', [...new Set(rules.map((r) => r.project_id))])
      .eq('is_archived', false),
    jiraDb
      .from('automation_logs')
      .select('rule_id, issue_id, ran_at')
      .in('rule_id', rules.map((r) => r.id))
      .eq('result', 'success'),
  ]);

  const lastRun = new Map<string, number>();
  for (const l of (logRows ?? []) as { rule_id: string; issue_id: string | null; ran_at: string }[]) {
    const key = `${l.rule_id}:${l.issue_id}`;
    lastRun.set(key, Math.max(lastRun.get(key) ?? 0, new Date(l.ran_at).getTime()));
  }

  let applied = 0;
  for (const rule of rules) {
    for (const issue of (issueRows ?? []) as (RuleRunIssue & { project_id: string })[]) {
      if (issue.project_id !== rule.project_id || !ruleMatches(rule, issue)) continue;
      const ranAt = lastRun.get(`${rule.id}:${issue.id}`);
      if (ranAt && ranAt >= new Date(issue.updated_at).getTime()) continue;
      await applyRule(rule, issue);
      applied++;
    }
  }
  return applied;
}
