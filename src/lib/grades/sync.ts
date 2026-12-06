/** Module Planner ⇄ Grade Predictor: both reconcile with one shared list keyed by mod code, by a
 * three-way merge against the list as this tab last saw it (shared/moduleSync.ts, the one copy
 * of the algorithm both tabs use). */
import { reconcileModules, type SyncBook } from '@shared/moduleSync';
import { buildModule } from './scheme';
import { ayOfYear, yearOf } from './terms';
import type { GradesState } from './types';
import { isNum } from './util';

/** Publishes this tab's mods and takes in what the planner changed. Mods from the planner are
 * marked `pending` until their NUSMods details arrive. Returns whether the mods changed. */
export const syncModules = (S: GradesState): boolean => {
  const cur: SyncBook = {};
  for (const m of S.mods) {
    // a term before matriculation (the matriculation year moved later) is published as year 1:
    // nothing the student keeps here is ever taken as removed
    const y = Math.max(1, yearOf(m.ay, S.matric));
    cur[m.code] = { code: m.code, title: m.title || '', units: isNum(m.units) ? +m.units : 4, year: y, sem: +m.sem };
  }
  const { add, remove, move } = reconcileModules('grades', cur);
  if (!add.length && !remove.length && !move.length) return false;
  if (remove.length) S.mods = S.mods.filter((m) => !remove.includes(m.code));
  for (const e of move) S.mods.filter((m) => m.code === e.code).forEach((m) => {
    if (yearOf(m.ay, S.matric) !== e.year || +m.sem !== e.sem) { m.ay = ayOfYear(e.year, S.matric); m.sem = e.sem; }
    if (isNum(e.units) && +m.units !== e.units) m.units = e.units;
  });
  for (const e of add) {
    if (S.mods.some((m) => m.code === e.code)) continue;
    const m = buildModule(e.code, null, { ay: ayOfYear(e.year, S.matric), sem: e.sem }, { title: e.title, units: e.units });
    m.pending = true;
    S.mods.push(m);
  }
  return true;
};
