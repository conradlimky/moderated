/**
 * Workload, for Progress's Load section, and deadlines from the Calculator.
 * - Semester load: hours a week from modules (AU × hours per AU, NUS's guideline by default) plus
 *   commitment hours. Separate from the AU limits, which stay modules-only.
 * - Week load: for one term, each week's lesson hours and commitment sessions (past ones too), with
 *   the deadlines that fall in it.
 */
import * as storage from '@shared/storage';
import workload from '@shared/data/rules/workload.json';
import { addDays, type Week } from './calendar';
import { weeklyHours, type Commitment } from './commitments';
import type { GradesState } from './grades/types';
import type { Lesson } from './timetable';

export const LOAD_KEY = 'moderated.load';
export const DEFAULT_HOURS_PER_AU = workload.hoursPerAu;
export const readHoursPerAu = () => {
  const v = storage.readJSON<{ hoursPerAu?: unknown } | null>(LOAD_KEY, null)?.hoursPerAu;
  return typeof v === 'number' && v > 0 && v <= 10 ? v : DEFAULT_HOURS_PER_AU;
};
export const writeHoursPerAu = (hoursPerAu: number) => storage.writeJSON(LOAD_KEY, { hoursPerAu });

/** One term's estimated hours a week: modules by AU, commitments by their hours. */
export const semesterLoad = (terms: { id: string; au: number }[], commitments: Commitment[], hoursPerAu: number) =>
  terms.map((t) => ({
    id: t.id, au: t.au,
    modules: t.au * hoursPerAu,
    commitments: commitments.filter((c) => c.terms.includes(t.id)).reduce((n, c) => n + weeklyHours(c), 0),
  }));

export interface Deadline { code: string; title: string; name: string; date: string; weight: number; ay: string; sem: number }
/** Every assessment with a due date, in date order. */
export const deadlinesOf = (S: Pick<GradesState, 'mods'> | null): Deadline[] => (S?.mods ?? [])
  .flatMap((m) => m.assess.filter((a) => a.due && /^\d{4}-\d{2}-\d{2}$/.test(a.due))
    .map((a) => ({ code: m.code, title: m.title, name: a.name, date: a.due!, weight: +a.w! || 0, ay: m.ay, sem: m.sem })))
  .sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));

/** Deadlines from today to `days` days ahead. */
export const dueSoon = (list: Deadline[], today: string, days = 14) => list.filter((d) => d.date >= today && d.date <= addDays(today, days));

/** Each week of a term: hours of lessons and commitments that meet in it (lessons and sessions with
 * their weeks as dates), and the deadlines due in it. */
export const weekLoad = (weeks: Week[], lessons: Lesson[], sessions: Lesson[], deadlines: Deadline[]) => weeks.map((w) => {
  const end = addDays(w.monday, 6);
  const hours = (ls: Lesson[]) => ls.reduce((n, l) => n + ('dates' in l.weeks ? l.weeks.dates.filter((d) => d >= w.monday && d <= end).length : 0) * (l.end - l.start), 0) / 60;
  return { label: w.label, monday: w.monday, lessons: hours(lessons), commitments: hours(sessions), deadlines: deadlines.filter((d) => d.date >= w.monday && d.date <= end) };
});
