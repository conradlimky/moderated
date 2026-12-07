import { describe, expect, it } from 'vitest';
import { arrange, chosenLessons, clashes, lessonsOf, type RawLesson } from './timetable';

const W = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const L = (lessonType: string, classNo: string, day: string, startTime: string, endTime: string, weeks: number[] = W): RawLesson =>
  ({ lessonType, classNo, day, startTime, endTime, weeks, venue: 'LT1' });
const mod = (code: string, ls: RawLesson[]) => lessonsOf(code, { semester: 1, timetable: ls });

const A = mod('A', [L('Lecture', '1', 'Monday', '0800', '1000'), L('Tutorial', '1', 'Monday', '0800', '0900'), L('Tutorial', '2', 'Tuesday', '1000', '1100'),
  L('Tutorial', '3', 'Friday', '1400', '1500')]);
const B = mod('B', [L('Lecture', '1', 'Monday', '0900', '1100'), L('Lecture', '2', 'Wednesday', '1000', '1200'),
  L('Tutorial', '1', 'Friday', '0900', '1000'), L('Tutorial', '2', 'Wednesday', '1300', '1400'), L('Tutorial', '3', 'Wednesday', '1600', '1700')]);
const result = (r: NonNullable<ReturnType<typeof arrange>>, mods: Record<string, ReturnType<typeof mod>>) =>
  Object.entries(mods).flatMap(([c, ls]) => chosenLessons(ls, r.choice[c]));

describe('Generate Timetable', () => {
  it('finds a clash-free set, changing as little as it can', () => {
    const mods = { A, B };
    const r = arrange(mods, {}, {})!;
    expect(r.clashes).toBe(0);
    expect(clashes(result(r, mods))).toHaveLength(0);
    // A's tutorial 1 clashed with its own lecture; B's lecture 1 with A's lecture
    expect(r.moves.map((m) => `${m.code} ${m.type}`).sort()).toEqual(['A Tutorial', 'B Lecture']);
  });

  it('never moves a locked lesson type, even when that leaves a clash', () => {
    const r = arrange({ A, B }, { B: { Lecture: '1' } }, { B: ['Lecture'] })!;
    expect(r.choice.B.Lecture).toBe('1');
    expect(r.clashes).toBe(1); // A's only lecture against B's locked one
  });

  it('keeps a weekday free when asked', () => {
    const mods = { A, B };
    expect(arrange(mods, {}, {})!.freeDay).toBe(3); // Thursday is free anyway
    const r = arrange(mods, {}, {}, { freeDay: true })!;
    expect(r.freeDay).not.toBeNull();
    // with Thursday already free, nothing else needs to move for it
    expect(r.moves.length).toBe(2);
  });

  it('avoids lessons before 9am when it can, and keeps lessons together when asked', () => {
    const C = mod('C', [L('Tutorial', '1', 'Tuesday', '0800', '0900'), L('Tutorial', '2', 'Tuesday', '1100', '1200'), L('Tutorial', '3', 'Tuesday', '1600', '1700'),
      L('Lecture', '1', 'Tuesday', '1200', '1400')]);
    expect(arrange({ C }, {}, {})!.choice.C.Tutorial).toBe('1');
    expect(arrange({ C }, {}, {}, { earliest: 540 })!.choice.C.Tutorial).not.toBe('1');
    expect(arrange({ C }, {}, {}, { earliest: 540, compact: true })!.choice.C.Tutorial).toBe('2');
    // an early lesson no choice avoids is counted, not hidden
    expect(arrange({ A }, {}, {}, { earliest: 540 })!.outside).toBe(1);
  });

  it('counts a clash only in weeks both lessons run', () => {
    const odd = mod('O', [L('Tutorial', '1', 'Monday', '1000', '1100', [1, 3, 5])]);
    const even = mod('E', [L('Tutorial', '1', 'Monday', '1000', '1100', [2, 4, 6])]);
    expect(arrange({ odd, even }, {}, {})!.clashes).toBe(0);
  });

  it('still answers, with the fewest clashes, for large modules within its step budget', () => {
    const big = (code: string) => mod(code, Array.from({ length: 40 }, (_, i) => L('Tutorial', String(i + 1), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][i % 5], String(800 + 100 * Math.floor(i / 5)).padStart(4, '0'), String(900 + 100 * Math.floor(i / 5)).padStart(4, '0'))));
    const mods = Object.fromEntries(['P', 'Q', 'R', 'S', 'T', 'U'].map((c) => [c, big(c)]));
    const r = arrange(mods, {}, {}, { freeDay: true, earliest: 540, compact: true }, { budget: 20_000 })!;
    expect(r.clashes).toBe(0);
    expect(r.outside).toBe(0);
    expect(r.freeDay).not.toBeNull();
  });

  it('finds a different arrangement each time, as good as the first, until there are no more', () => {
    const C = mod('C', [L('Lecture', '1', 'Monday', '1000', '1200'), L('Tutorial', '1', 'Tuesday', '1000', '1100'), L('Tutorial', '2', 'Tuesday', '1000', '1100'),
      L('Tutorial', '3', 'Wednesday', '1000', '1100'), L('Tutorial', '4', 'Thursday', '0800', '0900')]);
    const goals = { earliest: 540 };
    const first = arrange({ C }, {}, {}, goals)!;
    const seen = new Set([first.key]);
    const keys = [first.key];
    for (let r = arrange({ C }, {}, {}, goals, { exclude: seen, maxTier: first.tier }); r; r = arrange({ C }, {}, {}, goals, { exclude: seen, maxTier: first.tier })) {
      expect(seen.has(r.key)).toBe(false);
      expect(r.outside).toBe(0);
      seen.add(r.key); keys.push(r.key);
    }
    // Tuesday (tutorials 1 and 2 are at the same time: one arrangement) and Wednesday; not 8am Thursday
    expect(keys).toHaveLength(2);
  });

  it('never lets a criterion bring in a clash', () => {
    // the only clash-free tutorial is at 8am, on the day asked to be free, in a time kept free
    const D = mod('D', [L('Lecture', '1', 'Monday', '1000', '1200'), L('Tutorial', '1', 'Monday', '1000', '1100'), L('Tutorial', '2', 'Tuesday', '0800', '0900')]);
    const r = arrange({ D }, {}, {}, { earliest: 600, daysOff: [1], keepFree: [{ day: -1, start: 420, end: 600 }], maxPerDay: 1, fewerDays: true, compact: true })!;
    expect(r.clashes).toBe(0);
    expect(r.choice.D.Tutorial).toBe('2');
  });

  it('meets each criterion when it can: latest, days off, a time kept free, hours a day, fewer days', () => {
    const E = mod('E', [L('Lecture', '1', 'Monday', '1000', '1200'),
      L('Tutorial', '1', 'Monday', '1800', '1900'), L('Tutorial', '2', 'Tuesday', '1200', '1300'), L('Tutorial', '3', 'Monday', '1300', '1400'), L('Tutorial', '4', 'Wednesday', '0900', '1000')]);
    const pick = (g: Parameters<typeof arrange>[3]) => arrange({ E }, {}, {}, g)!.choice.E.Tutorial;
    expect(pick({ latest: 17 * 60, daysOff: [0, 2] })).toBe('2');
    expect(pick({ keepFree: [{ day: 0, start: 12 * 60, end: 20 * 60 }], daysOff: [1] })).toBe('4');
    expect(pick({ maxPerDay: 2, daysOff: [2] })).toBe('2');
    expect(pick({ fewerDays: true, latest: 17 * 60 })).toBe('3');
  });

  it('tries every section of a mod taught in sections, keeping the section of a locked one', () => {
    // section A's only lecture clashes with F; section B's doesn't
    const F = mod('F', [L('Lecture', '1', 'Monday', '0900', '1100')]);
    const secA = mod('G', [L('Lecture', '1', 'Monday', '1000', '1200'), L('Tutorial', '1', 'Tuesday', '1000', '1100')]);
    const secB = mod('G', [L('Lecture', '1', 'Thursday', '1000', '1200'), L('Tutorial', '1', 'Friday', '1000', '1100')]);
    const sections = { G: { G_A: secA, G_B: secB } };
    const r = arrange({ F, G: secA }, {}, {}, {}, { sections })!;
    expect(r.section.G).toBe('G_B');
    expect(r.clashes).toBe(0);
    const kept = arrange({ F, G: secA }, {}, { G: ['Lecture'] }, {}, { sections })!;
    expect(kept.section.G).toBeUndefined();
    expect(kept.clashes).toBe(1);
  });

  it('finds the one clash-free timetable among many classes, whatever the criteria', () => {
    // six mods of 30 tutorials each, all at 8am but one per mod: only one clash-free choice each
    const many = (code: string, k: number) => mod(code, [L('Lecture', '1', 'Saturday', `${10 + k}00`, `${10 + k}30`),
      ...Array.from({ length: 30 }, (_, i) => (i === k ? L('Tutorial', String(i + 1), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Monday'][k], k === 5 ? '1500' : '1000', k === 5 ? '1600' : '1100')
        : L('Tutorial', String(i + 1), 'Monday', '0800', '0900')))]);
    const mods = Object.fromEntries([0, 1, 2, 3, 4, 5].map((k) => [`M${k}`, many(`M${k}`, k)]));
    const r = arrange(mods, {}, {}, { earliest: 600, daysOff: [0], freeDay: true, compact: true, fewerDays: true })!;
    expect(r.clashes).toBe(0);
  });

  it('leaves free time, keeps to the hours in a row, and lets gaps up to two hours be', () => {
    const lec = (c: string, d: string, a: string, b: string) => L('Lecture', c, d, a, b);
    const X = mod('X', [L('Lecture', '1', 'Monday', '1000', '1200')]);
    const Y = mod('Y', [lec('1', 'Monday', '1200', '1400'), lec('2', 'Monday', '1300', '1500')]);
    // back to back 10–2 takes all of 12–2; the free hour asks for the later class
    expect(arrange({ X, Y }, {}, {})!.choice.Y.Lecture).toBe('1');
    expect(arrange({ X, Y }, {}, {}, { freeTime: { start: 720, end: 840, minutes: 60 } })!.choice.Y.Lecture).toBe('2');
    // four hours in a row is over three
    expect(arrange({ X, Y }, {}, {}, { maxRun: 3 })!.choice.Y.Lecture).toBe('2');
    // a gap of an hour is fine with lessons kept close together: no change for it
    expect(arrange({ X, Y }, { Y: { Lecture: '2' } }, {}, { compact: true })!.choice.Y.Lecture).toBe('2');
    const Z = mod('Z', [lec('1', 'Monday', '1200', '1400'), lec('2', 'Monday', '1700', '1900')]);
    expect(arrange({ X, Z }, { Z: { Lecture: '2' } }, {}, { compact: true })!.choice.Z.Lecture).toBe('1'); // three hours apart
  });

  it('holds an online or recorded lesson to no day or time, but never lets it clash', () => {
    const on = mod('O', [{ ...L('Lecture', '1', 'Friday', '0800', '1000'), venue: 'E-Learn_A' }, L('Tutorial', '1', 'Monday', '1000', '1100'), L('Tutorial', '2', 'Friday', '1000', '1100')]);
    const r = arrange({ O: on }, { O: { Tutorial: '2' } }, {}, { daysOff: [4], earliest: 9 * 60 })!;
    expect(r.outside).toBe(0); // the 8am lecture is online
    expect(r.choice.O.Tutorial).toBe('1'); // off Friday, which keeps only its online lecture
    expect(r.tier).toBe(0);
    const rec = mod('R', [L('Lecture', '1', 'Monday', '0800', '1000'), L('Tutorial', '1', 'Monday', '0900', '1000'), L('Tutorial', '2', 'Tuesday', '0900', '1000')]);
    const g = { daysOff: [0], recorded: ['R|Lecture'] };
    const x = arrange({ R: rec }, {}, {}, g)!;
    expect(x.choice.R.Tutorial).toBe('2'); // the recorded lecture still can't clash with a tutorial
    expect(x.outside).toBe(0);
  });
});
