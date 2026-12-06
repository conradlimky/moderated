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

describe('Auto-arrange', () => {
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
    expect(arrange({ C }, {}, {}, { noEarly: true })!.choice.C.Tutorial).not.toBe('1');
    expect(arrange({ C }, {}, {}, { noEarly: true, compact: true })!.choice.C.Tutorial).toBe('2');
    // an early lesson no choice avoids is counted, not hidden
    expect(arrange({ A }, {}, {}, { noEarly: true })!.early).toBe(1);
  });

  it('counts a clash only in weeks both lessons run', () => {
    const odd = mod('O', [L('Tutorial', '1', 'Monday', '1000', '1100', [1, 3, 5])]);
    const even = mod('E', [L('Tutorial', '1', 'Monday', '1000', '1100', [2, 4, 6])]);
    expect(arrange({ odd, even }, {}, {})!.clashes).toBe(0);
  });

  it('still answers, with the fewest clashes, for large modules within its step budget', () => {
    const big = (code: string) => mod(code, Array.from({ length: 40 }, (_, i) => L('Tutorial', String(i + 1), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][i % 5], String(800 + 100 * Math.floor(i / 5)).padStart(4, '0'), String(900 + 100 * Math.floor(i / 5)).padStart(4, '0'))));
    const mods = Object.fromEntries(['P', 'Q', 'R', 'S', 'T', 'U'].map((c) => [c, big(c)]));
    const r = arrange(mods, {}, {}, { freeDay: true, noEarly: true, compact: true }, { budget: 20_000 })!;
    expect(r.clashes).toBe(0);
    expect(r.early).toBe(0);
    expect(r.freeDay).not.toBeNull();
  });

  it('finds a different arrangement each time, as good as the first, until there are no more', () => {
    const C = mod('C', [L('Lecture', '1', 'Monday', '1000', '1200'), L('Tutorial', '1', 'Tuesday', '1000', '1100'), L('Tutorial', '2', 'Tuesday', '1000', '1100'),
      L('Tutorial', '3', 'Wednesday', '1000', '1100'), L('Tutorial', '4', 'Thursday', '0800', '0900')]);
    const goals = { noEarly: true };
    const first = arrange({ C }, {}, {}, goals)!;
    const seen = new Set([first.key]);
    const keys = [first.key];
    for (let r = arrange({ C }, {}, {}, goals, { exclude: seen, maxTier: first.tier }); r; r = arrange({ C }, {}, {}, goals, { exclude: seen, maxTier: first.tier })) {
      expect(seen.has(r.key)).toBe(false);
      expect(r.early).toBe(0);
      seen.add(r.key); keys.push(r.key);
    }
    // Tuesday (tutorials 1 and 2 are at the same time: one arrangement) and Wednesday; not 8am Thursday
    expect(keys).toHaveLength(2);
  });
});
