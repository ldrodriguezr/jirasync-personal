import React, { useEffect, useState } from 'react';
import { ExternalLink, Play, Square, X } from 'lucide-react';
import {
  addDependency, addLink, deleteLink, deleteTimeEntry, formatDuration, getDependencies,
  getIssues, getTimeEntries, logManualTime, removeDependency,
} from '../../../lib/db';
import { safeHref } from '../../../lib/markdown';
import { useTimeTracker } from '../../../hooks/useTimeTracker';
import { inputClass } from '../../ui/styles';
import { STATUS_LABEL, type Issue, type IssueDependency, type Profile, type TimeEntry } from '../../../types';

const heading = 'text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2';
const removeBtn = 'p-1 text-gray-400 hover:text-red-500';

function Links({ issue, onChanged }: { issue: Issue; onChanged: () => void }) {
  const [url, setUrl] = useState('');
  const add = async () => {
    const value = url.trim();
    if (!value) return;
    await addLink(issue.id, /^[a-z]+:/i.test(value) ? value : `https://${value}`);
    setUrl('');
    onChanged();
  };
  return (
    <div>
      <h3 className={heading}>Enlaces</h3>
      <ul className="space-y-1">
        {(issue.links ?? []).map((l) => (
          <li key={l.id} className="flex items-center gap-2 text-sm">
            <ExternalLink size={12} className="text-gray-400 flex-shrink-0" aria-hidden="true" />
            <a href={safeHref(l.url)} target="_blank" rel="noopener noreferrer" className="flex-1 truncate text-blue-600 dark:text-blue-400 hover:underline">
              {l.label || l.url}
            </a>
            <button onClick={async () => { await deleteLink(l.id); onChanged(); }} className={removeBtn} aria-label="Quitar enlace">
              <X size={13} />
            </button>
          </li>
        ))}
      </ul>
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
        placeholder="Pegar un enlace y Enter"
        className={`${inputClass} !py-1.5 mt-2`}
      />
    </div>
  );
}

function Time({ issue, user }: { issue: Issue; user: Profile }) {
  const timer = useTimeTracker(issue.id, user.id);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [minutes, setMinutes] = useState('');

  const load = () => getTimeEntries(issue.id).then(setEntries);
  useEffect(() => { load(); }, [issue.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = entries.reduce((sum, e) => sum + (e.duration_secs ?? 0), 0);
  const addManual = async () => {
    const mins = Number(minutes);
    if (!mins || mins <= 0) return;
    await logManualTime(issue.id, user.id, Math.round(mins * 60));
    setMinutes('');
    load();
  };

  return (
    <div>
      <h3 className={heading}>Tiempo {total > 0 && <span className="normal-case font-normal">· {formatDuration(total)}</span>}</h3>
      <div className="flex items-center gap-2">
        <button
          onClick={async () => { await (timer.running ? timer.stop() : timer.start()); load(); }}
          disabled={timer.loading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white
            ${timer.running ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}`}
        >
          {timer.running ? <><Square size={12} /> Detener · {timer.elapsedFormatted}</> : <><Play size={12} /> Iniciar</>}
        </button>
        <input
          type="number"
          min="1"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addManual(); }}
          placeholder="min a mano"
          aria-label="Minutos a registrar"
          className={`${inputClass} !w-28 !py-1.5`}
        />
      </div>
      <ul className="mt-2 space-y-1">
        {entries.filter((e) => e.stopped_at).slice(0, 5).map((e) => (
          <li key={e.id} className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <span className="flex-1">
              {new Date(e.started_at).toLocaleDateString('es', { day: 'numeric', month: 'short' })} · {formatDuration(e.duration_secs ?? 0)}
            </span>
            <button onClick={async () => { await deleteTimeEntry(e.id); load(); }} className={removeBtn} aria-label="Borrar registro de tiempo">
              <X size={12} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Blockers({ issue }: { issue: Issue }) {
  const [deps, setDeps] = useState<IssueDependency[]>([]);
  const [candidates, setCandidates] = useState<Issue[]>([]);

  const load = () => getDependencies(issue.id).then(setDeps);
  useEffect(() => {
    load();
    getIssues(issue.project_id).then((all) => setCandidates(all.filter((i) => i.id !== issue.id && i.status !== 'done')));
  }, [issue.id, issue.project_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const available = candidates.filter((c) => !deps.some((d) => d.depends_on_id === c.id));

  return (
    <div>
      <h3 className={heading}>Bloqueada por</h3>
      <ul className="space-y-1">
        {deps.map((d) => (
          <li key={d.id} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <span className={`flex-1 truncate ${d.depends_on?.status === 'done' ? 'line-through text-gray-400' : ''}`}>
              {d.depends_on?.title ?? d.depends_on_id}
            </span>
            {d.depends_on && <span className="text-[10px] text-gray-400">{STATUS_LABEL[d.depends_on.status]}</span>}
            <button onClick={async () => { await removeDependency(d.id); load(); }} className={removeBtn} aria-label="Quitar bloqueo">
              <X size={13} />
            </button>
          </li>
        ))}
      </ul>
      {available.length > 0 && (
        <select
          value=""
          onChange={async (e) => { if (e.target.value && await addDependency(issue.id, e.target.value)) load(); }}
          aria-label="Agregar tarea que la bloquea"
          className={`${inputClass} !py-1.5 mt-2`}
        >
          <option value="">Agregar tarea que la bloquea…</option>
          {available.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      )}
    </div>
  );
}

/** Rarely used extras, shown collapsed by default in the task dialog. */
export default function ExtrasSection({ issue, user, onChanged }: { issue: Issue; user: Profile; onChanged: () => void }) {
  return (
    <div className="space-y-5">
      <Links issue={issue} onChanged={onChanged} />
      <Time issue={issue} user={user} />
      <Blockers issue={issue} />
    </div>
  );
}
