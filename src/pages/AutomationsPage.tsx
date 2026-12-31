import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Zap } from 'lucide-react';
import { createAutomationRule, deleteAutomationRule, getAutomationRules, updateAutomationRule } from '../lib/db';
import { useApp } from '../context/AppContext';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import NoProject from '../components/layout/NoProject';
import { cardClass, iconButtonClass, inputClass, labelClass } from '../components/ui/styles';
import {
  PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL,
  type AutomationAction, type AutomationRule, type AutomationTrigger, type IssueStatus, type Priority,
} from '../types';

const TRIGGERS: { value: AutomationTrigger; label: string }[] = [
  { value: 'status_changed',   label: 'Cambia de estado' },
  { value: 'days_in_status',   label: 'Lleva varios días en un estado' },
  { value: 'due_date_reached', label: 'Llega su fecha' },
  { value: 'priority_changed', label: 'Cambia de prioridad' },
  { value: 'issue_created',    label: 'Se crea una tarea' },
];

const ACTIONS: { value: AutomationAction; label: string }[] = [
  { value: 'change_status',   label: 'Cambiar el estado' },
  { value: 'change_priority', label: 'Cambiar la prioridad' },
  { value: 'notify',          label: 'Avisarme en el navegador' },
];

const emptyForm = {
  name: '',
  trigger_type: 'due_date_reached' as AutomationTrigger,
  from: '', to: '', days: '3', status: 'in_progress',
  action_type: 'change_priority' as AutomationAction,
  action_status: 'todo', action_priority: 'high',
};

function describe(rule: AutomationRule): { when: string; then: string } {
  const tv = rule.trigger_value ?? {};
  const av = rule.action_value ?? {};
  const st = (v: unknown) => STATUS_LABEL[v as IssueStatus] ?? String(v);
  const pr = (v: unknown) => PRIORITY_LABEL[v as Priority] ?? String(v);

  let when = TRIGGERS.find((t) => t.value === rule.trigger_type)?.label ?? rule.trigger_type;
  if (rule.trigger_type === 'status_changed') {
    when = `Pasa${tv['from'] ? ` de «${st(tv['from'])}»` : ''}${tv['to'] ? ` a «${st(tv['to'])}»` : ' a otro estado'}`;
  } else if (rule.trigger_type === 'days_in_status') {
    when = `Lleva ${tv['days'] ?? 3} días en «${st(tv['status'])}»`;
  } else if (rule.trigger_type === 'priority_changed' && tv['to']) {
    when = `La prioridad pasa a «${pr(tv['to'])}»`;
  }

  let then = ACTIONS.find((a) => a.value === rule.action_type)?.label ?? rule.action_type;
  if (rule.action_type === 'change_status') then = `Pasarla a «${st(av['status'])}»`;
  if (rule.action_type === 'change_priority') then = `Prioridad «${pr(av['priority'])}»`;
  return { when, then };
}

export default function AutomationsPage() {
  const { activeProject } = useApp();
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const projectId = activeProject?.id;

  const load = useCallback(async () => {
    if (projectId) setRules(await getAutomationRules(projectId));
  }, [projectId]);
  useEffect(() => { setRules([]); load(); }, [load]);

  if (!activeProject) return <NoProject />;

  const set = (patch: Partial<typeof emptyForm>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !form.name.trim()) return;

    const trigger: Record<string, unknown> = {};
    if (form.trigger_type === 'status_changed') {
      if (form.from) trigger['from'] = form.from;
      if (form.to) trigger['to'] = form.to;
    } else if (form.trigger_type === 'days_in_status') {
      trigger['days'] = Math.max(1, Number(form.days) || 1);
      trigger['status'] = form.status;
    } else if (form.trigger_type === 'priority_changed' && form.to) {
      trigger['to'] = form.to;
    }

    const action: Record<string, unknown> = {};
    if (form.action_type === 'change_status') action['status'] = form.action_status;
    if (form.action_type === 'change_priority') action['priority'] = form.action_priority;

    setSaving(true);
    const created = await createAutomationRule({
      project_id: projectId,
      name: form.name.trim(),
      is_active: true,
      trigger_type: form.trigger_type,
      trigger_value: trigger,
      action_type: form.action_type,
      action_value: action,
    });
    setSaving(false);
    if (created) {
      setForm(emptyForm);
      setFormOpen(false);
      load();
    }
  };

  const statusOptions = STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>);
  const priorityOptions = PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Automatizaciones</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Reglas "cuando pase esto, hacé aquello" para {activeProject.name}.</p>
        </div>
        <Button onClick={() => { setForm(emptyForm); setFormOpen(true); }}><Plus size={14} /> Nueva</Button>
      </div>

      {rules.length === 0 ? (
        <div className={`${cardClass} flex flex-col items-center py-14 px-6 text-center`}>
          <Zap size={40} className="text-gray-300 dark:text-gray-700 mb-3" />
          <p className="text-sm text-gray-600 dark:text-gray-300">Sin reglas todavía.</p>
          <p className="text-xs text-gray-400 mt-1 max-w-sm">
            Ejemplo: cuando a una tarea le llega su fecha, subirle la prioridad a «Alta».
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rules.map((rule) => {
            const { when, then } = describe(rule);
            return (
              <li key={rule.id} className={`${cardClass} p-4 flex items-start gap-3 ${rule.is_active ? '' : 'opacity-60'}`}>
                <div className="flex-1 min-w-0">
                  <h2 className="font-medium text-sm text-gray-900 dark:text-gray-100 truncate">{rule.name}</h2>
                  <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                    <span className="font-semibold text-gray-500 dark:text-gray-400">Cuando</span> {when.charAt(0).toLowerCase() + when.slice(1)}
                    <span className="font-semibold text-gray-500 dark:text-gray-400"> → </span>{then.charAt(0).toLowerCase() + then.slice(1)}
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    {rule.run_count > 0
                      ? `Se aplicó ${rule.run_count} ${rule.run_count === 1 ? 'vez' : 'veces'}`
                      : 'Aún no se ha aplicado'}
                  </p>
                </div>
                <button
                  role="switch"
                  aria-checked={rule.is_active}
                  aria-label={`${rule.is_active ? 'Desactivar' : 'Activar'} ${rule.name}`}
                  onClick={async () => { await updateAutomationRule(rule.id, { is_active: !rule.is_active }); load(); }}
                  className={`relative w-9 h-5 rounded-full flex-shrink-0 mt-0.5 transition-colors ${rule.is_active ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-700'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${rule.is_active ? 'translate-x-4' : ''}`} />
                </button>
                <button
                  onClick={async () => { if (confirm(`¿Borrar la regla "${rule.name}"?`)) { await deleteAutomationRule(rule.id); load(); } }}
                  className={`${iconButtonClass} hover:!text-red-600`}
                  aria-label={`Borrar ${rule.name}`}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-gray-400 mt-4">
        Las reglas por tiempo (fecha, días en un estado) se revisan cuando la app está abierta.
      </p>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Nueva regla">
        <form onSubmit={submit} className="p-5 space-y-4">
          <label className="block">
            <span className={labelClass}>Nombre</span>
            <input autoFocus required value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Subir prioridad al vencer" className={inputClass} />
          </label>

          <label className="block">
            <span className={labelClass}>Cuando una tarea…</span>
            <select value={form.trigger_type} onChange={(e) => set({ trigger_type: e.target.value as AutomationTrigger, to: '', from: '' })} className={inputClass}>
              {TRIGGERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>

          {form.trigger_type === 'status_changed' && (
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className={labelClass}>De</span>
                <select value={form.from} onChange={(e) => set({ from: e.target.value })} className={inputClass}>
                  <option value="">Cualquiera</option>{statusOptions}
                </select>
              </label>
              <label>
                <span className={labelClass}>A</span>
                <select value={form.to} onChange={(e) => set({ to: e.target.value })} className={inputClass}>
                  <option value="">Cualquiera</option>{statusOptions}
                </select>
              </label>
            </div>
          )}
          {form.trigger_type === 'days_in_status' && (
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className={labelClass}>Días</span>
                <input type="number" min="1" value={form.days} onChange={(e) => set({ days: e.target.value })} className={inputClass} />
              </label>
              <label>
                <span className={labelClass}>En el estado</span>
                <select value={form.status} onChange={(e) => set({ status: e.target.value })} className={inputClass}>{statusOptions}</select>
              </label>
            </div>
          )}
          {form.trigger_type === 'priority_changed' && (
            <label className="block">
              <span className={labelClass}>A la prioridad</span>
              <select value={form.to} onChange={(e) => set({ to: e.target.value })} className={inputClass}>
                <option value="">Cualquiera</option>{priorityOptions}
              </select>
            </label>
          )}

          <label className="block">
            <span className={labelClass}>Entonces…</span>
            <select value={form.action_type} onChange={(e) => set({ action_type: e.target.value as AutomationAction })} className={inputClass}>
              {ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          {form.action_type === 'change_status' && (
            <select value={form.action_status} onChange={(e) => set({ action_status: e.target.value })} aria-label="Nuevo estado" className={inputClass}>{statusOptions}</select>
          )}
          {form.action_type === 'change_priority' && (
            <select value={form.action_priority} onChange={(e) => set({ action_priority: e.target.value })} aria-label="Nueva prioridad" className={inputClass}>{priorityOptions}</select>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancelar</Button>
            <Button type="submit" loading={saving}>Crear regla</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
