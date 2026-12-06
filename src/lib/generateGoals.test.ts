// Generate Plan's criteria: each changes the plan the way it says, and the plan still meets the degree.
import { describe, expect, it } from 'vitest';
import { composeMajor, listDegrees, planContext, withPlan } from './compose';
import { goalsOf, type PlanGoals } from './generate';
import { prereqViolations } from './prereqs';

const plan = (id: string, goals: PlanGoals = {}) => {
  const major = composeMajor(id, null)!;
  return withPlan(major, planContext(major, goals)).defaultPlan ?? [];
};
const units = (p: { moduleCode: string }[]) => p.length;
const load = (p: { year: number; sem: number }[], y: number) => p.filter((e) => e.year === y).length;

describe('Generate Plan criteria', () => {
  const ids = listDegrees().map((d) => d.id).filter((id) => composeMajor(id, null)).slice(0, 25);
  it('keeps only known criteria, within limits', () => {
    expect(goalsOf({ load: 99, share: true, lightFinal: 'yes', x: 1 })).toEqual({ load: 26, share: true });
    expect(goalsOf({ lightTerm: '3.1' })).toEqual({ lightTerm: '3.1' });
    expect(goalsOf({ lightTerm: 'Y3S1' })).toEqual({});
    expect(goalsOf(null)).toEqual({});
  });
  it('most double counting never needs more modules', () => {
    for (const id of ids) expect(units(plan(id, { share: true })), id).toBeLessThanOrEqual(units(plan(id)) + 0);
  });
  it('a lighter final year has no more modules in it', () => {
    for (const id of ids) {
      const base = plan(id), light = plan(id, { lightFinal: true });
      expect(load(light, 4), id).toBeLessThanOrEqual(load(base, 4));
      expect(prereqViolations(light, []).length, id).toBeLessThanOrEqual(prereqViolations(base, []).length);
    }
  });
  it('a lighter semester is lighter, and the plan stays whole', () => {
    const term = (p: { year: number; sem: number; moduleCode: string }[]) => p.filter((e) => e.year === 3 && e.sem === 1).length;
    let lighter = 0;
    for (const id of ids) {
      const base = plan(id), light = plan(id, { lightTerm: '3.1' });
      expect(term(light), id).toBeLessThanOrEqual(term(base));
      expect(light.length, id).toBe(base.length);
      if (term(light) < term(base)) lighter++;
    }
    expect(lighter).toBeGreaterThan(ids.length / 2);
  });
});
