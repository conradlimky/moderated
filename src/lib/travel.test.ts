import { describe, expect, it } from 'vitest';
import type { Lesson } from './timetable';
import { tightTravel, travelMinutes } from './travel';

const lesson = (code: string, venue: string, start: number, end: number, weeks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], day = 1): Lesson =>
  ({ code, lessonType: 'Lecture', classNo: '1', day, start: start * 60, end: end * 60, weeks: { numbers: weeks }, venue });

describe('travelMinutes', () => {
  it('is a minute or two next door, longer across campus, unknown for a venue with no place', () => {
    expect(travelMinutes('LT17', 'LT16', 1, 600)).toBeLessThanOrEqual(2);
    expect(travelMinutes('COM1-0204', 'UTSRC-SR1', 1, 600)).toBeGreaterThan(10);
    expect(travelMinutes('COM1-0204', 'Zoom', 1, 600)).toBeUndefined();
  });

  it('takes longer when buses come less often', () => {
    expect(travelMinutes('COM1-0204', 'UTSRC-SR1', 6, 600)!).toBeGreaterThan(travelMinutes('COM1-0204', 'UTSRC-SR1', 1, 600)!);
  });
});

describe('tightTravel', () => {
  it('flags back-to-back lessons too far apart, with the trip in minutes', () => {
    const a = lesson('CS2040S', 'COM1-0204', 10, 12), b = lesson('UTC1102', 'UTSRC-SR1', 12, 14);
    expect(tightTravel([b, a])).toEqual([[a, b, travelMinutes('COM1-0204', 'UTSRC-SR1', 1, 720)]]);
  });

  it('leaves alone lessons next door, with time between, in other weeks, or overlapping', () => {
    expect(tightTravel([lesson('A', 'LT17', 10, 12), lesson('B', 'LT16', 12, 14)])).toEqual([]);
    expect(tightTravel([lesson('A', 'COM1-0204', 10, 12), lesson('B', 'UTSRC-SR1', 13, 14)])).toEqual([]);
    expect(tightTravel([lesson('A', 'COM1-0204', 10, 12, [1, 3, 5]), lesson('B', 'UTSRC-SR1', 12, 14, [2, 4, 6])])).toEqual([]);
    expect(tightTravel([lesson('A', 'COM1-0204', 10, 12), lesson('B', 'UTSRC-SR1', 11, 13)])).toEqual([]);
  });

  it('looks only at the next lesson that day', () => {
    const a = lesson('A', 'COM1-0204', 10, 12), b = lesson('B', 'COM1-0203', 12, 13), c = lesson('C', 'UTSRC-SR1', 13, 14);
    expect(tightTravel([a, b, c]).map(([x, y]) => [x.code, y.code])).toEqual([['B', 'C']]);
  });
});
