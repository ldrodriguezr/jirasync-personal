import { describe, expect, it } from 'vitest';
import { daysUntil, formatDay, isOverdue, parseDay } from '../dates';

describe('calendar-day helpers', () => {
  const evening = new Date(2026, 0, 15, 21, 30); // 15 Jan, 9:30pm local

  it('parses a day as local midnight and round-trips it', () => {
    const d = parseDay('2026-01-15');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 0, 15, 0]);
    expect(formatDay(d)).toBe('2026-01-15');
  });

  it('counts whole days regardless of the time of day', () => {
    expect(daysUntil('2026-01-15', evening)).toBe(0);
    expect(daysUntil('2026-01-16', evening)).toBe(1);
    expect(daysUntil('2026-01-14', evening)).toBe(-1);
  });

  it('a task due today is not overdue until the day is over', () => {
    expect(isOverdue('2026-01-15', evening)).toBe(false);
    expect(isOverdue('2026-01-14', evening)).toBe(true);
    expect(isOverdue(null, evening)).toBe(false);
  });
});
