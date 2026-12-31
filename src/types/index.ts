// ── Enums ─────────────────────────────────────────────────────────────────────

export type IssueStatus = 'backlog' | 'todo' | 'in_progress' | 'review' | 'done';
export type Priority = 'highest' | 'high' | 'medium' | 'low' | 'lowest';
export type Recurrence = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

// ── DB entities ───────────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  timezone?: string;
  digest_enabled?: boolean;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  key: string;
  description: string | null;
  owner_id: string;
  color: string;
  created_at: string;
}

export interface Issue {
  id: string;
  project_id: string;
  ticket_id: string;
  title: string;
  description: string | null;
  status: IssueStatus;
  priority: Priority;
  due_date: string | null;
  tag: string | null;
  recurrence: Recurrence | null;
  order_rank: number;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  // Joined
  checklists?: IssueChecklist[];
  links?: IssueLink[];
  comments?: IssueComment[];
}

export interface IssueChecklist {
  id: string;
  issue_id: string;
  text: string;
  is_completed: boolean;
  order_rank: number;
  created_at: string;
}

export interface IssueLink {
  id: string;
  issue_id: string;
  url: string;
  label: string | null;
  created_at: string;
}

export interface IssueComment {
  id: string;
  issue_id: string;
  author_id: string | null;
  author_name: string;
  body: string;
  is_system: boolean;
  created_at: string;
}

export interface ProjectTag {
  id: string;
  project_id: string;
  name: string;
  color: string;
  created_at: string;
}

export interface TimeEntry {
  id: string;
  issue_id: string;
  user_id: string;
  started_at: string;
  stopped_at: string | null;
  duration_secs: number | null;
  note: string | null;
  created_at: string;
}

export interface IssueDependency {
  id: string;
  issue_id: string;
  depends_on_id: string;
  depends_on?: Pick<Issue, 'id' | 'ticket_id' | 'title' | 'status'>;
  created_at: string;
}

// ── Automations ───────────────────────────────────────────────────────────────

export type AutomationTrigger =
  | 'status_changed'
  | 'priority_changed'
  | 'due_date_reached'
  | 'days_in_status'
  | 'issue_created';

export type AutomationAction = 'change_status' | 'change_priority' | 'notify';

export interface AutomationRule {
  id: string;
  project_id: string;
  name: string;
  is_active: boolean;
  trigger_type: AutomationTrigger;
  trigger_value: Record<string, unknown> | null;
  action_type: AutomationAction;
  action_value: Record<string, unknown> | null;
  run_count: number;
  last_run_at: string | null;
  created_at: string;
}

// ── Labels (Spanish UI) ───────────────────────────────────────────────────────

export const STATUSES: { value: IssueStatus; label: string; dot: string }[] = [
  { value: 'backlog',     label: 'Bandeja',   dot: 'bg-gray-400' },
  { value: 'todo',        label: 'Por hacer', dot: 'bg-slate-400' },
  { value: 'in_progress', label: 'En curso',  dot: 'bg-blue-500' },
  { value: 'review',      label: 'En espera', dot: 'bg-purple-500' },
  { value: 'done',        label: 'Hecho',     dot: 'bg-green-500' },
];

export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.value, s.label])) as Record<IssueStatus, string>;

export const PRIORITIES: { value: Priority; label: string; color: string }[] = [
  { value: 'highest', label: 'Muy alta', color: 'text-red-600 dark:text-red-400' },
  { value: 'high',    label: 'Alta',     color: 'text-orange-500 dark:text-orange-400' },
  { value: 'medium',  label: 'Media',    color: 'text-yellow-500 dark:text-yellow-400' },
  { value: 'low',     label: 'Baja',     color: 'text-blue-500 dark:text-blue-400' },
  { value: 'lowest',  label: 'Muy baja', color: 'text-gray-400' },
];

export const PRIORITY_LABEL = Object.fromEntries(PRIORITIES.map((p) => [p.value, p.label])) as Record<Priority, string>;
export const PRIORITY_ORDER = Object.fromEntries(PRIORITIES.map((p, i) => [p.value, i])) as Record<Priority, number>;

export const RECURRENCES: { value: Recurrence; label: string }[] = [
  { value: 'daily',    label: 'Cada día' },
  { value: 'weekdays', label: 'Lunes a viernes' },
  { value: 'weekly',   label: 'Cada semana' },
  { value: 'monthly',  label: 'Cada mes' },
  { value: 'yearly',   label: 'Cada año' },
];

export const RECURRENCE_LABEL = Object.fromEntries(RECURRENCES.map((r) => [r.value, r.label])) as Record<Recurrence, string>;
