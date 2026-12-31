// due_date / start_date / end_date are calendar days ('YYYY-MM-DD') with no
// time zone. `new Date('2026-01-15')` reads them as UTC midnight, which is the
// previous evening anywhere west of Greenwich — so always parse them as local.

/** Local midnight at the start of the given calendar day. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 'YYYY-MM-DD' for a local date. */
export function formatDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Whole days from today until `day` (0 = today, negative = in the past). */
export function daysUntil(day: string, now: Date = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDay(day).getTime() - today.getTime()) / 86_400_000);
}

/** A task is overdue only once its due day has fully passed. */
export function isOverdue(day: string | null | undefined, now: Date = new Date()): boolean {
  return !!day && daysUntil(day, now) < 0;
}

/** Short human label for a due day: "Hoy", "Mañana", "Ayer" or e.g. "vie 15 ene". */
export function dueLabel(day: string, now: Date = new Date()): string {
  const days = daysUntil(day, now);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  if (days === -1) return 'Ayer';
  return parseDay(day).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** 'YYYY-MM-DD' for today plus `offset` days, in local time. */
export function dayFromToday(offset = 0, now: Date = new Date()): string {
  return formatDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
}
