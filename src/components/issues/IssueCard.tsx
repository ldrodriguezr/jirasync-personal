import React from 'react';
import { CheckSquare } from 'lucide-react';
import type { Issue } from '../../types';
import PriorityIcon from './PriorityIcon';
import DueBadge from './DueBadge';

/** Card shown in a board column. */
export default function IssueCard({ issue, onClick }: { issue: Issue; onClick: () => void }) {
  const done = issue.status === 'done';
  return (
    <div
      onClick={onClick}
      className={`bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3 shadow-sm
        hover:shadow-md hover:border-blue-300 dark:hover:border-blue-500 transition-all cursor-pointer
        ${issue.is_archived ? 'opacity-60' : ''}`}
    >
      <p className={`text-sm leading-snug break-words ${done ? 'line-through text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}>
        {issue.title}
      </p>
      <div className="flex items-center gap-2 mt-2">
        <PriorityIcon priority={issue.priority} />
        <DueBadge issue={issue} />
        {issue.tag && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 truncate max-w-[7rem]">
            {issue.tag}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1 text-[10px] font-mono text-gray-400">
          <CheckSquare size={10} aria-hidden="true" />
          {issue.ticket_id}
        </span>
      </div>
    </div>
  );
}
