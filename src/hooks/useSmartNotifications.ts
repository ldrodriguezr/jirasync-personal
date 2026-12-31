import { useEffect } from 'react';
import { getDependenciesForIssues, getOpenIssues, runScheduledAutomations } from '../lib/db';
import { daysUntil, isOverdue } from '../lib/dates';

const STORAGE_KEY = 'mytask_smart_notified';
const CHECK_INTERVAL = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function getNotified(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'); } catch { return {}; }
}

/** Shows a browser notification at most once a day per `tag`. */
function notify(title: string, body: string, tag: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const notified = getNotified();
  if (notified[tag] && Date.now() - notified[tag] < DAY_MS) return;
  notified[tag] = Date.now();
  Object.keys(notified).forEach((k) => { if (Date.now() - notified[k] > DAY_MS) delete notified[k]; });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(notified));
  new Notification(title, { body, icon: '/icon-192.png', tag });
}

async function check() {
  // Time-based automation rules have no server-side scheduler; run them here.
  try {
    await runScheduledAutomations();
  } catch (err) {
    console.error('Scheduled automations failed:', err);
  }

  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const issues = await getOpenIssues();
  const now = new Date();

  for (const i of issues) {
    if (isOverdue(i.due_date, now)) {
      notify('⚠️ Tarea vencida', i.title, `overdue-${i.id}`);
    } else if (i.due_date && daysUntil(i.due_date, now) === 0) {
      notify('⏰ Vence hoy', i.title, `today-${i.id}`);
    } else if (i.status === 'in_progress' && now.getTime() - new Date(i.updated_at).getTime() > 3 * DAY_MS) {
      notify('🐌 Tarea estancada', `${i.title} lleva más de 3 días en curso sin cambios`, `stale-${i.id}`);
    }
  }

  const deps = await getDependenciesForIssues(issues.map((i) => i.id));
  for (const issue of issues) {
    const mine = deps.filter((d) => d.issue_id === issue.id);
    if (mine.length > 0 && mine.every((d) => d.depends_on?.status === 'done')) {
      notify('🔓 Ya se puede hacer', `${issue.title}: lo que la bloqueaba está listo`, `unblocked-${issue.id}`);
    }
  }
}

/** Periodic checks while the app is open: scheduled automations and browser reminders. */
export function useSmartNotifications(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const run = () => { check().catch((err) => console.error('Notification check failed:', err)); };
    const timeout = setTimeout(run, 10_000);
    const interval = setInterval(run, CHECK_INTERVAL);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [enabled]);
}
