import { describe, expect, it } from 'vitest';
import type { RequirementRule } from '@shared/types';
import { inRound, isTutType, normalizeCourseReg, ordered, rankBids, tierOf, type BidOption, type Slot } from './coursereg';
import type { Lesson } from './timetable';

const L = (code: string, lessonType: string, classNo: string, day: number, start: number): Lesson =>
  ({ code, lessonType, classNo, day, start: start * 60, end: (start + 2) * 60, weeks: { numbers: [1, 2, 3] }, venue: '' });
const opt = (code: string, classNo: string, day: number, start: number, lessonType = 'Lecture'): BidOption =>
  ({ code, lessonType, classNo, lessons: [L(code, lessonType, classNo, day, start)] });
const rule = (fulfilledBy: string[], categoryId = 'cs-foundation'): RequirementRule => ({ name: fulfilledBy.join(), fulfilledBy, categoryId } as RequirementRule);

describe('tierOf', () => {
  const major = { collegeId: 'nus-college', requirements: [rule(['CS2040S']), rule(['CS3*', 'CS4*'], 'breadth-depth'), rule(['ES2660', 'GEA1000'], 'computing-common'), rule(['NTW2*'], 'nus-college'), rule(['*'], 'unrestricted-electives')] };
  const second = [{ kind: 'second-major' as const, requirements: [rule(['EC2101'])] }, { kind: 'minor' as const, requirements: [rule(['ST2*'])] }];
  it('takes the highest category any programme gives the module', () => {
    expect(tierOf('NTW2035', major, second)).toBe('College');
    expect(tierOf('CS2040S', major, second)).toBe('Major core');
    expect(tierOf('CS3230', major, second)).toBe('Major');
    expect(tierOf('ES2660', major, second)).toBe('Faculty requirement');
    expect(tierOf('GEA1000', major, second)).toBe('Elective');
    expect(tierOf('EC2101', major, second)).toBe('Second major');
    expect(tierOf('ST2131', major, second)).toBe('Minor');
    // a bare * (any module) names nothing
    expect(tierOf('PL1101E', major, second)).toBe('Elective');
  });
  it('keeps Round 1 to modules that count towards a programme', () => {
    expect(inRound('Round 1', 'Elective')).toBe(false);
    expect(inRound('Round 1', 'Minor')).toBe(true);
    expect(inRound('Round 2', 'Elective')).toBe(true);
  });
  it('balloted lesson types', () => {
    expect(['Tutorial', 'Laboratory', 'Recitation', 'Tutorial Type 2', 'Lecture', 'Sectional Teaching'].map(isTutType)).toEqual([true, true, true, true, false, false]);
  });
});

describe('rankBids', () => {
  it('gives each slot its first choice in the top ranks, in the student\'s order, then the alternatives', () => {
    const slots: Slot[] = [
      { key: 'A', options: [opt('A', '1', 0, 10), opt('A', '2', 1, 10)] },
      { key: 'B', options: [opt('B', '1', 2, 10), opt('B', '2', 3, 10)] },
    ];
    expect(rankBids(slots, []).map((b) => `${b.rank} ${b.code} ${b.classNo}`)).toEqual(['1 A 1', '2 B 1', '3 A 2', '4 B 2']);
  });
  it('starts a slot with the Timetable\'s class, and orders the rest by fewest clashes with other first choices', () => {
    const slots: Slot[] = [
      { key: 'A', options: [opt('A', '1', 0, 10), opt('A', '2', 1, 10), opt('A', '3', 2, 10)], preferred: 2 },
      { key: 'B', options: [opt('B', '1', 0, 10)] },
    ];
    expect(rankBids(slots, []).map((b) => `${b.code} ${b.classNo}`)).toEqual(['A 3', 'B 1', 'A 2', 'A 1']);
  });
  it('without a Timetable class, first picks the option clashing least with the choices before it', () => {
    const slots: Slot[] = [
      { key: 'A', options: [opt('A', '1', 0, 10)] },
      { key: 'B', options: [opt('B', '1', 0, 11), opt('B', '2', 1, 10)] },
    ];
    expect(rankBids(slots, []).map((b) => `${b.code} ${b.classNo}`)).toEqual(['A 1', 'B 2', 'B 1']);
  });
  it('leaves out options clashing with classes already held, and stops at 20', () => {
    const held = [L('X', 'Lecture', '1', 0, 10)];
    const bids = rankBids([{ key: 'A', options: [opt('A', '1', 0, 10), opt('A', '2', 1, 10)] }], held);
    expect(bids.map((b) => b.classNo)).toEqual(['2']);
    const many: Slot[] = Array.from({ length: 30 }, (_, i) => ({ key: `M${i}`, options: [opt(`M${i}`, '1', i % 5, 8 + (i % 6))] }));
    expect(rankBids(many, [])).toHaveLength(20);
  });
});

describe('saved choices', () => {
  it('keeps what is well formed', () => {
    expect(normalizeCourseReg({ round: 'TutReg 2', term: '2-2', terms: { '2-2': { extra: ['CS2030S', 3], order: ['CS2040S'], allocated: 'x' } } }))
      .toEqual({ round: 'TutReg 2', term: '2-2', terms: { '2-2': { extra: ['CS2030S'], order: ['CS2040S'], allocated: [] } } });
    expect(normalizeCourseReg({ round: 'Round 9' })).toEqual({ terms: {} });
  });
  it('orders the term\'s modules: the student\'s order, then the rest', () => {
    expect(ordered(['A', 'B', 'C'], ['C', 'X', 'A'])).toEqual(['C', 'A', 'B']);
  });
});
