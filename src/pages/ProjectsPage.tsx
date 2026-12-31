import React, { useEffect, useState } from 'react';
import { FolderOpen, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import {
  createProject, createProjectTag, deleteProject, deleteProjectTag, getProjectTags, updateProject,
} from '../lib/db';
import { useApp } from '../context/AppContext';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import { cardClass, iconButtonClass, inputClass, labelClass } from '../components/ui/styles';
import type { Project, ProjectTag } from '../types';

const COLORS = ['#6366F1', '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#0EA5E9'];
const emptyForm = { name: '', key: '', description: '', color: COLORS[0] };

/** Suggests a short key from the name: "Casa y hogar" → "CYH", "Trabajo" → "TRA". */
function suggestKey(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(' ').filter(Boolean);
  if (words.length === 0) return '';
  return (words.length === 1 ? words[0].slice(0, 3) : words.map((w) => w[0]).join('').slice(0, 5));
}

export default function ProjectsPage() {
  const { user, projects, activeProject, setActiveProject, refreshProjects } = useApp();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [keyTouched, setKeyTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tagsFor, setTagsFor] = useState<Project | null>(null);
  const [tags, setTags] = useState<ProjectTag[]>([]);
  const [newTag, setNewTag] = useState('');

  useEffect(() => {
    if (tagsFor) getProjectTags(tagsFor.id).then(setTags);
  }, [tagsFor]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setKeyTouched(false); setFormOpen(true); };
  const openEdit = (p: Project) => {
    setEditing(p);
    setForm({ name: p.name, key: p.key, description: p.description ?? '', color: p.color });
    setFormOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.name.trim()) return;
    setSaving(true);
    let ok: boolean;
    if (editing) {
      ok = await updateProject(editing.id, { name: form.name.trim(), description: form.description || null, color: form.color });
    } else {
      const created = await createProject({
        name: form.name.trim(),
        key: form.key.toUpperCase(),
        description: form.description || null,
        color: form.color,
        owner_id: user.id,
      });
      ok = !!created;
      if (created) setActiveProject(created);
    }
    setSaving(false);
    if (ok) {
      await refreshProjects();
      setFormOpen(false);
    }
  };

  const remove = async (p: Project) => {
    if (!confirm(`¿Borrar el proyecto "${p.name}" con todas sus tareas? No se puede deshacer.`)) return;
    if (await deleteProject(p.id)) await refreshProjects();
  };

  const addTag = async () => {
    if (!tagsFor || !newTag.trim()) return;
    const created = await createProjectTag(tagsFor.id, newTag);
    if (created) {
      setTags((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewTag('');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Proyectos</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Agrupan tus tareas: trabajo, casa, estudio…</p>
        </div>
        <Button onClick={openCreate}><Plus size={14} /> Nuevo</Button>
      </div>

      {projects.length === 0 ? (
        <div className={`${cardClass} flex flex-col items-center py-16 px-6 text-center`}>
          <FolderOpen size={44} className="text-gray-300 dark:text-gray-700 mb-3" />
          <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">Todavía no hay proyectos.</p>
          <Button onClick={openCreate}><Plus size={14} /> Crear el primero</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {projects.map((p) => {
            const active = activeProject?.id === p.id;
            return (
              <div key={p.id} className={`${cardClass} p-4 ${active ? 'ring-2 ring-blue-500' : ''}`}>
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white text-xs font-bold flex-shrink-0" style={{ backgroundColor: p.color }}>
                    {p.key.slice(0, 3)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold text-gray-900 dark:text-gray-100 truncate">{p.name}</h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">{p.description || 'Sin descripción'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1 mt-4">
                  {active ? (
                    <span className="text-xs font-medium text-blue-600 dark:text-blue-400 px-2">En uso</span>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => setActiveProject(p)}>Usar</Button>
                  )}
                  <button onClick={() => setTagsFor(p)} className={`${iconButtonClass} ml-auto`} title="Etiquetas" aria-label={`Etiquetas de ${p.name}`}>
                    <Tag size={15} />
                  </button>
                  <button onClick={() => openEdit(p)} className={iconButtonClass} title="Editar" aria-label={`Editar ${p.name}`}>
                    <Pencil size={15} />
                  </button>
                  <button onClick={() => remove(p)} className={`${iconButtonClass} hover:!text-red-600`} title="Borrar" aria-label={`Borrar ${p.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Editar proyecto' : 'Nuevo proyecto'}>
        <form onSubmit={submit} className="p-5 space-y-4">
          <label className="block">
            <span className={labelClass}>Nombre</span>
            <input
              autoFocus
              required
              value={form.name}
              onChange={(e) => {
                const name = e.target.value;
                setForm((f) => ({ ...f, name, key: editing || keyTouched ? f.key : suggestKey(name) }));
              }}
              placeholder="Trabajo"
              className={inputClass}
            />
          </label>
          {!editing && (
            <label className="block">
              <span className={labelClass}>Código</span>
              <input
                required
                value={form.key}
                maxLength={6}
                pattern="[A-Za-z][A-Za-z0-9]{1,5}"
                title="De 2 a 6 letras o números, empezando por letra"
                onChange={(e) => { setKeyTouched(true); setForm((f) => ({ ...f, key: e.target.value.toUpperCase() })); }}
                placeholder="TRA"
                className={`${inputClass} font-mono uppercase`}
              />
              <span className="block text-xs text-gray-400 mt-1">Prefijo de las tareas, p. ej. {form.key || 'TRA'}-1. No se puede cambiar después.</span>
            </label>
          )}
          <label className="block">
            <span className={labelClass}>Descripción</span>
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={2} className={`${inputClass} resize-none`} />
          </label>
          <div>
            <span className={labelClass}>Color</span>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, color: c }))}
                  aria-label={`Color ${c}`}
                  aria-pressed={form.color === c}
                  className={`w-7 h-7 rounded-full transition-transform ${form.color === c ? 'ring-2 ring-offset-2 ring-blue-500 dark:ring-offset-gray-900 scale-110' : ''}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancelar</Button>
            <Button type="submit" loading={saving}>{editing ? 'Guardar' : 'Crear'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!tagsFor} onClose={() => setTagsFor(null)} title={`Etiquetas · ${tagsFor?.name ?? ''}`} size="sm">
        <div className="p-5 space-y-3">
          {tags.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">Sin etiquetas todavía.</p>}
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-xs bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200">
                {t.name}
                <button
                  onClick={async () => { await deleteProjectTag(t.id); setTags((prev) => prev.filter((x) => x.id !== t.id)); }}
                  className="p-0.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700"
                  aria-label={`Quitar etiqueta ${t.name}`}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); addTag(); }} className="flex gap-2">
            <input value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="Nueva etiqueta" aria-label="Nueva etiqueta" className={inputClass} />
            <Button type="submit" disabled={!newTag.trim()}>Agregar</Button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
