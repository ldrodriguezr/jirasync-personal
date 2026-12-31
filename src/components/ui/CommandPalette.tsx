import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { getOpenIssues } from '../../lib/db';
import { useUI } from '../../context/UIContext';
import { NAV } from '../layout/Sidebar';
import type { Issue } from '../../types';

interface Item {
  key: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

/** Ctrl+K: jump to a screen, create a task, or find an open task by title. */
export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { openIssue, openQuickAdd } = useUI();
  const [query, setQuery] = useState('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelected(0);
    getOpenIssues().then(setIssues);
    setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const actions: Item[] = [
      { key: 'new', label: 'Nueva tarea', hint: 'N', icon: <Plus size={14} />, run: () => openQuickAdd() },
      ...NAV.map(({ to, label, Icon }) => ({
        key: to, label: `Ir a ${label}`, icon: <Icon size={14} />, run: () => navigate(to),
      })),
    ].filter((a) => !q || a.label.toLowerCase().includes(q));

    const found: Item[] = (q ? issues.filter((i) => i.title.toLowerCase().includes(q) || i.ticket_id.toLowerCase().includes(q)) : [])
      .slice(0, 8)
      .map((i) => ({
        key: i.id, label: i.title, hint: i.ticket_id, icon: <Search size={14} />, run: () => openIssue(i.id),
      }));

    return [...found, ...actions];
  }, [query, issues, navigate, openIssue, openQuickAdd]);

  useEffect(() => { setSelected(0); }, [query]);

  if (!open) return null;

  const run = (item?: Item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] px-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscar"
        className="w-full max-w-lg bg-white dark:bg-gray-900 rounded-xl shadow-2xl overflow-hidden border border-gray-200 dark:border-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 border-b border-gray-100 dark:border-gray-800">
          <Search size={16} className="text-gray-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => Math.min(s + 1, items.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => Math.max(s - 1, 0)); }
              else if (e.key === 'Enter') run(items[selected]);
            }}
            placeholder="Buscar una tarea o una pantalla…"
            aria-label="Buscar"
            className="flex-1 py-3 text-sm !bg-transparent !border-0 focus:outline-none text-gray-900 dark:text-gray-100 placeholder-gray-400"
          />
        </div>
        <ul className="max-h-80 overflow-y-auto py-1">
          {items.length === 0 && <li className="px-4 py-6 text-sm text-center text-gray-400">Sin resultados</li>}
          {items.map((item, index) => (
            <li key={item.key}>
              <button
                onClick={() => run(item)}
                onMouseEnter={() => setSelected(index)}
                className={`w-full flex items-center gap-3 px-4 py-2 text-sm text-left
                  ${index === selected ? 'bg-blue-50 dark:bg-gray-800 text-blue-700 dark:text-blue-300' : 'text-gray-700 dark:text-gray-300'}`}
              >
                <span className="text-gray-400">{item.icon}</span>
                <span className="flex-1 truncate">{item.label}</span>
                {item.hint && <span className="text-[10px] font-mono text-gray-400">{item.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
