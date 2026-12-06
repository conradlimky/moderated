/** Terms and academic years in the Grade Predictor (legacy moderated.html). */
import { ayShort, ayStart } from '@shared/common';

/** Tab order inside a year: Sem 1, Special Term 1, Sem 2, Special Term 2. */
export const SEMS: [number, string][] = [[1, 'Sem 1'], [3, 'ST1'], [2, 'Sem 2'], [4, 'ST2']];
const SEM_RANK: Record<number, number> = { 1: 0, 3: 1, 2: 2, 4: 3 };
export const semName = (s: number | string) => (SEMS.find((x) => x[0] == s) || [0, 'Sem ' + s])[1]; // eslint-disable-line eqeqeq

/** The term whose results a student is most likely entering: Sem 1 until January (its results come
 * out then), Sem 2 to May, the special terms over the summer. */
export const nowTerm = (date = new Date()) => {
  const m = date.getMonth() + 1, s = ayStart(date);
  return { ay: `${s}-${s + 1}`, sem: (m >= 8 || m === 1) ? 1 : (m <= 5 ? 2 : 3) };
};
export const termKey = (ay: string, sem: number | string) => (+ay.slice(0, 4)) * 10 + (SEM_RANK[+sem] ?? +sem);
export const termLabel = (ay: string, sem: number | string) => `${ayShort(ay)} ${semName(sem)}`;

/** Year of study an academic year is, counted from matriculation (before it: 0 or less). */
export const yearOf = (ay: string, matric: string) => +ay.slice(0, 4) - (+matric.slice(0, 4)) + 1;
/** The academic year of a year of study. */
export const ayOfYear = (y: number, matric: string) => { const a = +matric.slice(0, 4) + y - 1; return `${a}-${a + 1}`; };

/** Four years from matriculation, plus any academic year already holding mods. */
export const ayList = (S: { matric?: string; mods?: { ay: string }[] } | null, now = nowTerm()) => {
  const m0 = S && S.matric ? +S.matric.slice(0, 4) : +now.ay.slice(0, 4);
  const set = new Set<string>();
  for (let y = m0; y <= m0 + 3; y++) set.add(`${y}-${y + 1}`);
  ((S && S.mods) || []).forEach((m) => set.add(m.ay));
  return [...set].sort();
};
