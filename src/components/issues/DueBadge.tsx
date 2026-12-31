import React from 'react';
import { CalendarDays, Repeat } from 'lucide-react';
import { dueLabel, daysUntil } from '../../lib/dates';
import type { Issue } from '../../types';

/** Due date chip: red when overdue, amber when due today. */
export default function DueBadge({ issue }: { issue: Pick<Issue, 'due_date' | 'status' | 'recurrence'> }) {
  if (!issue.due_date && !issue.recurrence) return null;
  const days = issue.due_date ? daysUntil(issue.due_date) : null;
  const open = issue.status !== 'done';
  const tone =
    open && days !== null && days < 0
      ? 'text-red-600 dark:text-red-400'
      : open && days === 0
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-gray-500 dark:text-gray-400';

  return (
    <span className={`inline-flex items-center gap-1 text-xs whitespace-nowrap ${tone}`}>
      {issue.due_date && (
        <>
          <CalendarDays size={12} aria-hidden="true" />
          {dueLabel(issue.due_date)}
        </>
      )}
      {issue.recurrence && <Repeat size={11} aria-label="Se repite" />}
    </span>
  );
}
