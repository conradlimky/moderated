import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HOME_KEY } from '@shared/host';
import { LEDGER_KEY } from '@shared/moduleSync';
import * as storage from '@shared/storage';
import { gpaOf, type GradeCtx } from '../lib/grades/gpa';
import { fetchModule } from '../lib/grades/nusmods';
import { guessScheme, mkAssess, semInfo } from '../lib/grades/scheme';
import { suCheck } from '../lib/grades/su';
import { GRADES_KEY, loadState, saveState, syncHome } from '../lib/grades/state';
import { syncModules } from '../lib/grades/sync';
import { nowTerm } from '../lib/grades/terms';
import type { GradesState } from '../lib/grades/types';
import { isNum } from '../lib/grades/util';

/** Brings the state in step with Home's matriculation year and the planner's mods. Saves it after
 * a student's action, or when that brought in a change (as the legacy page did; opening the tab
 * alone saves nothing). */
const settle = (S: GradesState, action = false) => {
  const home = syncHome(S), mods = syncModules(S), changed = home || mods;
  if (S.view !== 'home' && !S.mods.some((m) => m.id === S.view)) S.view = 'home';
  if (action || changed) saveState(S);
  return S;
};

/** The Grade Predictor's state. Every change is saved at once (as the legacy page saved on every
 * action) and published to the planner; changes from Home, the planner and other browser tabs come
 * in as soon as they are saved. */
export const useGrades = () => {
  const [S, setS] = useState<GradesState>(() => settle(loadState()));
  const latest = useRef(S);
  latest.current = S;
  // storage tells every listener of a write at once, this tab's own writes included: while this
  // tab is saving, what it hears is itself (handled, it would merge the state from before the change)
  const saving = useRef(false);
  const own = <T,>(fn: () => T): T => { saving.current = true; try { return fn(); } finally { saving.current = false; } };

  /** Applies a change to a copy of the state, then settles and saves it. */
  const update = useCallback((fn: (S: GradesState) => void) => {
    const next = structuredClone(latest.current);
    fn(next);
    latest.current = own(() => settle(next, true));
    setS(latest.current);
  }, []);

  useEffect(() => storage.subscribe((key) => {
    if (saving.current) return;
    if (key === GRADES_KEY) {
      // another browser tab saved grades: take its copy, keeping the page on show
      const raw = storage.read(GRADES_KEY);
      if (raw === null || raw === JSON.stringify(latest.current)) return;
      const n = loadState(JSON.parse(raw));
      const view = latest.current.view;
      n.view = n.mods.some((m) => m.id === view) ? view : 'home';
      latest.current = n;
      setS(n);
      return;
    }
    if (key === HOME_KEY || key === LEDGER_KEY || key === null) {
      const next = structuredClone(latest.current);
      const before = JSON.stringify(next);
      own(() => settle(next));
      if (JSON.stringify(next) !== before) { latest.current = next; setS(next); }
    }
  }), []);

  // mods that arrived from the planner get their NUSMods details (scheme, S/U, class sizes) in the background
  const busy = useRef(new Set<string>());
  useEffect(() => {
    const todo = S.mods.filter((m) => m.pending && !busy.current.has(m.id));
    for (const m of todo) {
      if (busy.current.size >= 3) break;
      busy.current.add(m.id);
      void fetchModule(m.code, m.ay).then((d) => {
        busy.current.delete(m.id);
        update((S2) => {
          const t = S2.mods.find((x) => x.id === m.id);
          if (!t) return;
          t.pending = false;
          if (!d) return;
          const info = semInfo(d), pick = info.find((x) => x.sem == t.sem) || info[0] || null; // eslint-disable-line eqeqeq
          const gb = (d.gradingBasisDescription || '').toLowerCase();
          t.semInfo = info; t.faculty = d.faculty || ''; t.title = t.title || d.title || '';
          t.suEligible = !!(d.attributes && d.attributes.su);
          if (/satisfactory|completed/.test(gb)) t.mode = 'cscu';
          const untouched = t.assess.every((a) => !isNum(a.s) && !isNum(a.mean));
          if (untouched) t.assess = mkAssess(guessScheme(d, t.code, pick ? pick.exam : true));
        });
      });
    }
  }, [S.mods, update]);

  // S/U choices that stand, and the cGPA before any S/U (for the "Lowers cGPA" warning)
  const su = useMemo(() => suCheck(S, nowTerm().ay), [S]);
  const ctx: GradeCtx = useMemo(() => ({ rho: S.rho, valid: su.valid }), [S.rho, su]);
  const base = useMemo(() => gpaOf(S.mods, true, ctx).v, [S.mods, ctx]);

  return { S, update, su, ctx, base };
};
export type Grades = ReturnType<typeof useGrades>;
