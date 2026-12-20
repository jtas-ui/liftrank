import type { BodyweightEntry } from './types';

/** Noon local time, so the date never shifts to the day before or after in any time zone. */
export function noonToday(now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString();
}

const dayOf = (iso: string) => new Date(iso).toDateString();

/** Adds today's weight, replacing an earlier entry from the same day. Result is oldest first. */
export function logWeight(entries: BodyweightEntry[], weightKg: number, now = new Date()): BodyweightEntry[] {
  const date = noonToday(now);
  return [...entries.filter((e) => dayOf(e.date) !== dayOf(date)), { date, weightKg }].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}
