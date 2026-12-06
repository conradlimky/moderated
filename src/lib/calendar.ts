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

/** Every calendar the app has, by academic year ("2026-2027"). */
const FILES = import.meta.glob<CalendarFile>('../../shared/data/calendar/*.json', { eager: true, import: 'default' });
export const CALENDARS: Record<string, CalendarFile> = Object.fromEntries(Object.values(FILES).map((c) => [c.acadYear, c]));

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

/** "DD/MM/YY" (or DD/MM/YYYY, with - or . too) to a date, if it exists. */
export const parseDate = (text: string): Parsed => {
  const m = text.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!m) return { ok: false, error: 'Type the date as DD/MM/YY, for example 21/01/27.' };
  const [d, mo, y] = [+m[1], +m[2], m[3].length === 2 ? 2000 + +m[3] : +m[3]];
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const back = new Date(utc(iso));
  if (Number.isNaN(back.getTime()) || back.getUTCMonth() + 1 !== mo || back.getUTCDate() !== d) return { ok: false, error: `${text.trim()} isn't a date.` };
  return { ok: true, date: iso };
};

const DAY_WORDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
/** A week and day in a term ("W2 Thu", "week 2 thursday", "Recess Mon", "Exam1 Tue") to a date. */
export const parseWeekDay = (text: string, ay: string, sem: number, calendars: Record<string, CalendarFile> = CALENDARS): Parsed => {
  const cal = calendars[ay];
  if (!cal) return { ok: false, error: `There's no NUS calendar for AY${ay.slice(2, 4)}/${ay.slice(7, 9)} in Moderated yet. Use the date instead.` };
  const m = text.trim().toLowerCase().match(/^(?:w|week\s*)?(\d{1,2}|recess|reading|exam\s*\d?)\s+([a-z]{3})[a-z]*$/);
  if (!m || !DAY_WORDS.includes(m[2])) return { ok: false, error: 'Type a week and a day, for example W2 Thu, Recess Mon or Exam1 Tue.' };
  const word = m[1].replace(/\s+/g, '');
  const label = /^\d/.test(word) ? `W${+word}` : word === 'exam' ? 'Exam1' : word[0].toUpperCase() + word.slice(1);
  const weeks = termWeeks(cal, sem);
  const week = weeks.find((w) => w.label.toLowerCase() === label.toLowerCase());
  if (!week) return { ok: false, error: `This term has no ${label}. Its weeks are ${weeks.map((w) => w.label).join(', ')}.` };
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

/** The academic years in `years` the app has no calendar for. */
export const missingCalendars = (years: string[], calendars: Record<string, CalendarFile> = CALENDARS) => years.filter((y) => !calendars[y]);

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

