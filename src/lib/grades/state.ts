/** The Grade Predictor's saved state (`moderated.v1`) and the profile it follows. */
import { HOME_KEY, type HomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { ayList, nowTerm } from './terms';
import type { GradesState } from './types';
import { uid } from './util';

export const GRADES_KEY = 'moderated.v1';

/** Reads the saved state and fills in what older saves lack (as legacy moderated.html did on load).
 * Nothing is saved here. */
export const loadState = (raw: unknown = storage.readJSON<unknown>(GRADES_KEY, null), now = nowTerm()): GradesState => {
  let S = (raw && typeof raw === 'object' ? structuredClone(raw) : null) as (GradesState & { ay?: string; sem?: number }) | null;
  if (!S || !Array.isArray(S.mods)) S = { prior: { gpa: '', units: '' }, mods: [], view: 'home', disp: 'raw', preSU: false, rho: 0.5 } as unknown as GradesState;
  S.term = S.term || { ay: S.ay || now.ay, sem: S.sem || now.sem };
  S.mods.forEach((m) => {
    m.id = m.id || uid(); m.ay = m.ay || S!.term.ay; m.sem = +(m.sem || S!.term.sem);
    if (m.suEligible === undefined) m.suEligible = null;
    delete (m as { _busy?: unknown })._busy;
  });
  if (S.view !== 'home' && !S.mods.find((m) => m.id === S!.view)) { const f = S.mods.find((m) => m.code === S!.view); S.view = f ? f.id : 'home'; }
  delete S.ay; delete S.sem;
  S.matric = S.matric || now.ay;
  S.suPlan = S.suPlan || {};
  return S;
};

export const saveState = (S: GradesState) => storage.writeJSON(GRADES_KEY, S);

export const homeProfile = (): HomeProfile | null => storage.readJSON<HomeProfile | null>(HOME_KEY, null);

/** Inside the site the matriculation year comes from Home. When it changes, a term outside the
 * new four years moves to the first one. Returns whether anything changed. */
export const syncHome = (S: GradesState, now = nowTerm()): boolean => {
  const hp = homeProfile();
  if (hp && hp.matric && hp.matric !== S.matric) {
    S.matric = hp.matric;
    if (!ayList(S, now).includes(S.term.ay)) S.term = { ay: S.matric, sem: 1 };
    return true;
  }
  return false;
};
