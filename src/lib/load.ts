/**
 * Workload, for Progress's Load section, and deadlines from the Calculator.
 * - Semester load: hours a week from modules (AU × NUS's guideline hours per AU) plus
 *   commitment hours. Separate from the AU limits, which stay modules-only.
 * - Week load: for one term, each week's lesson hours and commitment sessions (past ones too), with
 *   the deadlines that fall in it.
 */
import workload from '@shared/data/rules/workload.json';
import * as storage from '@shared/storage';
import { addDays, type Week } from './calendar';
import { weeklyHours, type Commitment } from './commitments';
import type { GradesState } from './grades/types';
import type { Lesson } from './timetable';

export const DEFAULT_HOURS_PER_AU = workload.hoursPerAu;

/** The study hours a week the student set for a term (the Planner's Commitment View), by term id;
 * a term without one is estimated from its AU. Private: in backups, never in a share link. */
export const STUDY_HOURS_KEY = 'moderated.studyHours';
export const readStudyHours = (): Record<string, number> => {
  const v = storage.readJSON<unknown>(STUDY_HOURS_KEY, {});
  return v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter(([, h]) => typeof h === 'number' && h >= 0 && Number.isFinite(h))) as Record<string, number> : {};
};
/** Sets a term's study hours; null goes back to the AU estimate. */
export const setStudyHours = (term: string, hours: number | null) => {
  const { [term]: _, ...rest } = readStudyHours();
  storage.writeJSON(STUDY_HOURS_KEY, hours === null ? rest : { ...rest, [term]: hours });
};
/** A term's study hours a week: the student's own figure, else its AU at the hours-per-AU rate. */
export const studyHours = (term: string, au: number, hoursPerAu: number, own: Record<string, number>) => own[term] ?? au * hoursPerAu;

/** One term's hours a week: modules by the student's own figure or by AU, commitments by their hours. */
export const semesterLoad = (terms: { id: string; au: number }[], commitments: Commitment[], hoursPerAu: number, own: Record<string, number> = {}) =>
  terms.map((t) => ({
    id: t.id, au: t.au,
    modules: studyHours(t.id, t.au, hoursPerAu, own),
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
