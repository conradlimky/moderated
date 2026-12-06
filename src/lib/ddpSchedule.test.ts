import { prereqViolations } from './prereqs';
import { describe, expect, it } from 'vitest';
import { composeMajor, composeDoubleDegree, planContext, withPlan, listDegrees } from './compose';
import { buildPlanMajor } from '../hooks/useStudyPlan';

const plan = (home: string, second: string | null, college: string | null) => {
  const raw = composeMajor(home, college)!;
  const ddp = second ? composeDoubleDegree(home, second, college) : null;
  const built = buildPlanMajor(raw, null, [], null, [], [], second);
  return withPlan(built, planContext(built, { secondaries: ddp ? [ddp] : [], secondId: second, ...(ddp ? { ueUnits: 0 } : {}) }));
};
const combos: [string, string | null, string | null][] = [];
// every official pairing both ways round, every degree on its own, and every degree with a few others
// across the faculties (all pairs would be thousands of plans)
const ids = listDegrees().map((d) => d.id);
const colleges = [null, 'nus-college', 'tembusu', 'rvrc'];
const pairs = new Set<string>();
for (const f of Object.values(import.meta.glob('../../shared/data/double-degrees/*.json', { eager: true })) as { default: { degrees: string[] } }[]) {
  pairs.add(f.default.degrees.join('|')); pairs.add([...f.default.degrees].reverse().join('|'));
}
ids.forEach((h, i) => { pairs.add(`${h}|`); for (const k of [7, 13]) pairs.add(`${h}|${ids[(i + k) % ids.length]}`); });
[...pairs].forEach((p, i) => {
  const [h, s] = p.split('|');
  // (two conservatory degrees aren't a double degree anyone can read: they share the same studio courses)
  const music = (id: string) => listDegrees().find((d) => d.id === id)?.faculty === 'music';
  if (h !== s && !(music(h) && music(s))) combos.push([h, s || null, colleges[i % colleges.length]]);
});

describe('generated schedules', () => {
  it.each(combos)('%s + %s (%s)', (home, second, college) => {
    const m = plan(home, second, college);
    // (a heavy pairing takes a fifth year rather than semesters over the limit)
    const years = Math.max(...m.defaultPlan.map((e) => e.year));
    const terms = Array.from({ length: years }, (_, i) => i + 1).flatMap((y) => [1, 2].map((s) => `${y}.${s}`));
    const by = (pred: (cat: string) => boolean) => Object.fromEntries(terms.map((t) => [t,
      m.defaultPlan.filter((e) => `${e.year}.${e.sem}` === t && pred(e.categoryId)).reduce((n, e) => n + (m.moduleCatalog[e.moduleCode]?.mcs ?? 4), 0)]));
    const all = by(() => true);
    // Y1S1 at most 26
    expect(all['1.1']).toBeLessThanOrEqual(26);
    // no course before the courses it needs
    expect(prereqViolations(m.defaultPlan, [...(m.defaultWaivedModules ?? []), ...(m.autoWaivedModules ?? [])].map((w) => w.code))).toEqual([]);
    // college courses come early: none after the first semester with spare college room
    if (college) {
      const col = m.defaultPlan.filter((e) => e.categoryId === college && !e.moduleCode.startsWith('NEP'));
      const last = Math.max(...col.map((e) => (e.year - 1) * 2 + e.sem));
      expect(last).toBeLessThanOrEqual(Math.ceil(col.length / 2) + 2);
    }
    if (second) {
      // both degrees advance together: in Y1–Y3 each semester reads some of each degree
      const a = by((c) => !c.startsWith('double-degree-') && c !== college), b = by((c) => c.startsWith('double-degree-'));
      // (a second degree that mostly overlaps the first, like CS with AI, has little of its own to read)
      const own = Object.values(b).reduce((x, y) => x + y, 0);
      // (Y1S1 can be all first-degree when the second degree starts at level 2000)
      // (over five or six years the turns are looser: each year of Y1–Y3 reads some of each)
      if (own >= 64 && years === 4) for (const t of terms.slice(1, 6)) expect([t, a[t] > 0 && b[t] > 0]).toEqual([t, true]);
      if (own >= 64 && years > 4) for (const y of [2, 3]) expect([y, a[`${y}.1`] + a[`${y}.2`] > 0 && b[`${y}.1`] + b[`${y}.2`] > 0]).toEqual([y, true]);
      expect(Math.max(...Object.values(all))).toBeLessThanOrEqual(Math.min(26, Math.ceil(Object.values(all).reduce((x, y) => x + y, 0) / terms.length) + 4));
    }
  });
});
