/** A new mod: its assessment scheme guessed from NUSMods, its class size per semester.
 * Ported as-is from legacy/grade-predictor/moderated.html. */
import type { Assessment, GradeMod, SemInfo } from './types';
import { cap, isNum, uid, type Num } from './util';

/** The parts of a NUSMods mod page the Grade Predictor reads. */
export interface ModDetail {
  title?: string; description?: string; faculty?: string; moduleCredit?: string;
  gradingBasisDescription?: string; workload?: unknown; attributes?: { su?: boolean };
  semesterData?: { semester: number; examDate?: string; timetable?: { lessonType?: string; classNo: string; size?: number | string }[] }[];
}

/** Each semester's class size (from its lectures, else its biggest lesson type) and whether it has an exam. */
export const semInfo = (d: ModDetail | null | undefined): SemInfo[] => {
  if (!d || !Array.isArray(d.semesterData)) return [];
  return d.semesterData.map((sd) => {
    const by: Record<string, Record<string, number>> = {};
    (sd.timetable || []).forEach((l) => { const t = l.lessonType || 'Class'; by[t] = by[t] || {}; by[t][l.classNo] = Math.max(by[t][l.classNo] || 0, +(l.size ?? 0) || 0); });
    let type: string | null = null, n: number | null = null;
    if (by.Lecture) type = 'Lecture';
    else { let best = 0; for (const t in by) { const s = Object.values(by[t]).reduce((a, b) => a + b, 0); if (s > best) { best = s; type = t; } } }
    if (type) n = Object.values(by[type]).reduce((a, b) => a + b, 0) || null;
    return { sem: sd.semester, n, exam: !!sd.examDate };
  });
};

/** The usual class mean, in %, for an assessment of this name. */
export const defs = (name: string) => {
  const n = (name || '').toLowerCase();
  if (/final|exam/.test(n) && !/project|essay|paper|report/.test(n)) return { mean: 58 };
  if (/mid/.test(n)) return { mean: 63 };
  if (/particip|attend|tutorial|forum/.test(n)) return { mean: 85 };
  if (/lab/.test(n)) return { mean: 82 };
  if (/project|essay|paper|report|present/.test(n)) return { mean: 75 };
  return { mean: 74 };
};

export interface SchemeItem { name: string; w: number }
/** Weights rounded to 5s (at least 5), the biggest one taking up the slack so they add to 100. */
export const norm = (items: SchemeItem[]) => {
  const t = items.reduce((a, b) => a + b.w, 0) || 1;
  items.forEach((i) => { i.w = Math.max(5, Math.round(i.w / t * 100 / 5) * 5); });
  const s = items.reduce((a, b) => a + b.w, 0);
  items.reduce((a, b) => (b.w > a.w ? b : a)).w += 100 - s;
  return items;
};

/** The assessment scheme: the one written in the mod's description when it adds up to 100%,
 * else a typical one for the kind of mod (science/engineering, business or humanities) from its
 * workload and whether it has an exam. */
export const guessScheme = (d: ModDetail | null | undefined, code: string, exam: boolean): SchemeItem[] => {
  const desc = ((d && d.description) || '').replace(/\s+/g, ' ');
  const got: SchemeItem[] = [];
  const re = /([A-Za-z][A-Za-z&/\- ]{2,44}?)\s*(?:\(|:|-|–)?\s*(\d{1,2}(?:\.\d)?)\s*%/g;
  let mm: RegExpExecArray | null;
  while ((mm = re.exec(desc))) { const nm = mm[1].trim().split(' ').slice(-3).join(' '); got.push({ name: cap(nm), w: +mm[2] }); }
  const tot = got.reduce((a, b) => a + b.w, 0);
  if (got.length >= 2 && Math.abs(tot - 100) <= 2) return got;
  const wl = Array.isArray(d && d.workload) ? (d!.workload as unknown[]).map(Number) : [2, 1, 0, 3, 4];
  const [, tut, lab, proj] = wl;
  const p = (code.match(/^[A-Z]+/) || [''])[0];
  const low = desc.toLowerCase(), has = (w: string) => low.includes(w);
  const BIZ = /^(ACC|BMA|BMS|BSP|BSN|BSE|DAO|FIN|MKT|MNO|IE|RE|BHD)$/;
  const HASS = /^(GE|GEA|GEC|GEH|GEN|GES|GESS|GEX|GEI|GET|EN|EL|HY|PH|PS|SC|SW|GL|JS|SE|TS|NM|CH|CL|EU|LA|PL|SN|SSA|SSB|SSU|ES|UT|UTC|UTW|UTS|UQF|UQR|AR|AH|AS|LL|LC|HS|IF|IS|MUA|TH)$/;
  const kind = BIZ.test(p) ? 'biz' : (HASS.test(p) || /^(GE|UT)/.test(p)) ? 'hass' : 'stem';
  const it: SchemeItem[] = [];
  const add = (name: string, w: number) => it.push({ name, w });
  if (kind === 'stem') {
    add(has('problem set') ? 'Problem sets' : 'Assignments', proj >= 3 ? 12 : 20);
    if (lab > 0) add('Labs', lab >= 2 ? 20 : 12);
    if (proj >= 2 || has('project')) add('Project', proj >= 4 ? 30 : 20);
    if (has('quiz')) add('Quizzes', 10);
    if (tut > 0) add('Tutorial participation', 5);
    if (exam) { add('Midterm', 20); add('Final exam', lab >= 2 || proj >= 4 ? 30 : 40); }
    else { add('Midterm test', 25); if (!(proj >= 2 || has('project'))) add('Final assessment', 35); }
  } else if (kind === 'biz') {
    add('Class participation', 15); add('Group project', 25); add('Individual assignment', 15);
    if (exam) { add('Midterm', 15); add('Final exam', 35); } else add('Final paper', 30);
  } else {
    add('Tutorial participation', 15); add(has('essay') ? 'Short essays' : 'Response papers', 20);
    if (has('presentation')) add('Presentation', 10);
    if (proj >= 2 || has('project') || has('group')) add('Group project', 20);
    if (has('midterm') || has('mid-term')) add('Midterm', 15);
    add(exam ? 'Final exam' : 'Final essay', 35);
  }
  return norm(it);
};

export const mkAssess = (items: SchemeItem[], id: () => string = uid): Assessment[] =>
  items.map((i) => ({ id: id(), name: i.name, w: i.w, s: '', max: 100, mean: '', sd: '', _m: defs(i.name).mean }));

/** A new mod from its NUSMods page (or none: a custom mod), for a term. */
export const buildModule = (code: string, d: ModDetail | null, term: { ay: string; sem: number | string },
  custom: { title?: string; units?: Num } | null, id: () => string = uid): GradeMod => {
  const info = semInfo(d);
  const pick = info.find((x) => x.sem == term.sem) || info[0] || null; // eslint-disable-line eqeqeq
  const gb = ((d && d.gradingBasisDescription) || '').toLowerCase();
  return {
    id: id(), code,
    title: ((custom && custom.title) || (d ? d.title : '')) as string,
    units: custom && isNum(custom.units) ? +custom.units! : (d ? ((x) => (isFinite(x) && x >= 0 ? x : 4))(parseFloat(d.moduleCredit ?? '')) : 4),
    faculty: (d ? d.faculty : '') as string, ay: term.ay, sem: +term.sem, semInfo: info,
    mode: /satisfactory|completed/.test(gb) ? 'cscu' : 'letter',
    suEligible: d ? !!(d.attributes && d.attributes.su) : null, su: false,
    cohort: '', sd: 15, target: 'A-', actual: '', showSD: false,
    assess: mkAssess(guessScheme(d, code, pick ? pick.exam : true), id),
  };
};

/** The class size: as entered, else NUSMods' for the mod's semester, else any semester's. */
export const cohortOf = (m: Pick<GradeMod, 'cohort' | 'semInfo' | 'sem'>): number | null => {
  if (isNum(m.cohort) && +m.cohort! > 1) return +m.cohort!;
  const i = (m.semInfo || []).find((x) => x.sem == m.sem); // eslint-disable-line eqeqeq
  if (i && i.n) return i.n;
  const any = (m.semInfo || []).find((x) => x.n);
  return any ? any.n : null;
};
