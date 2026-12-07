import { describe, expect, it } from 'vitest';
import {
  assignColours, chosenLessons, classesOf, clashes, clock, contactHours, examClashes, examLabel, gridShape, lanes,
  lessonsOf, overlaps, resolveChoice, shareWeek, termName, typeShort, weeksLabel, weeksOf, acadYearOf,
  type Lesson, type RawLesson,
} from './timetable';

const W = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const raw = (o: Partial<RawLesson>): RawLesson => ({ classNo: '1', lessonType: 'Lecture', day: 'Monday', startTime: '1000', endTime: '1200', weeks: W, venue: 'LT19', ...o });
const lesson = (o: Partial<Lesson> = {}): Lesson => ({ code: 'X', lessonType: 'Lecture', classNo: '1', day: 0, start: 600, end: 720, weeks: { numbers: W }, venue: '', ...o });

const CS2030S = lessonsOf('CS2030S', { semester: 1, timetable: [
  raw({ lessonType: 'Lecture', classNo: '1', day: 'Monday', startTime: '1000', endTime: '1200' }),
  raw({ lessonType: 'Lecture', classNo: '1', day: 'Thursday', startTime: '1000', endTime: '1100' }),
  raw({ lessonType: 'Recitation', classNo: '10', day: 'Wednesday', startTime: '1400', endTime: '1500', weeks: [3, 4, 5] }),
  raw({ lessonType: 'Recitation', classNo: '2', day: 'Wednesday', startTime: '0900', endTime: '1000', weeks: [3, 4, 5] }),
  raw({ lessonType: 'Laboratory', classNo: '12D', day: 'Thursday', startTime: '1200', endTime: '1400' }),
  raw({ lessonType: 'Laboratory', classNo: '10K', day: 'Sunday', startTime: '1200', endTime: '1400' }),
  raw({ lessonType: 'Laboratory', classNo: '9X', day: 'Someday', startTime: '1200', endTime: '1400' }),
] });

describe('lessons and classes', () => {
  it('reads times, days and weeks; drops days NUSMods does not name', () => {
    expect(CS2030S).toHaveLength(6);
    expect(CS2030S[0]).toMatchObject({ code: 'CS2030S', day: 0, start: 600, end: 720, venue: 'LT19' });
    expect(CS2030S.find((l) => l.classNo === '10K')!.day).toBe(6);
  });

  it('groups every session of a class number together, big lesson types first, class numbers in natural order', () => {
    const c = classesOf(CS2030S);
    expect([...c.keys()]).toEqual(['Lecture', 'Recitation', 'Laboratory']);
    expect(c.get('Lecture')!.get('1')).toHaveLength(2);
    expect([...c.get('Recitation')!.keys()]).toEqual(['2', '10']);
    expect([...c.get('Laboratory')!.keys()]).toEqual(['10K', '12D']);
  });

  it('takes one class per lesson type: the saved one while it exists, else the first', () => {
    expect(resolveChoice(CS2030S)).toEqual({ Lecture: '1', Recitation: '2', Laboratory: '10K' });
    expect(resolveChoice(CS2030S, { Recitation: '10', Laboratory: 'gone' })).toEqual({ Lecture: '1', Recitation: '10', Laboratory: '10K' });
    expect(chosenLessons(CS2030S, { Lecture: '1', Recitation: '10', Laboratory: '12D' }).map((l) => `${l.lessonType} ${l.classNo}`))
      .toEqual(['Lecture 1', 'Lecture 1', 'Recitation 10', 'Laboratory 12D']);
  });

  it('names lesson types the way NUSMods shortens them', () => {
    expect(typeShort('Tutorial')).toBe('TUT');
    expect(typeShort('Some New Kind')).toBe('SNK');
  });
});

describe('weeks', () => {
  it('reads a date range, every n weeks or on listed weeks', () => {
    expect(weeksOf({ start: '2025-08-11', end: '2025-09-01' })).toEqual({ dates: ['2025-08-11', '2025-08-18', '2025-08-25', '2025-09-01'] });
    expect(weeksOf({ start: '2025-08-11', end: '2025-09-01', weekInterval: 2 })).toEqual({ dates: ['2025-08-11', '2025-08-25'] });
    expect(weeksOf({ start: '2025-08-11', end: '2025-09-01', weeks: [1, 3, 9] })).toEqual({ dates: ['2025-08-11', '2025-08-25'] });
  });

  it('shares a week only when one is common; a week number and a date are taken to share one', () => {
    expect(shareWeek({ numbers: [1, 3, 5] }, { numbers: [2, 4] })).toBe(false);
    expect(shareWeek({ numbers: [1, 3, 5] }, { numbers: [5, 6] })).toBe(true);
    expect(shareWeek({ dates: ['2025-08-11'] }, { dates: ['2025-08-18'] })).toBe(false);
    expect(shareWeek({ numbers: [1] }, { dates: ['2025-08-18'] })).toBe(true);
  });

  it('labels weeks as runs, and ranges by their first and last dates', () => {
    expect(weeksLabel({ numbers: [1, 2, 3, 4, 5, 6, 8, 9, 10, 13] })).toBe('Weeks 1–6, 8–10, 13');
    expect(weeksLabel({ numbers: [7] })).toBe('Week 7');
    expect(weeksLabel({ dates: ['2025-08-11', '2025-08-18'] })).toBe('11 Aug – 18 Aug');
  });
});

describe('clashes', () => {
  it('flags two sessions only when their times overlap in a shared week', () => {
    expect(overlaps(lesson(), lesson({ start: 660, end: 780 }))).toBe(true);
    expect(overlaps(lesson(), lesson({ start: 720, end: 780 }))).toBe(false); // back to back
    expect(overlaps(lesson(), lesson({ day: 1 }))).toBe(false);
    expect(overlaps(lesson({ weeks: { numbers: [1, 3, 5] } }), lesson({ weeks: { numbers: [2, 4, 6] } }))).toBe(false); // odd and even weeks
    expect(clashes([lesson({ code: 'A' }), lesson({ code: 'B', start: 700, end: 800 }), lesson({ code: 'C', day: 2 })]).map(([a, b]) => a.code + b.code)).toEqual(['AB']);
  });

  it('flags exams that overlap in time', () => {
    const e = (code: string, date: string, duration = 120) => ({ code, date, duration });
    expect(examClashes([e('A', '2025-11-26T01:00:00.000Z'), e('B', '2025-11-26T02:30:00.000Z'), e('C', '2025-11-26T05:00:00.000Z')])
      .map(([a, b]) => a.code + b.code)).toEqual(['AB']);
    expect(examLabel(e('A', '2025-11-26T05:00:00.000Z'))).toMatch(/Wed.*26 Nov.*1:00\s?pm · 2 h/i);
  });

  it('adds up weekly contact hours', () => {
    expect(contactHours(chosenLessons(CS2030S, resolveChoice(CS2030S)))).toBe(2 + 1 + 1 + 2);
  });
});

describe('the grid', () => {
  it('is Monday to Friday, 8am to 10pm, wider only when a lesson needs it', () => {
    expect(gridShape([])).toEqual({ days: [0, 1, 2, 3, 4], from: 8, to: 22 });
    expect(gridShape([lesson({ day: 5, start: 7 * 60 + 30, end: 9 * 60 })])).toEqual({ days: [0, 1, 2, 3, 4, 5], from: 7, to: 22 });
    expect(gridShape([lesson({ start: 21 * 60, end: 22 * 60 + 30 })]).to).toBe(23);
  });

  it('puts overlapping lessons side by side, each in its own lane', () => {
    const items = [{ start: 600, end: 720 }, { start: 660, end: 780 }, { start: 720, end: 840 }, { start: 900, end: 960 }];
    expect(lanes(items).map((x) => [x.item.start, x.lane, x.of])).toEqual([[600, 0, 2], [660, 1, 2], [720, 0, 2], [900, 0, 1]]);
  });

  it('keeps each module its colour, and gives a new module the first free one', () => {
    expect(assignColours(['A', 'B', 'C'], { B: 0 })).toEqual({ B: 0, A: 1, C: 2 });
    expect(assignColours(Array.from({ length: 10 }, (_, i) => `M${i}`), {})).toMatchObject({ M7: 7, M8: 0, M9: 1 });
  });

  it('names terms and their academic years', () => {
    expect([termName(1, 1), termName(2, 2), termName(3, 3), termName(3, 4)]).toEqual(['Y1S1', 'Y2S2', 'Y3ST1', 'Y3ST2']);
    expect(acadYearOf(2, '2025-2026')).toBe('2026-2027');
    expect(clock(570)).toBe('09:30');
  });
});

describe('own lesson times', () => {
  it('meet every teaching week, one class per kind, and drop a time that ends before it starts', async () => {
    const { ownLessons } = await import('./timetable');
    const ls = ownLessons('CFG1002', [
      { type: 'Seminar', day: 0, start: 600, end: 720 }, { type: '', day: 2, start: 840, end: 900 }, { type: 'Lab', day: 3, start: 900, end: 840 },
    ]);
    expect(ls.map((l) => `${l.lessonType} ${l.classNo} ${l.day} ${l.start}-${l.end}`)).toEqual(['Seminar 1 0 600-720', 'Lesson 1 2 840-900']);
    expect(ls[0].weeks).toEqual({ numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] });
    expect(ownLessons('X', [{ type: 'Lab', day: 7, start: 540, end: 600 }]).map((l) => l.day)).toEqual([0, 1, 2, 3, 4]); // every day: Mon to Fri
    expect(ownLessons('X', [{ type: '', day: 0, start: 600, end: 720 }, { type: 'Lesson', day: 0, start: 600, end: 720 }])).toHaveLength(1); // the same time once
    expect(ownLessons('X', [{ type: 'Tutorial', day: 1, start: 600, end: 660, venue: 'COM1-0204', weeks: [3, 5] }])[0]).toMatchObject({ venue: 'COM1-0204', weeks: { numbers: [3, 5] } });
    expect(ownLessons('X', [{ type: 'Lab', day: 1, start: 600, end: 660, weeks: [] }])).toEqual([]); // no weeks picked: never meets
  });
});

describe('saved own lesson times', () => {
  it('load as saved, with malformed ones left out', async () => {
    const { normalizeTimetable } = await import('../timetable/state');
    const s = normalizeTimetable({ terms: { '1-1': { CFG1002: { own: [{ id: 'a', type: 'Seminar', day: 0, start: 600, end: 720, venue: 'LT19', weeks: [2, 1, 99, 2] }, { id: 'b', day: 9, start: 1, end: 2 }, 'x', { id: 'c', day: 1, start: 600, end: 660, weeks: [] }] } } } });
    expect(s.terms['1-1'].CFG1002.own).toEqual([{ id: 'a', type: 'Seminar', day: 0, start: 600, end: 720, venue: 'LT19', weeks: [1, 2] }, { id: 'c', type: '', day: 1, start: 600, end: 660, weeks: [] }]);
  });
});
