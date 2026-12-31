import React, { useEffect, useRef, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { inputClass } from '../ui/styles';
import { useApp } from '../../context/AppContext';
import type { QuickAddDefaults } from '../../context/UIContext';
import { createIssue } from '../../lib/db';
import { dayFromToday } from '../../lib/dates';
import { emitIssuesChanged } from '../../lib/events';

interface QuickAddProps {
  open: boolean;
  defaults?: QuickAddDefaults;
  onClose: () => void;
}

/** Fast capture: type a title, press Enter. Shift+Enter saves and keeps the dialog open. */
export default function QuickAdd({ open, defaults, onClose }: QuickAddProps) {
  const { projects, activeProject } = useApp();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState<string>('');
  const [projectId, setProjectId] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setSavedCount(0);
    setDueDate(defaults?.dueDate === undefined ? dayFromToday(0) : defaults.dueDate ?? '');
    setProjectId(defaults?.projectId ?? activeProject?.id ?? projects[0]?.id ?? '');
    setTimeout(() => inputRef.current?.focus(), 30);
  }, [open, defaults, activeProject, projects]);

  const save = async (keepOpen: boolean) => {
    if (!title.trim() || !projectId || saving) return;
    setSaving(true);
    const created = await createIssue({ project_id: projectId, title: title.trim(), due_date: dueDate || null });
    setSaving(false);
    if (!created) return;
    emitIssuesChanged();
    if (keepOpen) {
      setTitle('');
      setSavedCount((n) => n + 1);
      inputRef.current?.focus();
    } else {
      onClose();
    }
  };

  const today = dayFromToday(0);
  const tomorrow = dayFromToday(1);
  const chips = [
    { label: 'Hoy', value: today },
    { label: 'Mañana', value: tomorrow },
    { label: 'Sin fecha', value: '' },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Nueva tarea">
      <form
        className="p-5 space-y-4"
        onSubmit={(e) => { e.preventDefault(); save(false); }}
      >
        {projects.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Primero creá un proyecto en la sección <strong>Proyectos</strong>.
          </p>
        ) : (
          <>
            <input
              ref={inputRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); save(true); }
              }}
              placeholder="¿Qué hay que hacer?"
              aria-label="Título de la tarea"
              className={`${inputClass} text-base py-2.5`}
            />

            <div className="flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => { setDueDate(c.value); inputRef.current?.focus(); }}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors
                    ${dueDate === c.value
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                >
                  {c.label}
                </button>
              ))}
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                aria-label="Fecha"
                className={`${inputClass} !w-auto !py-1 text-xs`}
              />
            </div>

            {projects.length > 1 && (
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                aria-label="Proyecto"
                className={inputClass}
              >
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}

            <div className="flex items-center gap-3">
              <p className="text-xs text-gray-400 hidden sm:block">
                {savedCount > 0
                  ? `${savedCount} guardada${savedCount > 1 ? 's' : ''} ✓`
                  : 'Enter guarda · Shift+Enter guarda y sigue'}
              </p>
              <div className="ml-auto flex gap-2">
                <Button variant="ghost" onClick={onClose}>Cancelar</Button>
                <Button type="submit" loading={saving} disabled={!title.trim()}>Guardar</Button>
              </div>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
