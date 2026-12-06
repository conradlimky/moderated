import * as storage from './storage';

/** The Moderated site embeds this planner in a frame. Share links and imports use the
 * outer page's address so a link opens the site on the Module Planner tab. */
export const hostWindow = (): Window => {
  try {
    if (window.top && window.top !== window && window.top.location.href) return window.top;
  } catch {
    /* cross-origin parent: fall back to this frame */
  }
  return window;
};

/** Profile the student fills in on the site's Home tab. */
export interface HomeProfile {
  v?: number;
  name?: string;
  matricNo?: string;        // the matric number, e.g. "A0123456X"
  matric?: string;          // e.g. "2025-2026"
  majorId?: string | null;  // a planner major id, when the degree is one the planner supports
  /** @deprecated older profiles: the degree's name, now in `degree` */
  degreeLabel?: string;
  degree?: string;
  secondDegree?: string;    // the second degree's name as entered on Home
  college?: string | null; // as named on Home ("NUS College"); a modifier on the degree
  doubleDegreeId?: string | null;
  secondMajorId?: string | null;
  minorIds?: string[];
  admission?: number;       // advanced-placement units: 0 for JC / high school, 20–40 for polytechnic
  pathways?: string[];      // global pathways: sep, gex, regional-iex, siip, noc (NOC without a duration)
}
export const HOME_KEY = 'moderated.profile';
/** Home's "Generate sample plan" leaves the time of the request here; the planner runs it once. */
export const GENERATE_KEY = 'moderated.generate';
export const readHomeProfile = (): HomeProfile | null => {
  return storage.readJSON<HomeProfile | null>(HOME_KEY, null);
};
export const writeHomeProfile = (p: HomeProfile) => {
  storage.writeJSON(HOME_KEY, p);
};
/** The academic year and semester a date falls in: AY2026/27 runs from August 2026, Semester 2
 * from January. The same rule as Home and the Grade Predictor. */
export const academicTerm = (date = new Date()) => {
  const y = date.getFullYear(), m = date.getMonth() + 1;
  return { year: m >= 8 ? y : y - 1, sem: m >= 8 ? 1 : 2 };
};
export const yearOfStudy = (matric?: string): number | null => {
  if (!matric) return null;
  return Math.max(1, academicTerm().year - Number(matric.slice(0, 4)) + 1);
};
