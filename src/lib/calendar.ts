/**
 * NUS's academic calendar (shared/data/calendar/ay<YYYY>-<YYYY>.json, from the Registrar's PDFs) as
 * pure functions: the weeks of each term, and dates in two forms that always convert into each other,
 * a date ("21/01/27") and a week and day ("W2 Thu").
 *
 * The rule for weeks: a week runs Monday to Sunday. Each period the Registrar prints (W1, Recess,
 * Reading, Exam…) is the week of every Monday it covers, numbered when it covers more than one
 * ("Exam" → Exam1, Exam2; a special term's 6 weeks → W1 … W6). A period that starts on a Saturday
 * (Recess, Reading, Exam) belongs to the week of the Monday after. Dates in no term's weeks are
 * vacation and have no week form.
 *
 * A year with no file is built from the nearest year that has one: each term moved by whole weeks so
 * that its week 1 starts where NUS's usual pattern puts it (Semester 1: 2nd Monday of August;
 * Semester 2: 2nd Monday of January; Special Term 1: 2nd Monday of May; Special Term 2: six weeks
 * after that). Such a calendar is `built` and has no holidays.
 */

export interface Period { label: string; start: string; end: string }
export interface CalendarTerm { periods: Period[]; vacation?: { start: string; end: string } }
export interface CalendarFile {
  acadYear: string;
  sourceUrl: string;
  version?: string;
  reviewedOn: string;
  /** "1", "2" (semesters), "3", "4" (special terms 1 and 2) */
  terms: Record<string, CalendarTerm>;
  holidays: { date: string; name: string }[];
  /** made by the app from another year, by NUS's usual pattern (no file for this year) */
  built?: true;
}

/** A week of a term: its label ("W2", "Recess", "Exam1") and its Monday. */
export interface Week { label: string; monday: string }

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const DAY_MS = 864e5;
const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
export const addDays = (iso: string, n: number) => new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10);
/** 0 = Monday … 6 = Sunday */
export const weekday = (iso: string) => (new Date(utc(iso)).getUTCDay() + 6) % 7;
const mondayOnOrAfter = (iso: string) => addDays(iso, (7 - weekday(iso)) % 7);

/** The weeks of a term, in order. */
export const termWeeks = (cal: CalendarFile, sem: number): Week[] => {
  const out: Week[] = [];
  for (const p of cal.terms[String(sem)]?.periods ?? []) {
    const mondays: string[] = [];
    for (let m = mondayOnOrAfter(p.start); m <= p.end; m = addDays(m, 7)) mondays.push(m);
    mondays.forEach((monday, i) => out.push({ label: mondays.length > 1 ? `${p.label}${i + 1}` : p.label, monday }));
  }
  return out;
};

/** The `n`th Monday of a month (month 1–12). */
const nthMonday = (year: number, month: number, n: number) => {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return new Date(Date.UTC(year, month - 1, 1 + ((8 - first) % 7) + (n - 1) * 7)).toISOString().slice(0, 10);
};
/** Where NUS's usual pattern puts the Monday of week 1 of a term. */
export const usualWeekOne = (ay: string, sem: number) => {
  const y = +ay.slice(0, 4);
  return sem === 1 ? nthMonday(y, 8, 2) : sem === 2 ? nthMonday(y + 1, 1, 2) : addDays(nthMonday(y + 1, 5, 2), sem === 4 ? 42 : 0);
};
const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY_MS);
/** A calendar for `ay` made from `model` (another year's): each term moved by whole weeks so its week 1 is where the usual pattern puts it. */
export const buildCalendar = (ay: string, model: CalendarFile): CalendarFile => {
  const terms: Record<string, CalendarTerm> = {};
  for (const [t, term] of Object.entries(model.terms)) {
    const w1 = termWeeks(model, +t).find((w) => w.label === 'W1');
    if (!w1) continue;
    const n = daysBetween(w1.monday, usualWeekOne(ay, +t));
    const move = <T extends { start: string; end: string }>(p: T): T => ({ ...p, start: addDays(p.start, n), end: addDays(p.end, n) });
    terms[t] = { periods: term.periods.map(move), ...(term.vacation ? { vacation: move(term.vacation) } : {}) };
  }
  return { acadYear: ay, sourceUrl: '', reviewedOn: '', terms, holidays: [], built: true };
};

/** Every calendar the app has, by academic year ("2026-2027"): NUS's files, and for the years around
 * them and around today without one, a calendar built from the nearest file. */
const FILES = import.meta.glob<CalendarFile>('../../shared/data/calendar/*.json', { eager: true, import: 'default' });
export const withBuiltYears = (files: CalendarFile[], today = new Date().toISOString()): Record<string, CalendarFile> => {
  const out: Record<string, CalendarFile> = Object.fromEntries(files.map((c) => [c.acadYear, c]));
  if (!files.length) return out;
  const starts = [...files.map((c) => +c.acadYear.slice(0, 4)), +today.slice(0, 4)];
  for (let y = Math.min(...starts) - 8; y <= Math.max(...starts) + 8; y++) {
    const ay = `${y}-${y + 1}`;
    if (out[ay]) continue;
    const model = files.reduce((a, b) => (Math.abs(+b.acadYear.slice(0, 4) - y) < Math.abs(+a.acadYear.slice(0, 4) - y) ? b : a));
    out[ay] = buildCalendar(ay, model);
  }
  return out;
};
export const CALENDARS: Record<string, CalendarFile> = withBuiltYears(Object.values(FILES));

/** Where a date falls: its academic year, term and week, or null in a vacation (or a year the app has no calendar for). */
export const weekOf = (iso: string, calendars: Record<string, CalendarFile> = CALENDARS): { ay: string; sem: number; week: Week; day: number } | null => {
  for (const cal of Object.values(calendars)) for (const sem of [1, 2, 3, 4]) {
    const week = termWeeks(cal, sem).find((w) => iso >= w.monday && iso <= addDays(w.monday, 6));
    if (week) return { ay: cal.acadYear, sem, week, day: weekday(iso) };
  }
  return null;
};

/** "21/01/27" */
export const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
/** "W2 Thu" (null in a vacation) */
export const weekDayLabel = (iso: string, calendars?: Record<string, CalendarFile>) => {
  const w = weekOf(iso, calendars);
  return w ? `${w.week.label} ${DAY_NAMES[w.day]}` : null;
};
/** A date in both forms: "W2 Thu · 21/01/27", or just the date in a vacation. */
export const bothForms = (iso: string, calendars?: Record<string, CalendarFile>) => {
  const wd = weekDayLabel(iso, calendars);
  return wd ? `${wd} · ${shortDate(iso)}` : shortDate(iso);
};

export type Parsed = { ok: true; date: string } | { ok: false; error: string };

const DAY_WORDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
/** A week and day in a term ("W2 Thu", "week 2 thursday", "Recess Mon", "Exam1 Tue") to a date. */
export const parseWeekDay = (text: string, ay: string, sem: number, calendars: Record<string, CalendarFile> = CALENDARS): Parsed => {
  const cal = calendars[ay];
  if (!cal) return { ok: false, error: `No calendar for AY${ay.slice(2, 4)}/${ay.slice(7, 9)}: use a date` };
  const m = text.trim().toLowerCase().match(/^(?:w|week\s*)?(\d{1,2}|recess|reading|exam\s*\d?)\s+([a-z]{3})[a-z]*$/);
  if (!m || !DAY_WORDS.includes(m[2])) return { ok: false, error: 'Use a week and day, as in W2 Thu' };
  const word = m[1].replace(/\s+/g, '');
  const label = /^\d/.test(word) ? `W${+word}` : word === 'exam' ? 'Exam1' : word[0].toUpperCase() + word.slice(1);
  const weeks = termWeeks(cal, sem);
  const week = weeks.find((w) => w.label.toLowerCase() === label.toLowerCase());
  if (!week) return { ok: false, error: `This term has no ${label}` };
  return { ok: true, date: addDays(week.monday, DAY_WORDS.indexOf(m[2])) };
};

/** The academic year and term a date is in, or the nearest term starting after it (for a date in a vacation). */
export const termOf = (iso: string, calendars: Record<string, CalendarFile> = CALENDARS): { ay: string; sem: number } | null => {
  const w = weekOf(iso, calendars);
  if (w) return { ay: w.ay, sem: w.sem };
  let best: { ay: string; sem: number; monday: string } | null = null;
  for (const cal of Object.values(calendars)) for (const sem of [1, 2, 3, 4]) {
    const first = termWeeks(cal, sem)[0];
    if (first && first.monday > iso && (!best || first.monday < best.monday)) best = { ay: cal.acadYear, sem, monday: first.monday };
  }
  return best && { ay: best.ay, sem: best.sem };
};

/** The Monday of the week a date is in. */
export const mondayOf = (iso: string) => addDays(iso, -weekday(iso));

/** A term's weeks: NUS's, from the calendar file, unless the student set week 1's Monday to another
 * date (or the app has no file for that year); then the same pattern from that Monday: semesters
 * have W1–W6, Recess, W7–W13, Reading and two exam weeks (and Semester 1 an orientation week W0),
 * special terms six weeks. */
export const weeksFor = (ay: string, sem: number, weekOne?: string, calendars: Record<string, CalendarFile> = CALENDARS): Week[] => {
  const known = calendars[ay] ? termWeeks(calendars[ay], sem) : [];
  if (known.length && (!weekOne || known.find((w) => w.label === 'W1')?.monday === weekOne)) return known;
  if (!weekOne) return [];
  const labels = sem > 2 ? ['W1', 'W2', 'W3', 'W4', 'W5', 'W6']
    : [...(sem === 1 ? ['W0'] : []), 'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'Recess', 'W7', 'W8', 'W9', 'W10', 'W11', 'W12', 'W13', 'Reading', 'Exam1', 'Exam2'];
  const first = labels.indexOf('W1');
  return labels.map((label, i) => ({ label, monday: addDays(weekOne, (i - first) * 7) }));
};

/** The teaching week a label names (W1–W13), else null. */
export const teachingWeek = (label: string) => {
  const n = /^W(\d+)$/.exec(label)?.[1];
  return n && +n >= 1 && +n <= 13 ? +n : null;
};

