/** One rule for every specialisation kind (CS focus areas, BBA majors). */
import { describe, expect, it } from 'vitest';
import { fromBusinessMajors, fromFocusAreas, progressNote, specialisationStatuses } from './specialisations';

const ai = fromFocusAreas([{ id: 'ai', label: 'Artificial Intelligence', primaries: ['CS3243', 'CS3244', 'CS4246', 'CS4248'], minCourses: 3, minSeniorCourses: 1 }]);
const status = (specs: ReturnType<typeof fromFocusAreas>, planned: string[]) => specialisationStatuses(specs, planned);

describe('focus areas', () => {
  it('need the primary count', () => expect(status(ai, ['CS3243', 'CS3244'])[0].complete).toBe(false));
  it('need one primary at level 4000', () => {
    expect(status(ai, ['CS3243', 'CS3244', 'CS4246'])[0].complete).toBe(true);
    expect(status(fromFocusAreas([{ id: 'x', label: 'X', primaries: ['CS3243', 'CS3244', 'CS3245', 'CS4246'] }]), ['CS3243', 'CS3244', 'CS3245'])[0].complete).toBe(false);
  });
  it('count a primary read under a variant code', () => expect(status(ai, ['CS3243', 'CS3244', 'CS4248A'])[0].groups[0].done).toContain('CS4248'));
  it('show progress', () => expect(progressNote(status(ai, ['CS3243', 'CS3244'])[0])).toBe('2/3'));
});

describe('business majors', () => {
  const specs = fromBusinessMajors(['finance', 'marketing']);
  it('need every compulsory course and each level group', () => {
    const fin = status(specs, ['MNO2705', 'FIN3701', 'FIN3702', 'FIN3703', 'BSP4701']).find((s) => s.spec.id === 'finance')!;
    expect(fin.compulsoryDone).toHaveLength(5);
    expect(fin.complete).toBe(fin.spec.groups.every((g) => g.count === 0));
  });
  it('a course every major lists (MNO2705) starts none of them', () => {
    expect(status(specs, ['MNO2705', 'BSP4701']).every((s) => !s.started)).toBe(true);
    expect(status(specs, ['MKT3701'])[0].spec.id).toBe('marketing');
  });
  it('list the furthest along first', () => expect(status(specs, ['MKT3701', 'MKT3702']).map((s) => s.spec.id)).toEqual(['marketing', 'finance']));
});
