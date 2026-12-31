import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getIssues } from '../lib/db';
import { formatDay } from '../lib/dates';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { useIssuesRefresh } from '../hooks/useRealtimeIssues';
import NoProject from '../components/layout/NoProject';
import { iconButtonClass } from '../components/ui/styles';
import type { Issue } from '../types';

const WEEKDAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

export default function CalendarPage() {
  const { activeProject } = useApp();
  const { openIssue, openQuickAdd } = useUI();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const projectId = activeProject?.id;

  const load = useCallback(async () => {
    if (projectId) setIssues(await getIssues(projectId));
  }, [projectId]);
  useEffect(() => { setIssues([]); load(); }, [load]);
  useIssuesRefresh(load);

  // Six weeks starting on the Monday on or before the 1st.
  const days = useMemo(() => {
    const offset = (month.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), 1 - offset + i));
  }, [month]);

  const byDay = useMemo(() => {
    const map = new Map<string, Issue[]>();
    for (const i of issues) {
      if (!i.due_date) continue;
      const key = i.due_date.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), i]);
    }
    return map;
  }, [issues]);

  if (!activeProject) return <NoProject />;

  const todayKey = formatDay(new Date());
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <div className="flex flex-col h-full p-3 sm:p-6">
      <div className="flex items-center gap-2 mb-3">
        <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100 first-letter:uppercase mr-auto">
          {month.toLocaleDateString('es', { month: 'long', year: 'numeric' })}
        </h1>
        <button onClick={() => shift(-1)} className={iconButtonClass} aria-label="Mes anterior"><ChevronLeft size={18} /></button>
        <button
          onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}
          className="px-2.5 py-1 text-xs rounded-md border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          Hoy
        </button>
        <button onClick={() => shift(1)} className={iconButtonClass} aria-label="Mes siguiente"><ChevronRight size={18} /></button>
      </div>

      <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-gray-500 dark:text-gray-400 mb-1">
        {WEEKDAYS.map((d) => <div key={d}>{d}</div>)}
      </div>

      <div className="flex-1 grid grid-cols-7 grid-rows-6 gap-px bg-gray-200 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden min-h-[28rem]">
        {days.map((day) => {
          const key = formatDay(day);
          const list = byDay.get(key) ?? [];
          const inMonth = day.getMonth() === month.getMonth();
          return (
            <div
              key={key}
              onClick={() => openQuickAdd({ dueDate: key, projectId })}
              className={`min-w-0 p-1 cursor-pointer hover:bg-blue-50 dark:hover:bg-gray-800
                ${inMonth ? 'bg-white dark:bg-gray-900' : 'bg-gray-50 dark:bg-gray-950'}`}
            >
              <div className="flex justify-end">
                <span className={`text-xs w-6 h-6 flex items-center justify-center rounded-full
                  ${key === todayKey ? 'bg-blue-600 text-white font-semibold' : inMonth ? 'text-gray-700 dark:text-gray-300' : 'text-gray-400 dark:text-gray-600'}`}>
                  {day.getDate()}
                </span>
              </div>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((i) => (
                  <button
                    key={i.id}
                    onClick={(e) => { e.stopPropagation(); openIssue(i.id); }}
                    title={i.title}
                    className={`block w-full truncate text-left text-[10px] sm:text-[11px] px-1 py-0.5 rounded
                      ${i.status === 'done'
                        ? 'line-through text-gray-400 bg-gray-100 dark:bg-gray-800'
                        : key < todayKey
                          ? 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200'}`}
                  >
                    {i.title}
                  </button>
                ))}
                {list.length > 3 && <p className="text-[10px] text-gray-400 px-1">+{list.length - 3} más</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
