import { supabase } from './supabase';
import type {
  Project,
  Issue,
  IssueChecklist,
  IssueLink,
  IssueComment,
  Sprint,
  Profile,
  ProjectTag,
  IssueStatus,
  IssueType,
  Priority,
} from '../types';

import { formatDay, parseDay } from './dates';

const jiraDb = supabase.schema('jira');

// ── Profiles ──────────────────────────────────────────────────────────────────

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data } = await jiraDb
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  return data;
}

export async function getAllProfiles(): Promise<Profile[]> {
  const { data } = await jiraDb.from('profiles').select('*').order('full_name');
  return data ?? [];
}

export async function upsertProfile(profile: Partial<Profile> & { id: string }): Promise<void> {
  await jiraDb.from('profiles').upsert(profile);
}

// ── Projects ──────────────────────────────────────────────────────────────────

export async function getProjects(): Promise<Project[]> {
  const { data } = await jiraDb
    .from('projects')
    .select('*')
    .order('created_at', { ascending: true });
  return data ?? [];
}

export async function createProject(
  payload: Pick<Project, 'name' | 'key' | 'description' | 'color'> & { owner_id: string }
): Promise<Project | null> {
  const { data } = await jiraDb.from('projects').insert(payload).select().single();
  if (data) {
    // add owner as admin member
    await jiraDb.from('project_members').insert({
      project_id: data.id,
      user_id: payload.owner_id,
      role: 'admin',
    });
  }
  return data;
}

export async function updateProject(
  id: string,
  payload: Partial<Pick<Project, 'name' | 'description' | 'color'>>
): Promise<void> {
  await jiraDb.from('projects').update(payload).eq('id', id);
}

export async function deleteProject(id: string): Promise<void> {
  await jiraDb.from('projects').delete().eq('id', id);
}

// ── Sprints ───────────────────────────────────────────────────────────────────

export async function getSprints(projectId: string): Promise<Sprint[]> {
  const { data } = await jiraDb
    .from('sprints')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true });
  return data ?? [];
}

export async function createSprint(payload: {
  project_id: string;
  name: string;
  goal?: string;
  start_date?: string;
  end_date?: string;
}): Promise<Sprint | null> {
  const { data } = await jiraDb.from('sprints').insert(payload).select().single();
  return data;
}

export async function updateSprint(
  id: string,
  payload: Partial<Pick<Sprint, 'name' | 'goal' | 'start_date' | 'end_date' | 'status'>>
): Promise<void> {
  await jiraDb.from('sprints').update(payload).eq('id', id);
}

export async function deleteSprint(id: string): Promise<void> {
  // Detach issues from sprint before deleting
  await jiraDb.from('issues').update({ sprint_id: null }).eq('sprint_id', id);
  await jiraDb.from('sprints').delete().eq('id', id);
}

// ── Issues ────────────────────────────────────────────────────────────────────

export async function getIssues(
  projectId: string,
  options: {
    includeArchived?: boolean;
    sprintId?: string | null;
    type?: IssueType;
    status?: IssueStatus;
    assigneeId?: string;
  } = {}
): Promise<Issue[]> {
  let q = jiraDb
    .from('issues')
    .select(
      `*, assignee:assignee_id(id,email,full_name,avatar_url), reporter:reporter_id(id,email,full_name,avatar_url)`
    )
    .eq('project_id', projectId)
    .is('parent_id', null); // top-level only in lists

  if (!options.includeArchived) q = q.eq('is_archived', false);
  if (options.sprintId !== undefined)
    options.sprintId === null ? (q = q.is('sprint_id', null)) : (q = q.eq('sprint_id', options.sprintId));
  if (options.type) q = q.eq('type', options.type);
  if (options.status) q = q.eq('status', options.status);
  if (options.assigneeId) q = q.eq('assignee_id', options.assigneeId);

  const { data } = await q.order('order_rank').order('created_at');
  return (data as Issue[]) ?? [];
}

export async function getIssue(id: string): Promise<Issue | null> {
  const { data } = await jiraDb
    .from('issues')
    .select(
      `*,
       assignee:assignee_id(id,email,full_name,avatar_url),
       reporter:reporter_id(id,email,full_name,avatar_url),
       checklists:issue_checklists(*),
       links:issue_links(*),
       comments:issue_comments(*),
       subtasks:issues!parent_id(*),
       parent:parent_id(id,ticket_id,title,type),
       epic:epic_id(id,ticket_id,title)`
    )
    .eq('id', id)
    .single();
  return data as Issue | null;
}

export async function createIssue(payload: {
  project_id: string;
  project_key: string;
  title: string;
  description?: string;
  type: IssueType;
  status: IssueStatus;
  priority: Priority;
  story_points?: number | null;
  assignee_id?: string | null;
  reporter_id?: string | null;
  sprint_id?: string | null;
  parent_id?: string | null;
  epic_id?: string | null;
  due_date?: string | null;
  tag?: string | null;
  project_field?: string | null;
  requestor?: string | null;
}): Promise<Issue | null> {
  const { project_key, ...rest } = payload;

  // Get next ticket ID atomically
  const { data: ticketData, error: ticketError } = await jiraDb.rpc('get_next_ticket_id', {
    p_project_id: rest.project_id,
    p_project_key: project_key,
  });
  // Never insert an issue without a ticket ID.
  if (ticketError || !ticketData) return null;

  const { data } = await jiraDb
    .from('issues')
    .insert({ ...rest, ticket_id: ticketData as string })
    .select()
    .single();
  const created = data as Issue | null;
  if (created) await runAutomations(created.project_id, created, 'issue_created');
  return created;
}

/** Returns false when the update was rejected, so callers can roll back optimistic UI. */
export async function updateIssue(id: string, payload: Partial<Issue>): Promise<boolean> {
  // Strip joined fields
  const { assignee, reporter, checklists, links, comments, subtasks, parent, epic, sprint, ...rest } = payload;
  void assignee; void reporter; void checklists; void links; void comments;
  void subtasks; void parent; void epic; void sprint;
  const { error } = await jiraDb.from('issues').update(rest).eq('id', id);
  return !error;
}

export async function deleteIssue(id: string): Promise<void> {
  await jiraDb.from('issues').delete().eq('id', id);
}

export async function archiveIssue(id: string, archived: boolean): Promise<void> {
  await jiraDb.from('issues').update({ is_archived: archived }).eq('id', id);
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

// ── Checklists ────────────────────────────────────────────────────────────────

export async function addChecklist(issueId: string, text: string): Promise<IssueChecklist | null> {
  const { data } = await jiraDb
    .from('issue_checklists')
    .insert({ issue_id: issueId, text })
    .select()
    .single();
  return data;
}

export async function toggleChecklist(id: string, isCompleted: boolean): Promise<void> {
  await jiraDb.from('issue_checklists').update({ is_completed: isCompleted }).eq('id', id);
}

export async function deleteChecklist(id: string): Promise<void> {
  await jiraDb.from('issue_checklists').delete().eq('id', id);
}

// ── Links ─────────────────────────────────────────────────────────────────────

export async function addLink(issueId: string, url: string, label?: string): Promise<IssueLink | null> {
  const { data } = await jiraDb
    .from('issue_links')
    .insert({ issue_id: issueId, url, label })
    .select()
    .single();
  return data;
}

export async function deleteLink(id: string): Promise<void> {
  await jiraDb.from('issue_links').delete().eq('id', id);
}

// ── Comments ──────────────────────────────────────────────────────────────────

export async function addComment(payload: {
  issue_id: string;
  author_id: string | null;
  author_name: string;
  body: string;
  is_system?: boolean;
}): Promise<IssueComment | null> {
  const { data } = await jiraDb.from('issue_comments').insert(payload).select().single();
  return data;
}

// ── Dashboard helpers ─────────────────────────────────────────────────────────

export async function getIssueStats(projectId: string) {
  const { data } = await jiraDb
    .from('issues')
    .select('status, type, priority, assignee_id, created_at, due_date, story_points')
    .eq('project_id', projectId)
    .eq('is_archived', false);
  return data ?? [];
}

// ── Burndown data ─────────────────────────────────────────────────────────────

export interface BurndownPoint {
  date: string;      // 'YYYY-MM-DD'
  remaining: number; // story points remaining on that day
  ideal: number;     // ideal remaining on that day
}

/**
 * Generates daily burndown data for a sprint, based on when each issue was
 * completed (completed_at is maintained by a database trigger).
 */
export async function getBurndownData(
  projectId: string,
  sprintId: string
): Promise<BurndownPoint[]> {
  const sprints = await getSprints(projectId);
  const sprint = sprints.find((s) => s.id === sprintId);
  if (!sprint?.start_date || !sprint?.end_date) return [];

  const { data: issues } = await jiraDb
    .from('issues')
    .select('story_points, status, updated_at, completed_at')
    .eq('project_id', projectId)
    .eq('sprint_id', sprintId)
    .eq('is_archived', false);

  if (!issues || issues.length === 0) return [];

  const startDate = parseDay(sprint.start_date);
  const endDate = parseDay(sprint.end_date);
  const today = new Date();
  const cutoff = today < endDate ? today : endDate;

  const totalPoints = issues.reduce(
    (sum: number, i: { story_points: number | null }) => sum + (i.story_points ?? 0),
    0
  );

  // Build day-by-day series
  const points: BurndownPoint[] = [];
  const days = Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;

  for (let d = 0; d < days; d++) {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + d);
    const dateStr = formatDay(date);
    const endOfDay = new Date(date);
    endOfDay.setDate(date.getDate() + 1);

    // Ideal: linear decay from totalPoints to 0
    const ideal = Math.round(totalPoints * (1 - d / Math.max(days - 1, 1)));

    // Actual: only compute up to today (future is undefined)
    if (date > cutoff) {
      points.push({ date: dateStr, remaining: -1, ideal });
      continue;
    }

    const burned = (
      issues as Array<{
        story_points: number | null;
        status: string;
        updated_at: string;
        completed_at: string | null;
      }>
    )
      .filter((i) => {
        const doneAt = i.completed_at ?? i.updated_at;
        return i.status === 'done' && doneAt && new Date(doneAt) < endOfDay;
      })
      .reduce((sum, i) => sum + (i.story_points ?? 0), 0);

    points.push({ date: dateStr, remaining: totalPoints - burned, ideal });
  }

  return points;
}

// ── Project Tags ──────────────────────────────────────────────────────────────

export async function getProjectTags(projectId: string): Promise<ProjectTag[]> {
  const { data } = await jiraDb
    .from('project_tags')
    .select('*')
    .eq('project_id', projectId)
    .order('name');
  return (data as ProjectTag[]) ?? [];
}

export async function createProjectTag(
  projectId: string,
  name: string,
  color = '#6366f1'
): Promise<ProjectTag | null> {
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

// ── GitHub Sync ───────────────────────────────────────────────────────────────

export interface GitHubSettings {
  id: string;
  project_id: string;
  owner: string;
  repo: string;
  token: string;
  sync_prs: boolean;
  sync_issues: boolean;
  default_type: string;
  last_synced_at: string | null;
}

export async function getGitHubSettings(projectId: string): Promise<GitHubSettings | null> {
  const { data } = await jiraDb
    .from('github_settings')
    .select('*')
    .eq('project_id', projectId)
    .maybeSingle();
  return data as GitHubSettings | null;
}

export async function upsertGitHubSettings(
  projectId: string,
  payload: Partial<Omit<GitHubSettings, 'id' | 'project_id'>>
): Promise<void> {
  await jiraDb.from('github_settings').upsert(
    { project_id: projectId, ...payload, updated_at: new Date().toISOString() },
    { onConflict: 'project_id' }
  );
}

interface GitHubSyncItem {
  github_number: number;
  github_type: 'pr' | 'issue';
}

export async function getSyncedItems(projectId: string): Promise<GitHubSyncItem[]> {
  const { data } = await jiraDb
    .from('github_sync_items')
    .select('github_number, github_type')
    .eq('project_id', projectId);
  return (data as GitHubSyncItem[]) ?? [];
}

export async function markItemSynced(
  projectId: string,
  githubNumber: number,
  githubType: 'pr' | 'issue',
  issueId: string
): Promise<void> {
  await jiraDb.from('github_sync_items').upsert(
    { project_id: projectId, github_number: githubNumber, github_type: githubType, issue_id: issueId },
    { onConflict: 'project_id,github_number,github_type' }
  );
}

export interface SyncResult {
  created: number;
  skipped: number;
  errors: string[];
}

/**
 * Fetches open PRs (and optionally issues) from GitHub and creates
 * corresponding issues in the project if they haven't been synced yet.
 */
export async function syncFromGitHub(
  projectId: string,
  settings: GitHubSettings
): Promise<SyncResult> {
  const result: SyncResult = { created: 0, skipped: 0, errors: [] };
  const headers: HeadersInit = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(settings.token ? { Authorization: `Bearer ${settings.token}` } : {}),
  };

  const { data: projectData } = await jiraDb
    .from('projects')
    .select('key')
    .eq('id', projectId)
    .single();
  const projectKey = (projectData as { key: string } | null)?.key;
  if (!projectKey) {
    result.errors.push('Project not found');
    return result;
  }

  const synced = await getSyncedItems(projectId);
  const syncedSet = new Set(synced.map((s) => `${s.github_type}-${s.github_number}`));

  const fetchItems = async (type: 'pr' | 'issue') => {
    const endpoint =
      type === 'pr'
        ? `https://api.github.com/repos/${settings.owner}/${settings.repo}/pulls?state=open&per_page=50`
        : `https://api.github.com/repos/${settings.owner}/${settings.repo}/issues?state=open&per_page=50&filter=all`;

    let res: Response;
    try {
      res = await fetch(endpoint, { headers });
    } catch {
      result.errors.push(`Could not reach GitHub (${type})`);
      return;
    }
    if (!res.ok) {
      result.errors.push(`GitHub API error (${type}): ${res.status} ${res.statusText}`);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: any[] = await res.json();

    for (const item of items) {
      const key = `${type}-${item.number}`;
      if (syncedSet.has(key)) { result.skipped++; continue; }

      // Skip PRs that came back from issues endpoint
      if (type === 'issue' && item.pull_request) { result.skipped++; continue; }

      const title = `[GH-${item.number}] ${item.title}`;
      const description =
        `**GitHub ${type === 'pr' ? 'Pull Request' : 'Issue'} #${item.number}**\n\n` +
        `${item.body ?? '_No description provided._'}\n\n` +
        `🔗 [View on GitHub](${item.html_url})`;

      const created = await createIssue({
        project_id: projectId,
        project_key: projectKey,
        title,
        description,
        type: settings.default_type as Issue['type'],
        status: 'todo',
        priority: 'medium',
        tag: 'GitHub',
      });

      if (created) {
        await markItemSynced(projectId, item.number, type, created.id);
        result.created++;
      } else {
        result.errors.push(`Could not create an issue for #${item.number}`);
      }
    }
  };

  if (settings.sync_prs) await fetchItems('pr');
  if (settings.sync_issues) await fetchItems('issue');

  // Update last_synced_at
  await jiraDb
    .from('github_settings')
    .update({ last_synced_at: new Date().toISOString() })
    .eq('project_id', projectId);

  return result;
}

// ── Velocity Chart ────────────────────────────────────────────────────────────

export interface VelocityPoint {
  sprint: string;
  committed: number;  // total story points in sprint
  completed: number;  // story points with status='done'
}

export async function getVelocityData(projectId: string): Promise<VelocityPoint[]> {
  const sprints = await getSprints(projectId);
  const relevantSprints = sprints
    .filter((s) => s.status === 'active' || s.status === 'completed')
    .slice(-8); // last 8 sprints

  if (relevantSprints.length === 0) return [];

  const { data } = await jiraDb
    .from('issues')
    .select('story_points, status, sprint_id')
    .eq('project_id', projectId)
    .in('sprint_id', relevantSprints.map((s) => s.id))
    .eq('is_archived', false);
  const issues = (data ?? []) as {
    story_points: number | null;
    status: string;
    sprint_id: string;
  }[];

  return relevantSprints.map((sprint) => {
    const inSprint = issues.filter((i) => i.sprint_id === sprint.id);
    const committed = inSprint.reduce((sum, i) => sum + (i.story_points ?? 0), 0);
    const completed = inSprint
      .filter((i) => i.status === 'done')
      .reduce((sum, i) => sum + (i.story_points ?? 0), 0);
    return { sprint: sprint.name, committed, completed };
  });
}

// ── Recurring Issues ──────────────────────────────────────────────────────────

export async function cloneIssueAsNew(
  issueId: string,
  projectId: string,
  projectKey: string,
  overrides: Partial<Pick<Issue, 'title' | 'sprint_id' | 'due_date'>> = {}
): Promise<Issue | null> {
  const original = await getIssue(issueId);
  if (!original) return null;

  return createIssue({
    project_id: projectId,
    project_key: projectKey,
    title: overrides.title ?? `[Recurring] ${original.title}`,
    description: original.description ?? undefined,
    type: original.type,
    status: 'todo',
    priority: original.priority,
    assignee_id: original.assignee_id ?? undefined,
    sprint_id: overrides.sprint_id ?? undefined,
    due_date: overrides.due_date ?? undefined,
    story_points: original.story_points ?? undefined,
    tag: original.tag ?? undefined,
    reporter_id: original.reporter_id ?? undefined,
  });
}

// ── Time Tracking ─────────────────────────────────────────────────────────────

import type { TimeEntry, IssueDependency, ActivityItem } from '../types';

export async function getTimeEntries(issueId: string): Promise<TimeEntry[]> {
  const { data } = await jiraDb
    .from('time_entries')
    .select('*')
    .eq('issue_id', issueId)
    .order('started_at', { ascending: false });
  return (data as TimeEntry[]) ?? [];
}

export async function startTimer(issueId: string, userId: string): Promise<TimeEntry | null> {
  // Stop any running timer for this user first
  await jiraDb
    .from('time_entries')
    .update({ stopped_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('stopped_at', null);

  const { data } = await jiraDb
    .from('time_entries')
    .insert({ issue_id: issueId, user_id: userId, started_at: new Date().toISOString() })
    .select()
    .single();
  return data as TimeEntry | null;
}

export async function stopTimer(issueId: string, userId: string, note?: string): Promise<void> {
  const { data: running } = await jiraDb
    .from('time_entries')
    .select('*')
    .eq('issue_id', issueId)
    .eq('user_id', userId)
    .is('stopped_at', null)
    .single();

  if (!running) return;
  const stoppedAt = new Date();
  const startedAt = new Date((running as TimeEntry).started_at);
  const durationSecs = Math.round((stoppedAt.getTime() - startedAt.getTime()) / 1000);

  await jiraDb
    .from('time_entries')
    .update({ stopped_at: stoppedAt.toISOString(), duration_secs: durationSecs, note: note ?? null })
    .eq('id', (running as TimeEntry).id);
}

export async function getRunningTimer(issueId: string, userId: string): Promise<TimeEntry | null> {
  const { data } = await jiraDb
    .from('time_entries')
    .select('*')
    .eq('issue_id', issueId)
    .eq('user_id', userId)
    .is('stopped_at', null)
    .maybeSingle();
  return data as TimeEntry | null;
}

export async function logManualTime(issueId: string, userId: string, durationSecs: number, note?: string): Promise<void> {
  const now = new Date();
  const started = new Date(now.getTime() - durationSecs * 1000);
  await jiraDb.from('time_entries').insert({
    issue_id: issueId,
    user_id: userId,
    started_at: started.toISOString(),
    stopped_at: now.toISOString(),
    duration_secs: durationSecs,
    note: note ?? null,
  });
}

export async function deleteTimeEntry(id: string): Promise<void> {
  await jiraDb.from('time_entries').delete().eq('id', id);
}

export function formatDuration(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ── Task Dependencies ─────────────────────────────────────────────────────────

export async function getDependencies(issueId: string): Promise<IssueDependency[]> {
  const { data } = await jiraDb
    .from('issue_dependencies')
    .select('*, depends_on:depends_on_id(id, ticket_id, title, status, type)')
    .eq('issue_id', issueId);
  return (data as IssueDependency[]) ?? [];
}

/** Dependencies for many issues in a single query. */
export async function getDependenciesForIssues(issueIds: string[]): Promise<IssueDependency[]> {
  if (issueIds.length === 0) return [];
  const { data } = await jiraDb
    .from('issue_dependencies')
    .select('*, depends_on:depends_on_id(id, ticket_id, title, status, type)')
    .in('issue_id', issueIds);
  return (data as IssueDependency[]) ?? [];
}

export async function addDependency(issueId: string, dependsOnId: string): Promise<void> {
  await jiraDb.from('issue_dependencies').upsert(
    { issue_id: issueId, depends_on_id: dependsOnId },
    { onConflict: 'issue_id,depends_on_id' }
  );
}

export async function removeDependency(id: string): Promise<void> {
  await jiraDb.from('issue_dependencies').delete().eq('id', id);
}

// ── Activity Feed ─────────────────────────────────────────────────────────────

export async function getActivityFeed(projectId: string, limit = 50): Promise<ActivityItem[]> {
  const { data } = await jiraDb
    .from('activity_feed')
    .select('*, issue:issue_id(ticket_id, title)')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data as ActivityItem[]) ?? [];
}

export async function logActivity(payload: {
  project_id: string;
  issue_id?: string;
  user_id?: string;
  actor_name: string;
  action: string;
  detail?: string;
}): Promise<void> {
  await jiraDb.from('activity_feed').insert(payload);
}

// ── Automation Rules ──────────────────────────────────────────────────────────
import type { AutomationRule, AutomationLog, AutomationTrigger, CustomFieldDef, CustomFieldValue } from '../types';
import { actionUpdate, ruleMatches, SCHEDULED_TRIGGERS, type AutomationIssue } from './automation';

export async function getAutomationRules(projectId: string): Promise<AutomationRule[]> {
  const { data } = await jiraDb.from('automation_rules').select('*')
    .eq('project_id', projectId).order('created_at');
  return (data as AutomationRule[]) ?? [];
}

export async function createAutomationRule(payload: Omit<AutomationRule, 'id' | 'run_count' | 'last_run_at' | 'created_at'>): Promise<AutomationRule | null> {
  const { data } = await jiraDb.from('automation_rules').insert(payload).select().single();
  return data as AutomationRule | null;
}

export async function updateAutomationRule(id: string, updates: Partial<AutomationRule>): Promise<void> {
  await jiraDb.from('automation_rules').update(updates).eq('id', id);
}

export async function deleteAutomationRule(id: string): Promise<void> {
  await jiraDb.from('automation_rules').delete().eq('id', id);
}

export async function getAutomationLogs(ruleId: string): Promise<AutomationLog[]> {
  const { data } = await jiraDb.from('automation_logs').select('*')
    .eq('rule_id', ruleId).order('ran_at', { ascending: false }).limit(20);
  return (data as AutomationLog[]) ?? [];
}

type RuleRunIssue = AutomationIssue & { ticket_id?: string; title?: string };

async function applyRule(rule: AutomationRule, issue: RuleRunIssue): Promise<void> {
  let detail: string;

  if (rule.action_type === 'notify') {
    detail = 'Notification sent';
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`⚙️ ${rule.name}`, {
        body: [issue.ticket_id, issue.title].filter(Boolean).join(': '),
        tag: `rule-${rule.id}-${issue.id}`,
      });
    }
  } else {
    const update = actionUpdate(rule);
    if (!update) {
      await jiraDb.from('automation_logs').insert({
        rule_id: rule.id, issue_id: issue.id, result: 'error', detail: 'Action is not fully configured',
      });
      return;
    }
    const { error } = await jiraDb.from('issues').update(update.fields).eq('id', issue.id);
    if (error) {
      await jiraDb.from('automation_logs').insert({
        rule_id: rule.id, issue_id: issue.id, result: 'error', detail: error.message,
      });
      return;
    }
    detail = update.detail;
  }

  await jiraDb.from('automation_logs').insert({ rule_id: rule.id, issue_id: issue.id, result: 'success', detail });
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
 * Runs the time-based rules ("stale in status", "due date reached") across the
 * project. There is no server-side scheduler, so the app calls this when it is
 * opened and periodically while it stays open. A rule is applied at most once
 * per issue until that issue changes again.
 */
export async function runScheduledAutomations(projectId: string): Promise<number> {
  const rules = (await getAutomationRules(projectId)).filter(
    (r) => r.is_active && (SCHEDULED_TRIGGERS as readonly string[]).includes(r.trigger_type)
  );
  if (rules.length === 0) return 0;

  const [{ data: issueRows }, { data: logRows }] = await Promise.all([
    jiraDb
      .from('issues')
      .select('id, ticket_id, title, status, priority, sprint_id, due_date, updated_at')
      .eq('project_id', projectId)
      .eq('is_archived', false),
    jiraDb
      .from('automation_logs')
      .select('rule_id, issue_id, ran_at')
      .in('rule_id', rules.map((r) => r.id))
      .eq('result', 'success'),
  ]);

  const lastRun = new Map<string, number>();
  for (const log of (logRows ?? []) as { rule_id: string; issue_id: string | null; ran_at: string }[]) {
    const key = `${log.rule_id}:${log.issue_id}`;
    lastRun.set(key, Math.max(lastRun.get(key) ?? 0, new Date(log.ran_at).getTime()));
  }

  let applied = 0;
  for (const rule of rules) {
    for (const issue of (issueRows ?? []) as RuleRunIssue[]) {
      if (!ruleMatches(rule, issue)) continue;
      const ranAt = lastRun.get(`${rule.id}:${issue.id}`);
      if (ranAt && ranAt >= new Date(issue.updated_at).getTime()) continue;
      await applyRule(rule, issue);
      applied++;
    }
  }
  return applied;
}

// ── Custom Fields ─────────────────────────────────────────────────────────────

export async function getCustomFieldDefs(projectId: string): Promise<CustomFieldDef[]> {
  const { data } = await jiraDb.from('custom_field_defs').select('*')
    .eq('project_id', projectId).order('order_rank');
  return (data as CustomFieldDef[]) ?? [];
}

export async function createCustomFieldDef(payload: Omit<CustomFieldDef, 'id' | 'created_at'>): Promise<CustomFieldDef | null> {
  const { data } = await jiraDb.from('custom_field_defs').insert(payload).select().single();
  return data as CustomFieldDef | null;
}

export async function updateCustomFieldDef(id: string, updates: Partial<CustomFieldDef>): Promise<void> {
  await jiraDb.from('custom_field_defs').update(updates).eq('id', id);
}

export async function deleteCustomFieldDef(id: string): Promise<void> {
  await jiraDb.from('custom_field_defs').delete().eq('id', id);
}

export async function getCustomFieldValues(issueId: string): Promise<CustomFieldValue[]> {
  const { data } = await jiraDb.from('custom_field_values')
    .select('*, field:field_id(*)')
    .eq('issue_id', issueId);
  return (data as CustomFieldValue[]) ?? [];
}

export async function upsertCustomFieldValue(issueId: string, fieldId: string, value: string): Promise<void> {
  await jiraDb.from('custom_field_values').upsert(
    { issue_id: issueId, field_id: fieldId, value, updated_at: new Date().toISOString() },
    { onConflict: 'issue_id,field_id' }
  );
}
