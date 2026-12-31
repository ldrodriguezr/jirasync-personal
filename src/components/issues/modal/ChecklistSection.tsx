import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { addChecklist, deleteChecklist, toggleChecklist } from '../../../lib/db';
import { inputClass } from '../../ui/styles';
import type { Issue } from '../../../types';

export default function ChecklistSection({ issue, onChanged }: { issue: Issue; onChanged: () => void }) {
  const [text, setText] = useState('');
  const items = [...(issue.checklists ?? [])].sort(
    (a, b) => a.order_rank - b.order_rank || a.created_at.localeCompare(b.created_at)
  );
  const done = items.filter((c) => c.is_completed).length;

  const add = async () => {
    if (!text.trim()) return;
    await addChecklist(issue.id, text.trim(), items.length);
    setText('');
    onChanged();
  };

  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Pasos</h3>
        {items.length > 0 && <span className="text-xs text-gray-400">{done}/{items.length}</span>}
      </div>
      {items.length > 0 && (
        <div className="h-1 rounded bg-gray-200 dark:bg-gray-800 mb-2 overflow-hidden">
          <div className="h-full bg-green-500 transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      )}
      <ul className="space-y-1">
        {items.map((c) => (
          <li key={c.id} className="group flex items-center gap-2">
            <input
              type="checkbox"
              checked={c.is_completed}
              onChange={async () => { await toggleChecklist(c.id, !c.is_completed); onChanged(); }}
              className="w-4 h-4 rounded accent-blue-600 flex-shrink-0"
              aria-label={c.text}
            />
            <span className={`flex-1 text-sm break-words ${c.is_completed ? 'line-through text-gray-400' : 'text-gray-800 dark:text-gray-200'}`}>
              {c.text}
            </span>
            <button
              onClick={async () => { await deleteChecklist(c.id); onChanged(); }}
              className="p-1 text-gray-400 hover:text-red-500 sm:opacity-0 group-hover:opacity-100 focus:opacity-100"
              aria-label={`Quitar paso: ${c.text}`}
            >
              <X size={13} />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2 mt-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
          placeholder="Agregar un paso…"
          className={`${inputClass} !py-1.5`}
        />
        <button onClick={add} disabled={!text.trim()} className="px-2 text-blue-600 dark:text-blue-400 disabled:text-gray-300 dark:disabled:text-gray-600" aria-label="Agregar paso">
          <Plus size={16} />
        </button>
      </div>
    </section>
  );
}
