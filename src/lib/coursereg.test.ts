import { describe, expect, it } from 'vitest';
import type { RequirementRule } from '@shared/types';
import { BIDS, courseBids, fitShares, inRound, isTutType, chanceOver, finalDemands, liveKey, mainSlots, MAX_SCORE, normalizeCourseReg, ordered, outlooks, priorityScore, rankBids, reportFor, reserveChance, roundUnits, rowOf, simulate, standing, tierOf, winChance, type Bid, type BidOption, type DemandData, type Slot } from './coursereg';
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
  it('puts a slot\'s likeliest class first, and lessens one clashing with a likely class ranked above', () => {
    const slots: Slot[] = [{ key: 'M', options: [opt('M', 'C3', 1, 15), opt('M', 'A1', 1, 12)], preferred: 0 }];
    const odds = (o: BidOption) => ({ C3: 0.08, A1: 0.85 } as Record<string, number>)[o.classNo!];
    expect(rankBids(slots, [], BIDS, odds).map((b) => b.classNo)).toEqual(['A1', 'C3']);
    // without chances the Timetable's class comes first, as before
    expect(rankBids(slots, []).map((b) => b.classNo)).toEqual(['C3', 'A1']);
    const two: Slot[] = [{ key: 'X', options: [opt('X', '1', 0, 10)] }, { key: 'Y', options: [opt('Y', '1', 0, 10), opt('Y', '2', 2, 10)] }];
    const chance = (o: BidOption) => (o.code === 'X' ? 0.95 : o.classNo === '1' ? 0.9 : 0.6);
    expect(rankBids(two, [], BIDS, chance).map((b) => `${b.code}${b.classNo}`)).toEqual(['X1', 'Y2', 'Y1']);
  });
  it('a bid won in every run shows its own chance, not certainty', () => {
    const bid = (code: string, rank: number): Bid => ({ ...opt(code, '1', rank, 10), rank, slot: code });
    const r = simulate([bid('A', 1), bid('B', 2)], [0.9994, 1], { held: [], units: () => 4, maxUnits: 26, heldUnits: 0, runs: 50 });
    expect(r.bids).toEqual([0.9994, 1]);
    expect(r.slots).toEqual({ A: 0.9994, B: 1 });
    expect(r.all).toBeCloseTo(0.9994, 10);
  });
  it('with the timetable considered: the Timetable\'s class first, then the classes in the most clash-free timetables', () => {
    // X 1 clashes with Y 1; X 2 clashes with nothing: X 2 is in both timetables, X 1 in one
    const slots: Slot[] = [
      { key: 'X', options: [opt('X', '1', 0, 10), opt('X', '2', 1, 10)] },
      { key: 'Y', options: [opt('Y', '1', 0, 10), opt('Y', '2', 2, 10)], preferred: 1 },
    ];
    const fit = fitShares(slots, [])!;
    expect(fit.total).toBe(3);
    expect(slots[0].options.map((o) => fit.counts.get(o))).toEqual([1, 2]);
    expect(slots[0].options.map((o) => fit.shares.get(o))).toEqual([0.5, 1]);
    expect(rankBids(slots, [], BIDS, undefined, fit.shares).map((b) => `${b.code}${b.classNo}`)).toEqual(['X2', 'Y2', 'X1', 'Y1']);
    // the criteria count first: with Tuesdays off, X 2 is out
    const off = fitShares(slots, [], { daysOff: [1] })!;
    expect(slots[0].options.map((o) => off.counts.get(o) ?? 0)).toEqual([1, 0]);
    // a slot with nothing that fits: no fit at all
    expect(fitShares([{ key: 'Z', options: [opt('Z', '1', 0, 10)] }], [L('H', 'Lecture', '1', 0, 10)])).toBeUndefined();
  });
  it('gives later ranks to the module most at risk, not backups for a near-certain one', () => {
    const slots: Slot[] = [
      { key: 'A', options: [opt('A', '1', 0, 8), opt('A', '2', 1, 8), opt('A', '3', 2, 8)] },
      { key: 'B', options: [opt('B', '1', 3, 8), opt('B', '2', 4, 8), opt('B', '3', 0, 14)] },
    ];
    const chance = (o: BidOption) => (o.code === 'A' ? 0.99 : 0.4);
    expect(rankBids(slots, [], BIDS, chance).map((b) => `${b.code}${b.classNo}`)).toEqual(['A1', 'B1', 'B2', 'B3', 'A2', 'A3']);
  });
  it('leaves out options clashing with classes already held, and stops at 20', () => {
    const held = [L('X', 'Lecture', '1', 0, 10)];
    const bids = rankBids([{ key: 'A', options: [opt('A', '1', 0, 10), opt('A', '2', 1, 10)] }], held);
    expect(bids.map((b) => b.classNo)).toEqual(['2']);
    const many: Slot[] = Array.from({ length: 30 }, (_, i) => ({ key: `M${i}`, options: [opt(`M${i}`, '1', i % 5, 8 + (i % 6))] }));
    expect(rankBids(many, [])).toHaveLength(20);
  });
});

describe('main choices and reserves (Rounds 1 to 3)', () => {
  const slot = (key: string, ...options: BidOption[]): Slot => ({ key, options });
  const show = (bids: Bid[]) => bids.map((b) => `${b.rank}${b.reserveOf ? 'r' : ''} ${b.code}${b.classNo}`);
  it('a round holds 23 AU before Round 3, then the most a semester takes', () => {
    expect([roundUnits('Round 1', 26), roundUnits('Round 2', 26), roundUnits('Round 3', 26)]).toEqual([23, 23, 26]);
  });
  it('fills the main list in the student\'s order, up to the round\'s AU and 8 ranks; what is left can be a reserve', () => {
    const slots = ['A', 'B', 'C', 'D'].map((c, i) => slot(c, opt(c, '1', i, 10)));
    const units = (c: string) => (c === 'D' ? 2 : 4);
    expect(mainSlots(slots, [], units, 10).map((s) => s.key)).toEqual(['A', 'B', 'D']); // C's 4 AU don't fit, D's 2 do
    // a module every class of which clashes with one held takes no place
    expect(mainSlots(slots, [L('H', 'Lecture', '1', 0, 10)], units, 10).map((s) => s.key)).toEqual(['B', 'C', 'D']);
    expect(mainSlots(Array.from({ length: 12 }, (_, i) => slot(`M${i}`, opt(`M${i}`, '1', i % 5, 8))), [], () => 1, 23)).toHaveLength(8);
  });
  it('gives each main choice up to two reserves at its rank: its own other classes, then a module left out; every class once', () => {
    const main = [slot('A', opt('A', '1', 0, 10), opt('A', '2', 1, 10), opt('A', '3', 2, 10), opt('A', '4', 3, 10)), slot('B', opt('B', '1', 4, 10))];
    const rest = [slot('S', opt('S', '1', 3, 14))];
    expect(show(courseBids(main, rest, []))).toEqual(['1 A1', '2 B1', '1r A2', '1r A3', '2r S1']);
    expect(courseBids(main, rest, []).filter((b) => b.reserveOf).map((b) => `${b.reserveOf}<${b.slot}`)).toEqual(['A<A', 'A<A', 'B<S']);
  });
  it('a reserve that could never come (clashing with a near-certain main choice) gives way to one that could', () => {
    const main = [slot('A', opt('A', '1', 0, 10), opt('A', '2', 1, 10), opt('A', '3', 1, 11)), slot('B', opt('B', '1', 1, 10))];
    const rest = [slot('S', opt('S', '1', 3, 14))];
    expect(show(courseBids(main, rest, [], (o) => (o.code === 'B' ? 1 : 0.5)))).toEqual(['1 A1', '2 B1', '1r S1', '1r A2']);
  });
  it('a reserve is chosen after every student\'s main choices: only a class with places left over', () => {
    expect(reserveChance(0.5, [100, 60, 60, 0])).toBeGreaterThan(0.99);
    expect(reserveChance(0.99, [20, 40, 20, 20])).toBeLessThan(0.01); // however high it stands
    expect(reserveChance(0.99, [20, 40, 20, 20])).toBeLessThan(winChance(0.99, [20, 40, 20, 20]));
    expect(reserveChance(0.5, [1200, 1000, 1000, 0])).toBeGreaterThan(0.99); // the largest modules too
    // places taken beyond the main bids last time went to reserves, who compete too
    expect(reserveChance(0.2, [20, 10, 19, 0])).toBeLessThan(reserveChance(0.9, [20, 10, 19, 0]));
  });
  it('simulates mains first, then a lost main choice\'s reserves, one at most', () => {
    const b = (code: string, classNo: string, rank: number, day: number, reserveOf?: string): Bid => ({ ...opt(code, classNo, day, 10), rank, slot: code, ...(reserveOf ? { reserveOf } : {}) });
    const o = { held: [], units: () => 4, maxUnits: 23, heldUnits: 0, runs: 4000 };
    // A is always lost: its first reserve S comes, so its second (T) never does; B is won, so its reserve never runs
    const r = simulate([b('A', '1', 1, 0), b('B', '1', 2, 1), b('S', '1', 1, 2, 'A'), b('T', '1', 1, 3, 'A'), b('U', '1', 2, 4, 'B')], [0, 1, 1, 1, 1], o);
    expect(r.bids).toEqual([0, 1, 1, 0, 0]);
    expect(r.all).toBe(0); // S stands in for A, but A itself is missed
    // a lower main choice comes before a higher one's reserve: the reserve clashing with it never comes
    const late = simulate([b('A', '1', 1, 0), b('B', '1', 2, 1), b('A', '2', 1, 1, 'A')], [0, 1, 1], o);
    expect(late.slots).toEqual({ A: 0, B: 1 });
    // a module won through its own reserve counts
    expect(simulate([b('A', '1', 1, 0), b('A', '2', 1, 1, 'A')], [0, 1], o).all).toBe(1);
    // whether a reserve is needed isn't known when its main choice's chance isn't
    expect(simulate([b('A', '1', 1, 0), b('A', '2', 1, 1, 'A')], [undefined, 1], o)).toEqual({ bids: [undefined, undefined], slots: { A: undefined }, all: undefined });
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

describe('Priority Score and chances', () => {
  it('A × B × C: category, year, rank', () => {
    expect(priorityScore('Major core', 2, 1)).toEqual({ a: 6, b: 2, c: 8, score: 96 });
    expect(priorityScore('Elective', 6, 8)).toEqual({ a: 1, b: 4, c: 1, score: 4 });
    expect(priorityScore('College', 4, 1).score).toBe(MAX_SCORE);
  });
  it('a class with room to spare is near certain; a full one goes to those standing higher in the category', () => {
    expect(standing({ b: 1, c: 8 })).toBeCloseTo(0.48, 1); // Year 1, rank 1: ahead of about half
    expect(standing({ b: 4, c: 8 })).toBeCloseTo(0.98, 2);
    expect(standing({ b: 1, c: 1 })).toBeCloseTo(0.016, 3);
    expect(winChance(0.1, [150, 75, 75, 0])).toBeCloseTo(1, 6);
    // a class that filled exactly last time isn't certain: one more bidder ahead and it's gone
    const exact = winChance(standing({ b: 1, c: 8 }), [12, 12, 12, 0]);
    expect(exact).toBeLessThan(1);
    expect(exact).toBeGreaterThan(0.95);
    expect(winChance(0.5, [null, 30, 0, 30])).toBe(0);
    expect(winChance(0.1, [null, 81, 10, 71])).toBeLessThan(0.01);
    expect(winChance(1, [null, 81, 10, 71])).toBe(1);
    expect(winChance(0.5, [150, 159, 150, 9])).toBeGreaterThan(0.99); // 150 places, 158 others each ahead half the time
    const tight = [0.2, 0.6, 0.9].map((x) => winChance(x, [null, 400, 100, 300]));
    expect(tight[0]).toBeLessThan(tight[1]);
    expect(tight[1]).toBeLessThan(tight[2]);
    // the category no longer sinks an elective: a Year 1's first choice among GE bidders
    expect(winChance(standing(priorityScore('Elective', 1, 1)), [21, 60, 21, 39])).toBe(winChance(standing(priorityScore('Major core', 1, 1)), [21, 60, 21, 39]));
  });
  it('goes by the term\'s own report, else the same semester\'s newest, else the newest; none for TutReg', () => {
    const d: DemandData = { '2025-1': { 1: { A: {} } }, '2025-2': { 1: { B: {} } }, '2026-1': { 1: { C: {} }, 2: { D: {} } } };
    expect(reportFor(d, '2026-1', 'Round 1')).toEqual({ C: {} });
    expect(reportFor(d, '2026-2', 'Round 1')).toEqual({ B: {} });
    expect(reportFor(d, '2027-1', 'Round 2')).toEqual({ D: {} });
    expect(reportFor(d, '2026-1', 'TutReg 1')).toBeUndefined();
  });
  it('simulates the round: a module won once, later bids for it skipped; the whole list\'s chance', () => {
    const bid = (code: string, classNo: string, rank: number, day = rank): Bid => ({ ...opt(code, classNo, day, 10), rank, slot: code });
    const bids = [bid('A', '1', 1), bid('B', '1', 2), bid('A', '2', 3)];
    const r = simulate(bids, [0.5, 1, 1], { held: [], units: () => 4, maxUnits: 26, heldUnits: 0, runs: 4000 });
    expect(r.bids[0]).toBeCloseTo(0.5, 1);
    expect(r.bids[2]).toBeCloseTo(0.5, 1); // A 2 only when A 1 was lost
    expect(r.slots).toEqual({ A: 1, B: 1 });
    expect(r.all).toBe(1);
    // a bid clashing with one won is skipped; the AU limit stops the rest
    const clash = simulate([bid('A', '1', 1, 0), bid('B', '1', 2, 0)], [1, 1], { held: [], units: () => 4, maxUnits: 26, heldUnits: 0, runs: 10 });
    expect(clash.slots).toEqual({ A: 1, B: 0 });
    const full = simulate(bids, [1, 1, 1], { held: [], units: () => 4, maxUnits: 26, heldUnits: 24, runs: 10 });
    expect(full.all).toBe(0);
    // no chance known: taken as won (so A 2 never runs), but no chance shown for it, its module or the list
    const unknown = simulate(bids, [undefined, 1, 1], { held: [], units: () => 4, maxUnits: 26, heldUnits: 0, runs: 10 });
    expect(unknown.bids).toEqual([undefined, 1, 0]);
    expect(unknown.slots).toEqual({ A: 1, B: 1 }); // A 2 has a chance, so A has one
    expect(unknown.all).toBe(1);
    const none = simulate([bid('A', '1', 1), bid('B', '1', 2)], [undefined, 1], { held: [], units: () => 4, maxUnits: 26, heldUnits: 0, runs: 10 });
    expect(none.slots).toEqual({ A: undefined, B: 1 });
    expect(none.all).toBeUndefined();
  });
});

describe('rowOf', () => {
  // class names as NUS's report gives them, against NUSMods' class numbers
  const report = { MA1521: { L1: [1, 2, 3, 0] as const, L2: [4, 5, 6, 0] as const }, ACC1701A: { SA1: [7, 8, 9, 0] as const, SA3: [1, 1, 1, 0] as const }, X1000: { L1: [2, 2, 2, 0] as const } };
  const b = (code: string, classNo?: string, lessonType?: string, variant?: string) => ({ code, classNo, lessonType, variant, lessons: [], rank: 1, slot: code }) as Bid;
  it('finds a bid\'s class by its number', () => {
    expect(rowOf(report as never, b('MA1521', '2', 'Lecture'))).toEqual([4, 5, 6, 0]);
    expect(rowOf(report as never, b('ACC1701', 'A1', 'Sectional Teaching', 'ACC1701A'))).toEqual([7, 8, 9, 0]);
    expect(rowOf(report as never, b('X1000'))).toEqual([2, 2, 2, 0]);
    expect(rowOf(report as never, b('MA1521', '3', 'Lecture'))).toBeUndefined();
    expect(rowOf(report as never, b('GEA1000', 'D01', 'Tutorial'))).toBeUndefined();
  });
});

describe('live counts', () => {
  const mean = (d: number[]) => d.reduce((a, b) => a + b, 0) / d.length;
  it('expects more students by the end of the round, more for a class running ahead of last time', () => {
    const [ahead, onPace] = finalDemands([{ now: 17, last: 5 }, { now: 30, last: 100 }, { now: 150, last: 650 }]);
    expect(ahead).toHaveLength(20);
    expect(Math.min(...ahead)).toBeGreaterThanOrEqual(17);
    expect(mean(ahead)).toBeGreaterThan(25);
    expect(mean(onPace)).toBeGreaterThan(50);
  });
  it('17 students for 18 places is not certain, though last time only 5 came', () => {
    const report: Record<string, [number, number, number, number]> = { 'NSW2001E 1': [16, 5, 5, 0], 'CS2040S 1': [399, 244, 244, 0], 'CS2030S 1': [700, 650, 650, 0] };
    const live = { 'NSW2001E 1': { selected: 17, vacancy: 18 }, 'CS2040S 1': { selected: 121, vacancy: 340 }, 'CS2030S 1': { selected: 153, vacancy: 700 } };
    const o = outlooks(live, (k) => report[k]).get('NSW2001E 1')!;
    const p = chanceOver(winChance, standing({ b: 1, c: 8 }), o);
    expect(p).toBeGreaterThan(0.2);
    expect(p).toBeLessThan(0.8);
  });
  it('an empty box goes by the report; a class with neither has no outlook', () => {
    const row = (k: string) => (k === 'A 1' ? [null, 40, 10, 30] as [null, number, number, number] : undefined);
    const o = outlooks({ 'A 1': { selected: 5 }, 'B 1': { selected: 5 }, 'C 1': { vacancy: 9 }, 'D 1': { vacancy: 9, selected: 2 } }, row);
    expect([...o.keys()]).toEqual(['A 1', 'D 1']);
    expect(o.get('A 1')![0][0]).toBe(10);
    expect(outlooks({ 'A 1': { vacancy: 4 } }, row).get('A 1')).toEqual([[4, 40, 40, 0]]);
  });
  it('are kept per round, only whole numbers', () => {
    expect(liveKey({ code: 'NSW2001', variant: 'NSW2001E', classNo: '1' })).toBe('NSW2001E 1');
    expect(normalizeCourseReg({ terms: { '1-2': { live: { 'Round 1': { 'A 1': { vacancy: 3, selected: -1 }, 'B 1': { selected: 'x' }, 'C 1': null }, 'Round 9': { 'A 1': { vacancy: 1 } } } } } }).terms['1-2'].live)
      .toEqual({ 'Round 1': { 'A 1': { vacancy: 3 } } });
  });
});
