import type { AutomationRule } from '../types';

export interface AutomationIssue {
  id: string;
  status: string;
  priority: string;
  sprint_id: string | null;
  due_date?: string | null;
  updated_at: string;
}

const DAY_MS = 86_400_000;

/** Triggers that depend on the passage of time rather than on a user action. */
export const SCHEDULED_TRIGGERS = ['days_in_status', 'due_date_reached'] as const;

/** Whether `rule` should fire for `issue`. Pure, so it can be unit-tested. */
export function ruleMatches(
  rule: Pick<AutomationRule, 'trigger_type' | 'trigger_value'>,
  issue: AutomationIssue,
  meta: Record<string, unknown> = {},
  now: Date = new Date()
): boolean {
  const tv = rule.trigger_value ?? {};

  switch (rule.trigger_type) {
    case 'status_changed':
      return (!tv['from'] || tv['from'] === meta['from']) && (!tv['to'] || tv['to'] === meta['to']);
    case 'priority_changed':
      return !tv['to'] || tv['to'] === meta['to'];
    case 'issue_created':
    case 'assigned_to':
    case 'sprint_ended':
      return true;
    case 'due_date_reached': {
      if (!issue.due_date || issue.status === 'done') return false;
      // due_date is a calendar day; it is "reached" once that local day has started.
      return new Date(`${issue.due_date}T00:00:00`).getTime() <= now.getTime();
    }
    case 'days_in_status': {
      const days = Number(tv['days'] ?? 3);
      if (tv['status'] !== issue.status) return false;
      return (now.getTime() - new Date(issue.updated_at).getTime()) / DAY_MS >= days;
    }
    default:
      return false;
  }
}

/** Fields to write on the issue for a rule's action, or null when there is nothing to write. */
export function actionUpdate(
  rule: Pick<AutomationRule, 'action_type' | 'action_value'>
): { fields: Record<string, unknown>; detail: string } | null {
  const av = rule.action_value ?? {};
  switch (rule.action_type) {
    case 'change_status':
      return av['status'] ? { fields: { status: av['status'] }, detail: `Changed status to ${av['status']}` } : null;
    case 'change_priority':
      return av['priority'] ? { fields: { priority: av['priority'] }, detail: `Changed priority to ${av['priority']}` } : null;
    case 'move_to_sprint':
      return av['sprint_id'] ? { fields: { sprint_id: av['sprint_id'] }, detail: 'Moved to sprint' } : null;
    case 'assign_to':
      return av['user_id'] ? { fields: { assignee_id: av['user_id'] }, detail: 'Assigned to user' } : null;
    default:
      return null;
  }
}
