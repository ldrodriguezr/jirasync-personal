import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { createIssue, getCompletedSince, getOpenIssues, setIssueStatus } from '../lib/db';
import { dayFromToday, daysUntil } from '../lib/dates';
import { emitIssuesChanged } from '../lib/events';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { useIssuesRefresh } from '../hooks/useRealtimeIssues';
import PriorityIcon from '../components/issues/PriorityIcon';
import DueBadge from '../components/issues/DueBadge';
import { cardClass, inputClass } from '../components/ui/styles';
import { PRIORITY_ORDER, type Issue } from '../types';

const byPriority = (a: Issue, b: Issue) =>
  PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || (a.due_date ?? '').localeCompare(b.due_date ?? '');

function greeting(now: Date) {
  const h = now.getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

export default function TodayPage() {
  const { user, projects, activeProject } = useApp();
  const { openIssue } = useUI();
  const [open, setOpen] = useState<Issue[]>([]);
  const [doneToday, setDoneToday] = useState<Issue[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const [o, d] = await Promise.all([getOpenIssues(), getCompletedSince(midnight.toISOString())]);
    setOpen(o);
    setDoneToday(d);
    setLoaded(true);
  }, []);

  useEffect(() => { load(); }, [load]);
  useIssuesRefresh(load);

  const sections = useMemo(() => {
    const now = new Date();
    const overdue: Issue[] = [], today: Issue[] = [], inProgress: Issue[] = [], upcoming: Issue[] = [];
    for (const i of open) {
      const days = i.due_date ? daysUntil(i.due_date, now) : null;
      if (days !== null && days < 0) overdue.push(i);
      else if (days === 0) today.push(i);
      else if (i.status === 'in_progress') inProgress.push(i);
      else if (days !== null && days <= 7) upcoming.push(i);
    }
    return {
      overdue: overdue.sort(byPriority),
      today: today.sort(byPriority),
      inProgress: inProgress.sort(byPriority),
      upcoming: upcoming.sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')),
    };
  }, [open]);

  const projectOf = (id: string) => projects.find((p) => p.id === id);

  const complete = async (issue: Issue) => {
    // Optimistic: move it to "done today" right away, restore if the save fails.
    setOpen((prev) => prev.filter((i) => i.id !== issue.id));
    setDoneToday((prev) => [{ ...issue, status: 'done' }, ...prev]);
    await setIssueStatus(issue, 'done');
    emitIssuesChanged();
  };

  const reopen = async (issue: Issue) => {
    await setIssueStatus(issue, 'todo');
    emitIssuesChanged();
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const projectId = activeProject?.id ?? projects[0]?.id;
    if (!title.trim() || !projectId || saving) return;
    setSaving(true);
    const created = await createIssue({ project_id: projectId, title: title.trim(), due_date: dayFromToday(0) });
    setSaving(false);
    if (created) {
      setTitle('');
      emitIssuesChanged();
      inputRef.current?.focus();
    }
  };

  const pending = sections.overdue.length + sections.today.length;
  const dateText = new Date().toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });

  const Row = ({ issue, done = false }: { issue: Issue; done?: boolean }) => {
    const project = projectOf(issue.project_id);
    return (
      <li className="flex items-center gap-3 px-3 sm:px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800/60">
        <button
          onClick={() => (done ? reopen(issue) : complete(issue))}
          aria-label={done ? `Reabrir: ${issue.title}` : `Marcar como hecha: ${issue.title}`}
          className={`w-6 h-6 sm:w-5 sm:h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-colors
            ${done
              ? 'bg-green-500 border-green-500 text-white'
              : 'border-gray-300 dark:border-gray-600 text-transparent hover:border-green-500 hover:text-green-500'}`}
        >
          <Check size={12} strokeWidth={3} />
        </button>
        <button onClick={() => openIssue(issue.id)} className="flex-1 min-w-0 text-left">
          <span className={`block text-sm break-words ${done ? 'line-through text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-gray-100'}`}>
            {issue.title}
          </span>
          <span className="flex items-center gap-2 mt-0.5">
            {!done && <DueBadge issue={issue} />}
            {projects.length > 1 && project && (
              <span className="inline-flex items-center gap-1 text-[11px] text-gray-400 truncate">
                <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: project.color }} />
                {project.name}
              </span>
            )}
          </span>
        </button>
        {!done && <PriorityIcon priority={issue.priority} />}
      </li>
    );
  };

  const Section = ({ title: heading, issues, tone = '' }: { title: string; issues: Issue[]; tone?: string }) =>
    issues.length === 0 ? null : (
      <section>
        <h2 className={`px-1 mb-1.5 text-xs font-semibold uppercase tracking-wide ${tone || 'text-gray-500 dark:text-gray-400'}`}>
          {heading} <span className="font-normal">· {issues.length}</span>
        </h2>
        <ul className={`${cardClass} divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden`}>
          {issues.map((i) => <Row key={i.id} issue={i} />)}
        </ul>
      </section>
    );

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          {greeting(new Date())}{user?.full_name ? `, ${user.full_name.split(' ')[0]}` : ''}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 first-letter:uppercase">
          {dateText}
          {loaded && ` · ${pending === 0 ? 'nada pendiente para hoy' : `${pending} pendiente${pending > 1 ? 's' : ''}`}`}
          {doneToday.length > 0 && ` · ${doneToday.length} hecha${doneToday.length > 1 ? 's' : ''}`}
        </p>
      </header>

      {loaded && projects.length === 0 ? (
        <div className={`${cardClass} p-6 text-center`}>
          <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">Para empezar, creá tu primer proyecto.</p>
          <Link to="/proyectos" className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline">Ir a Proyectos</Link>
        </div>
      ) : (
        <form onSubmit={add} className="flex gap-2">
          <input
            ref={inputRef}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Agregar una tarea para hoy…"
            aria-label="Agregar una tarea para hoy"
            className={`${inputClass} py-2.5`}
          />
          <button
            type="submit"
            disabled={!title.trim() || saving}
            aria-label="Agregar"
            className="px-3 rounded-lg bg-blue-600 text-white disabled:opacity-40 hover:bg-blue-700 transition-colors"
          >
            <Plus size={18} />
          </button>
        </form>
      )}

      {!loaded && (
        <div className="flex justify-center py-10">
          <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      <Section title="Vencidas" issues={sections.overdue} tone="text-red-600 dark:text-red-400" />
      <Section title="Hoy" issues={sections.today} />
      <Section title="En curso" issues={sections.inProgress} />
      <Section title="Próximos 7 días" issues={sections.upcoming} />

      {loaded && projects.length > 0 && pending === 0 && sections.inProgress.length === 0 && (
        <p className="text-center text-sm text-gray-400 py-6">
          {doneToday.length > 0 ? 'Todo listo por hoy. 🎉' : 'No hay nada para hoy. Agregá algo arriba o revisá el tablero.'}
        </p>
      )}

      {doneToday.length > 0 && (
        <section>
          <button
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
            className="px-1 mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            Hechas hoy · {doneToday.length} {showDone ? '▾' : '▸'}
          </button>
          {showDone && (
            <ul className={`${cardClass} divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden`}>
              {doneToday.map((i) => <Row key={i.id} issue={i} done />)}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
