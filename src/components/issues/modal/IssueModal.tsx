import React, { useCallback, useEffect, useState } from 'react';
import { Archive, ArchiveRestore, ChevronDown, ChevronRight, Eye, Pencil, Trash2, X } from 'lucide-react';
import { deleteIssue, getIssue, getProjectTags, runAutomations, setIssueStatus, updateIssue } from '../../../lib/db';
import { renderMarkdown } from '../../../lib/markdown';
import { dayFromToday } from '../../../lib/dates';
import { emitIssuesChanged } from '../../../lib/events';
import { useApp } from '../../../context/AppContext';
import { iconButtonClass, inputClass, labelClass } from '../../ui/styles';
import {
  PRIORITIES, RECURRENCES, STATUSES,
  type Issue, type IssueStatus, type Priority, type ProjectTag, type Recurrence,
} from '../../../types';
import ChecklistSection from './ChecklistSection';
import NotesSection from './NotesSection';
import ExtrasSection from './ExtrasSection';

export default function IssueModal({ issueId, onClose }: { issueId: string; onClose: () => void }) {
  const { user, projects } = useApp();
  const [issue, setIssue] = useState<Issue | null>(null);
  const [missing, setMissing] = useState(false);
  const [tags, setTags] = useState<ProjectTag[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [editingDesc, setEditingDesc] = useState(false);
  const [showExtras, setShowExtras] = useState(false);

  const load = useCallback(async () => {
    const data = await getIssue(issueId);
    if (!data) { setMissing(true); return; }
    setIssue(data);
    setTitle(data.title);
    setDescription(data.description ?? '');
  }, [issueId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (issue?.project_id) getProjectTags(issue.project_id).then(setTags);
  }, [issue?.project_id]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const patch = async (fields: Parameters<typeof updateIssue>[1]) => {
    if (!issue) return;
    await updateIssue(issue.id, fields);
    await load();
    emitIssuesChanged();
  };

  const changeStatus = async (status: IssueStatus) => {
    if (!issue) return;
    await setIssueStatus(issue, status);
    await load();
    emitIssuesChanged();
  };

  const changePriority = async (priority: Priority) => {
    if (!issue || priority === issue.priority) return;
    if (await updateIssue(issue.id, { priority })) {
      await runAutomations(issue.project_id, { ...issue, priority }, 'priority_changed', { from: issue.priority, to: priority });
    }
    await load();
    emitIssuesChanged();
  };

  const saveText = () => {
    if (!issue) return;
    const cleanTitle = title.trim() || issue.title;
    setTitle(cleanTitle);
    if (cleanTitle !== issue.title || description !== (issue.description ?? '')) {
      patch({ title: cleanTitle, description: description || null });
    }
  };

  const remove = async () => {
    if (!issue || !confirm(`¿Borrar "${issue.title}"? No se puede deshacer.`)) return;
    if (await deleteIssue(issue.id)) {
      emitIssuesChanged();
      onClose();
    }
  };

  const project = projects.find((p) => p.id === issue?.project_id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:pt-10 sm:pb-6 sm:px-4 bg-black/50 backdrop-blur-sm sm:overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalle de la tarea"
        className="w-full sm:max-w-3xl max-h-[94dvh] sm:max-h-none flex flex-col bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 sm:px-5 py-3 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          {project && <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ backgroundColor: project.color }} />}
          <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
            {project?.name}{issue ? ` · ${issue.ticket_id}` : ''}
          </span>
          {issue?.is_archived && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
              ARCHIVADA
            </span>
          )}
          <div className="flex-1" />
          {issue && (
            <>
              <button
                onClick={() => patch({ is_archived: !issue.is_archived })}
                className={iconButtonClass}
                title={issue.is_archived ? 'Desarchivar' : 'Archivar'}
                aria-label={issue.is_archived ? 'Desarchivar' : 'Archivar'}
              >
                {issue.is_archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
              </button>
              <button onClick={remove} className={`${iconButtonClass} hover:!text-red-600`} title="Borrar" aria-label="Borrar tarea">
                <Trash2 size={16} />
              </button>
            </>
          )}
          <button onClick={onClose} className={iconButtonClass} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        {missing && <p className="p-8 text-sm text-center text-gray-500">Esta tarea ya no existe.</p>}
        {!issue && !missing && (
          <div className="p-10 flex justify-center">
            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {issue && user && (
          <>
            <textarea
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={saveText}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
              rows={title.length > 60 ? 2 : 1}
              aria-label="Título"
              className="flex-shrink-0 mx-4 sm:mx-5 mt-3 mb-1 w-auto resize-none bg-transparent text-lg font-semibold text-gray-900 dark:text-gray-100 border border-transparent rounded-lg px-2 py-1
                hover:border-gray-200 dark:hover:border-gray-700 focus:border-blue-500 focus:outline-none"
            />
          <div className="flex flex-col sm:flex-row overflow-y-auto sm:overflow-visible sm:border-t border-gray-100 dark:border-gray-800 sm:mt-2">
            {/* Main column */}
            <div className="flex-1 min-w-0 px-4 sm:px-5 py-4 space-y-5 sm:border-r border-gray-100 dark:border-gray-800">
              <section>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Descripción</h3>
                  <button
                    onClick={() => { if (editingDesc) saveText(); setEditingDesc((v) => !v); }}
                    className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    {editingDesc ? <><Eye size={12} /> Listo</> : <><Pencil size={12} /> Editar</>}
                  </button>
                </div>
                {editingDesc ? (
                  <textarea
                    autoFocus
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    onBlur={saveText}
                    rows={5}
                    placeholder="Detalles… (admite Markdown)"
                    className={`${inputClass} resize-y`}
                  />
                ) : description ? (
                  <div
                    className="markdown text-sm text-gray-700 dark:text-gray-300 break-words"
                    onClick={(e) => { if ((e.target as HTMLElement).tagName !== 'A') setEditingDesc(true); }}
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(description) }}
                  />
                ) : (
                  <button onClick={() => setEditingDesc(true)} className="text-sm text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                    Agregar descripción…
                  </button>
                )}
              </section>

              <ChecklistSection issue={issue} onChanged={load} />
              <NotesSection issue={issue} user={user} onChanged={load} />

              <section>
                <button
                  onClick={() => setShowExtras((v) => !v)}
                  aria-expanded={showExtras}
                  className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                >
                  {showExtras ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  Enlaces, tiempo y bloqueos
                </button>
                {showExtras && <div className="mt-3"><ExtrasSection issue={issue} user={user} onChanged={load} /></div>}
              </section>
            </div>

            {/* Details column (first on phones) */}
            <div className="order-first sm:order-none sm:w-60 flex-shrink-0 px-4 sm:px-5 py-4 grid grid-cols-2 sm:grid-cols-1 gap-3 content-start bg-gray-50 dark:bg-gray-950/40 border-b sm:border-b-0 border-gray-100 dark:border-gray-800">
              <label>
                <span className={labelClass}>Estado</span>
                <select value={issue.status} onChange={(e) => changeStatus(e.target.value as IssueStatus)} className={inputClass}>
                  {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
              <label>
                <span className={labelClass}>Prioridad</span>
                <select value={issue.priority} onChange={(e) => changePriority(e.target.value as Priority)} className={inputClass}>
                  {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </label>
              <div className="col-span-2 sm:col-span-1">
                <span className={labelClass}>Fecha</span>
                <input
                  type="date"
                  value={issue.due_date ?? ''}
                  onChange={(e) => patch({ due_date: e.target.value || null })}
                  aria-label="Fecha"
                  className={inputClass}
                />
                <div className="flex gap-1.5 mt-1.5">
                  {[['Hoy', dayFromToday(0)], ['Mañana', dayFromToday(1)], ['Quitar', '']].map(([label, value]) => (
                    <button
                      key={label}
                      onClick={() => patch({ due_date: value || null })}
                      className="px-2 py-0.5 rounded-full text-[11px] border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                <span className={labelClass}>Se repite</span>
                <select
                  value={issue.recurrence ?? ''}
                  onChange={(e) => patch({ recurrence: (e.target.value || null) as Recurrence | null })}
                  className={inputClass}
                >
                  <option value="">No</option>
                  {RECURRENCES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </label>
              <label>
                <span className={labelClass}>Etiqueta</span>
                <select value={issue.tag ?? ''} onChange={(e) => patch({ tag: e.target.value || null })} className={inputClass}>
                  <option value="">Ninguna</option>
                  {issue.tag && !tags.some((t) => t.name === issue.tag) && <option value={issue.tag}>{issue.tag}</option>}
                  {tags.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                </select>
              </label>
              {issue.recurrence && (
                <p className="col-span-2 sm:col-span-1 text-[11px] text-gray-500 dark:text-gray-400">
                  Al marcarla como hecha se crea sola la siguiente.
                </p>
              )}
            </div>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
