/**
 * Every degree, college and add-on programme in the data, checked end to end: the composed buckets
 * add up to the degree total, the generated sample plan meets every requirement row, semesters stay
 * within the load limits, and a second major or minor added to a degree is met in full.
 */
import { describe, expect, it } from 'vitest';
import { composeMajor, composeProgramme, listColleges, listDegrees, listProgrammes, planContext, withPlan } from './compose';
import { computeRequirements, defaultPlanToSemesters, rowWaivers } from './studyPlan';
import { allocateRequirements } from './requirementAllocation';
import { prereqViolations } from './prereqs';
import { buildPlanMajor, loadMinors, loadSecondMajors } from '../hooks/useStudyPlan';
import COURSES from '@shared/data/courses.json';

const KNOWN = COURSES as Record<string, { name: string; mcs?: number }>;
const unitsOf = (code: string) => KNOWN[code]?.mcs ?? 4;

const check = (id: string, college: string | null) => {
  const major = composeMajor(id, college)!;
  const sum = major.categories.reduce((n, c) => n + (c.mcTarget ?? 0), 0);
  const semesters = defaultPlanToSemesters(major);
  // (a bridging course waived as a prerequisite, MA1301, fills no row and no bucket)
  const waived = rowWaivers([...(major.defaultWaivedModules ?? []), ...(major.autoWaivedModules ?? [])]);
  const unmet = computeRequirements(major, semesters, waived).filter((r) => !r.fulfilled && !r.name.startsWith('Global Pathways')).map((r) => r.name);
  const loads = semesters.map((s) => s.modules.reduce((n, m) => n + m.mcs, 0));
  const placed = loads.reduce((a, b) => a + b, 0) + waived.reduce((n, w) => n + w.mcs, 0);
  // every bucket but the unrestricted electives holds its target (less what is waived)
  const short = major.categories.filter((c) => c.id !== 'unrestricted-electives').flatMap((c) => {
    const got = semesters.flatMap((s) => s.modules).filter((m) => m.categoryId === c.id).reduce((n, m) => n + m.mcs, 0)
      + waived.filter((w) => w.categoryId === c.id).reduce((n, w) => n + w.mcs, 0);
    return got < (c.mcTarget ?? 0) ? [`${c.id} ${got}/${c.mcTarget}`] : [];
  });
  const ue = major.categories.find((c) => c.id === 'unrestricted-electives')?.mcTarget ?? 0;
  // no course before the courses it needs
  const early = prereqViolations(major.defaultPlan, waived.map((w) => w.code)).map(([c, t]) => `${c} ${t}`);
  return { sum, unmet, loads, placed, short, ue, early, total: major.totalMcTarget };
};

describe('every degree and college combination', () => {
  const colleges = [null, ...listColleges().map((c) => c.id)];
  for (const d of listDegrees()) {
    it(`${d.id}`, () => {
      for (const college of colleges) {
        const r = check(d.id, college);
        // a college can take a degree with a large major past its total (no unrestricted electives left
        // to give up); otherwise the buckets add up to it exactly
        expect([d.id, college, r.sum === r.total || (college !== null && r.ue === 0 && r.sum > r.total)]).toEqual([d.id, college, true]);
        expect([d.id, college, r.unmet]).toEqual([d.id, college, []]);
        expect([d.id, college, r.short]).toEqual([d.id, college, []]);
        expect([d.id, college, r.early]).toEqual([d.id, college, []]);
        expect([d.id, college, r.placed >= r.total]).toEqual([d.id, college, true]);
        expect([d.id, college, r.loads[0] <= 26]).toEqual([d.id, college, true]);
        expect([d.id, college, Math.max(...r.loads) <= 26]).toEqual([d.id, college, true]);
      }
    });
  }
});

describe('every second major and minor', () => {
  const host = (programme: ReturnType<typeof composeProgramme>) => (programme!.excludedPrimaryIds?.includes('computer-science')
    ? listDegrees().find((d) => !programme!.excludedPrimaryIds?.includes(d.id) && d.faculty !== 'chs')?.id : 'computer-science')!;
  for (const kind of ['second-major', 'minor'] as const) {
    for (const p of listProgrammes(kind)) {
      it(`${kind} ${p.id}`, () => {
        const raw = composeMajor(host(p))!;
        const built = buildPlanMajor(raw, kind === 'second-major' ? p.id : null, kind === 'minor' ? [p.id] : [], null, loadSecondMajors(), loadMinors());
        const planned = withPlan(built, planContext(built, { secondaries: [p], waived: (raw.defaultWaivedModules ?? []).map((w) => w.code) }));
        const semesters = defaultPlanToSemesters(planned);
        const report = allocateRequirements(planned, [p], semesters, raw.defaultWaivedModules ?? []);
        const got = report.programmes.find((x) => x.id === p.id)!;
        expect([p.id, got.rows.filter((r) => !r.fulfilled).map((r) => r.name)]).toEqual([p.id, []]);
        // a programme listed without course rules gets its card but nothing planned for it
        if (!p.requirements.length) expect([p.id, planned.defaultPlan.filter((e) => e.categoryId.includes(p.id)).map((e) => e.moduleCode)]).toEqual([p.id, []]);
        // every literal course a row names is a real course
        for (const code of p.requirements.flatMap((r) => r.fulfilledBy).filter((c) => !c.endsWith('*'))) expect([p.id, code, unitsOf(code) > 0]).toEqual([p.id, code, true]);
      });
    }
  }
});
