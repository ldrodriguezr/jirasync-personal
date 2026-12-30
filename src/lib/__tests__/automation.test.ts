import { describe, expect, it } from 'vitest';
import { actionUpdate, ruleMatches, type AutomationIssue } from '../automation';

const now = new Date(2026, 0, 15, 12, 0);
const issue = (over: Partial<AutomationIssue> = {}): AutomationIssue => ({
  id: 'i1',
  status: 'in_progress',
  priority: 'medium',
  sprint_id: null,
  due_date: null,
  updated_at: new Date(2026, 0, 10, 12, 0).toISOString(),
  ...over,
});

describe('ruleMatches', () => {
  it('status_changed honours from/to and treats missing values as "any"', () => {
    const rule = { trigger_type: 'status_changed' as const, trigger_value: { to: 'done' } };
    expect(ruleMatches(rule, issue(), { from: 'todo', to: 'done' }, now)).toBe(true);
    expect(ruleMatches(rule, issue(), { from: 'todo', to: 'review' }, now)).toBe(false);
  });

  it('days_in_status needs the right status and enough days', () => {
    const rule = { trigger_type: 'days_in_status' as const, trigger_value: { days: 3, status: 'in_progress' } };
    expect(ruleMatches(rule, issue(), {}, now)).toBe(true);
    expect(ruleMatches(rule, issue({ status: 'todo' }), {}, now)).toBe(false);
    expect(ruleMatches(rule, issue({ updated_at: new Date(2026, 0, 14).toISOString() }), {}, now)).toBe(false);
  });

  it('due_date_reached fires from the due day on, never for done issues', () => {
    const rule = { trigger_type: 'due_date_reached' as const, trigger_value: null };
    expect(ruleMatches(rule, issue({ due_date: '2026-01-15' }), {}, now)).toBe(true);
    expect(ruleMatches(rule, issue({ due_date: '2026-01-16' }), {}, now)).toBe(false);
    expect(ruleMatches(rule, issue({ due_date: '2026-01-01', status: 'done' }), {}, now)).toBe(false);
    expect(ruleMatches(rule, issue(), {}, now)).toBe(false);
  });
});

describe('actionUpdate', () => {
  it('builds the update for a configured action', () => {
    expect(actionUpdate({ action_type: 'change_status', action_value: { status: 'done' } })?.fields)
      .toEqual({ status: 'done' });
  });

  it('refuses half-configured actions instead of writing nulls', () => {
    expect(actionUpdate({ action_type: 'assign_to', action_value: {} })).toBeNull();
    expect(actionUpdate({ action_type: 'move_to_sprint', action_value: { sprint_id: '' } })).toBeNull();
  });
});
