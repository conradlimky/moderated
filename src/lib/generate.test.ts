import { plannedPrereqs, prereqViolations } from './prereqs';
import { describe, expect, it } from 'vitest';
import presets from './__fixtures__/presets.json';
import { composeMajor } from './compose';
import { spanOf, termUnits } from './studyPlan';

type Entry = { year: number; sem: number; moduleCode: string; categoryId: string };
const PRESETS = presets as Record<string, Record<string, Entry[]>>;
const bag = (plan: Entry[]) => plan.filter((e) => !e.moduleCode.startsWith('UE')).map((e) => `${e.moduleCode}@${e.categoryId}`).sort();
const ue = (plan: Entry[]) => plan.filter((e) => e.moduleCode.startsWith('UE')).length;
const terms = (plan: Entry[]) => Object.fromEntries(plan.map((e) => [e.moduleCode, `${e.year}.${e.sem}`]));

describe('the generator reproduces the sample plans it replaced', () => {
  for (const [degree, byCollege] of Object.entries(PRESETS)) {
    for (const [college, preset] of Object.entries(byCollege)) {
      if (!preset.length) continue;
      it(`${degree} (${college}): same modules, same buckets, same number of electives`, () => {
        const plan = composeMajor(degree, college === 'plain' ? null : college)!.defaultPlan;
        expect(bag(plan)).toEqual(bag(preset));
        expect(ue(plan)).toBe(ue(preset));
      });
      it(`${degree} (${college}): the programme's modules keep their semesters`, () => {
        const plan = composeMajor(degree, college === 'plain' ? null : college)!.defaultPlan;
        const got = terms(plan), want = terms(preset);
        // the programme's own courses (common-curriculum and college courses are scheduled around them)
        // (a preset that reads a course before what NUSMods says it needs gives way: the plan moves
        // the prerequisite earlier or the course later)
        const presetPlanned = new Set(preset.map((e) => e.moduleCode));
        // (and so may anything tied to those courses by a prerequisite, either way)
        const moved = new Set(prereqViolations(preset).map(([c]) => c));
        for (let grew = true; grew;) {
          grew = false;
          for (const e of preset) {
            const ties = plannedPrereqs(e.moduleCode, presetPlanned);
            if (!moved.has(e.moduleCode) && ties.some((c) => moved.has(c))) { moved.add(e.moduleCode); grew = true; }
            if (moved.has(e.moduleCode)) for (const c of ties) if (!moved.has(c)) { moved.add(c); grew = true; }
          }
        }
        const own = preset.filter((e) => !/-common$|^nus-college$|^unrestricted-electives$/.test(e.categoryId) && !moved.has(e.moduleCode)).map((e) => e.moduleCode);
        expect(own.filter((c) => got[c] !== want[c]).map((c) => `${c} ${got[c]}≠${want[c]}`)).toEqual([]);
      });
      it(`${degree} (${college}): 160 units, no semester above 26, college modules two a semester from Y1S1`, () => {
        const major = composeMajor(degree, college === 'plain' ? null : college)!;
        const load: Record<string, number> = {};
        for (const e of major.defaultPlan) load[`${e.year}.${e.sem}`] = (load[`${e.year}.${e.sem}`] ?? 0) + termUnits(e.moduleCode, major.moduleCatalog[e.moduleCode]?.mcs ?? 4);
        const waived = (major.autoWaivedModules ?? []).reduce((n, w) => n + w.mcs, 0);
        expect(Object.values(load).reduce((a, b) => a + b, 0)).toBe(160);
        expect(Math.max(...Object.values(load))).toBeLessThanOrEqual(26);
        expect(waived).toBeGreaterThanOrEqual(0);
        const col = major.defaultPlan.filter((e) => e.categoryId === major.collegeId && spanOf(e.moduleCode) === 1);
        if (col.length) expect(Math.max(...col.map((e) => (e.year - 1) * 2 + e.sem))).toBeLessThanOrEqual(Math.ceil(col.length / 2) + 1);
      });
    }
  }
});
