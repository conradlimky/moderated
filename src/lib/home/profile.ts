/** Home's rules, ported one for one from legacy/shell.html: the profile and its old forms, the
 * degree and second-degree choices, why a programme can't be taken, the autocomplete lists. */
import { ayShort, ayStart, hash } from '@shared/common';
import { HOME_KEY, type HomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { HOME_DATA, type HomeData, type HomeDegree, type HomeProgramme } from './data';

/** The profile as Home holds it: lists and the matriculation year are always present. */
export type Profile = HomeProfile & { matric: string; minorIds: string[]; pathways: string[] };

export const ADMISSION: [number, string][] = [[0, 'JC / IB'], [20, 'Polytechnic · 20 UE units'], ...[24, 28, 32, 36, 40].map((u) => [u, `Polytechnic · ${u} APC units`] as [number, string])];
export const PATHWAYS: [string, string][] = [['sep', 'SEP'], ['gex', 'GEx'], ['regional-iex', 'Regional IEx'], ['siip', 'SIIP'], ['noc', 'NOC']];

export const yearOf = (matric: string, now = ayStart()) => Math.max(1, now - Number(matric.slice(0, 4)) + 1);

export const findDegree = (label: string | null | undefined, data: HomeData = HOME_DATA): HomeDegree | undefined =>
  data.degrees.find((x) => x.l.toLowerCase() === String(label ?? '').trim().toLowerCase());
/** The degree exactly as entered (its sub-line shows only for an exact name). */
export const degreeOf = (p: Profile, data: HomeData = HOME_DATA) => data.degrees.find((x) => x.l === p.degree);
/** The official double-degree partners of the first degree: [second degree's label, programme id]. */
export const partners = (p: HomeProfile, data: HomeData = HOME_DATA): [string, string][] =>
  (p.degree && data.ddPairs[findDegree(p.degree, data)?.l ?? '']) || [];

/** Reads the saved profile, bringing old forms up to date: a degree bound to NUS College is now the
 * plain degree with the college set, and a double degree is stored as the second degree's id.
 * Those two fixes are saved at once; the defaults (matriculation year, empty lists) are not. */
export const loadProfile = (data: HomeData = HOME_DATA, now = ayStart()): Profile => {
  const raw = storage.readJSON<HomeProfile | null>(HOME_KEY, null) ?? {};
  const P = { ...raw } as Profile;
  if (!P.matric) P.matric = `${now}-${now + 1}`;
  if (!Array.isArray(P.minorIds)) P.minorIds = [];
  if (!Array.isArray(P.pathways)) P.pathways = [];
  const L = data.legacy;
  if (P.majorId && L.majors[P.majorId]) {
    P.majorId = L.majors[P.majorId];
    if (!P.college) P.college = L.college;
    storage.writeJSON(HOME_KEY, P);
  }
  if (P.doubleDegreeId && !P.secondDegree) {
    const pair = partners(P, data).find((x) => x[1] === P.doubleDegreeId);
    const d = data.degrees.find((x) => x.p === (L.doubleDegrees[P.doubleDegreeId!] || P.doubleDegreeId));
    P.secondDegree = pair?.[0] || d?.l || '';
  }
  if (P.doubleDegreeId && L.doubleDegrees[P.doubleDegreeId]) {
    P.doubleDegreeId = L.doubleDegrees[P.doubleDegreeId];
    storage.writeJSON(HOME_KEY, P);
  }
  if (!P.degree && P.majorId) { const d = data.degrees.find((x) => x.p === P.majorId); if (d) P.degree = d.l; }
  if (!P.degree && P.degreeLabel) P.degree = P.degreeLabel;
  return P;
};

/** Saves the profile, stamped so the Module Planner applies it once. */
export const saveProfile = (P: Profile, at = Date.now()): Profile => {
  const next = { ...P, v: at };
  storage.writeJSON(HOME_KEY, next);
  return next;
};

/** The degree as typed: degrees without planner data get a free-form plan. */
export const setDegree = (P: Profile, label: string, data: HomeData = HOME_DATA): Profile => {
  const d = data.degrees.find((x) => x.l.toLowerCase() === label.trim().toLowerCase());
  return { ...P, degree: label, majorId: d && d.p ? d.p : (label.trim() ? 'your-degree' : null) };
};

/** The second degree as typed: any NUS degree but the first. The planner combines any two degrees
 * it has a profile for; official pairings add their own rules. */
export const setSecond = (P: Profile, label: string, data: HomeData = HOME_DATA): Profile => {
  const d = findDegree(label, data), first = findDegree(P.degree, data);
  const ok = !!d && (!first || d.l !== first.l);
  return {
    ...P,
    secondDegree: ok ? (d!.l === label.trim() ? label : d!.l) : label,
    doubleDegreeId: ok && d!.p ? d!.p : null,
  };
};

/** The line under the second degree: its degree and school, or why it can't be used. */
export const secondSub = (P: Profile, data: HomeData = HOME_DATA): { text: string; bad?: boolean } | null => {
  const t = (P.secondDegree || '').trim();
  if (!t) return null;
  const d = findDegree(t, data), first = findDegree(P.degree, data);
  if (!d) return { text: 'Not an NUS degree. Pick one from the list.', bad: true };
  if (first && d.l === first.l) return { text: 'Same as your first degree.', bad: true };
  const official = partners(P, data).some((x) => x[0] === d.l);
  return { text: `${d.d} · ${d.s}` + (official ? '' : d.p ? ' · unofficial pairing' : ' · not in the planner yet') };
};

/** Why a second major or minor can't be added, by the planner's rule (src/lib/programmes.ts): not
 * offered with this degree, already taken as the other kind, or not started yet. Empty when it can. */
export const blocked = (P: Profile, p: HomeProgramme, kind: 'minor' | 'second-major', date = new Date()): string => {
  if (p.x && P.majorId && p.x.includes(P.majorId)) return 'not offered with your degree';
  if (kind === 'minor' && p.id === P.secondMajorId) return 'your second major';
  if (kind === 'second-major' && P.minorIds.includes(p.id)) return 'already a minor';
  const m = (p.notes || '').match(/(?:with effect from|effective from|wef)\s+(?:semester\s*(\d)\s*,?\s*)?AY\s?(\d{4})/i);
  if (m) {
    const now = ayStart(date), y = +m[2], sem = +(m[1] || 1), cs = date.getMonth() + 1 >= 8 ? 1 : 2;
    if (y > now || (y === now && sem > cs)) return `from Sem ${sem}, ${ayShort(`${y}-${y + 1}`)}`;
  }
  return '';
};

/** Degrees matching every typed word, names starting with the text first. */
export const degreeMatches = (q: string, n = 8, data: HomeData = HOME_DATA): HomeDegree[] => {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  return data.degrees
    .map((d) => {
      const t = `${d.l} ${d.d} ${d.s}`.toLowerCase();
      if (!words.every((w) => t.includes(w))) return null;
      const l = d.l.toLowerCase();
      return [l.startsWith(q) ? 0 : l.includes(q) ? 1 : 2, d] as [number, HomeDegree];
    })
    .filter((x): x is [number, HomeDegree] => x !== null)
    .sort((a, b) => a[0] - b[0] || a[1].l.localeCompare(b[1].l))
    .slice(0, n)
    .map((x) => x[1]);
};

/** Second-degree suggestions: the official partners first (all of them before anything is typed). */
export const secondMatches = (P: Profile, q: string, data: HomeData = HOME_DATA): HomeDegree[] => {
  const first = findDegree(P.degree, data), sug = partners(P, data).map((x) => x[0]);
  const pool = q.trim() ? degreeMatches(q, 99, data) : sug.map((l) => findDegree(l, data)).filter((d): d is HomeDegree => !!d);
  return pool.filter((d) => !first || d.l !== first.l)
    .sort((a, b) => Number(sug.includes(b.l)) - Number(sug.includes(a.l)))
    .slice(0, 8);
};

export const nameSize = (n?: string) => { const t = (n || '').trim(); return t.length > 24 ? 'xs' : t.length > 16 ? 'sm' : ''; };
export const initials = (name?: string) => {
  const n = (name || '').trim().split(/\s+/).filter(Boolean);
  return n.length ? (n[0][0] + (n.length > 1 ? n[n.length - 1][0] : '')).toUpperCase() : '?';
};

/** The barcode drawn from the matric number: bar widths and gaps fixed by the text. */
export const barcodeBars = (text?: string) => {
  const t = (text || 'A0000000X').toUpperCase();
  let x = 0;
  const bars: { x: number; w: number }[] = [];
  for (let i = 0; i < t.length * 4; i++) {
    const h = hash(t + i);
    const w = 1 + (h % 3), g = 1 + ((h >>> 3) % 2);
    bars.push({ x, w });
    x += w + g;
  }
  return { bars, width: x };
};

/** How many mods the saved plan for a degree holds (Generate asks before replacing them). */
export const plannedCount = (majorId: string | null | undefined): number => {
  const p = storage.readJSON<{ semesters?: { modules?: unknown[] }[] } | null>(`studyplan:${majorId}`, null);
  try { return p?.semesters ? p.semesters.reduce((n, s) => n + (s.modules || []).length, 0) : 0; } catch { return 0; }
};

/** When a degree's requirements in Moderated may be out of date for this student: they are written
 * for other cohorts (its `batches` leave out the year the student matriculated), or they were last
 * checked before the current academic year began. Null when they're current, or for degrees the
 * planner has no requirements for. `matric` and `currentAy` are "2026-2027". */
export const degreeDataNote = (deg: HomeDegree | undefined, matric: string, currentAy: string): string | null => {
  if (!deg?.p) return null;
  const ay = (batch: string) => batch.replace(/^AY/, '').replace('/', '-');
  const notes: string[] = [];
  if (deg.b?.length && !deg.b.map(ay).includes(matric)) {
    notes.push(`its requirements are for the ${deg.b.map((b) => ayShort(ay(b))).join(', ')} cohort${deg.b.length > 1 ? 's' : ''}, not ${ayShort(matric)}`);
  }
  const began = `${currentAy.slice(0, 4)}-08-01`;
  if (!deg.r || deg.r < began) notes.push(deg.r ? `they were last checked on ${deg.r}, before ${ayShort(currentAy)} began` : "they haven't been checked since " + ayShort(currentAy) + ' began');
  return notes.length ? `Check with your faculty: ${notes.join(', and ')}.` : null;
};
