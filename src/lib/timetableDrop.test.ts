// Dragging a lesson: it lands on the nearest class of its own type, from any section.
import { describe, expect, it } from 'vitest';
import { dropClass, type Lesson } from './timetable';

const L = (lessonType: string, classNo: string, day: number, h: number, code = 'ACC1701'): Lesson =>
  ({ code, lessonType, classNo, day, start: h * 60, end: h * 60 + 120, weeks: { numbers: [1, 2, 3] }, venue: '' });

describe('dropClass', () => {
  const A = [L('Lecture', '1', 0, 10), L('Lecture', '2', 2, 10), L('Tutorial', 'T1', 0, 14), L('Tutorial', 'T2', 3, 9)];
  const B = [L('Lecture', '1', 1, 14), L('Tutorial', 'T1', 4, 16), L('Tutorial', 'T2', 3, 10)];
  const now = { section: 'A', classes: { Lecture: '1', Tutorial: 'T2' }, lessons: [A[0], A[3]] };

  it('keeps the lesson type and picks the class nearest the drop', () => {
    expect(dropClass({ A }, now, 'Lecture', 2, 9 * 60)).toEqual({ section: 'A', classes: { Lecture: '2', Tutorial: 'T2' } });
  });
  it('dropped where it is, nothing changes', () => {
    expect(dropClass({ A, B }, now, 'Lecture', 0, 10 * 60)).toEqual({ section: 'A', classes: { Lecture: '1', Tutorial: 'T2' } });
  });
  it('may go to another section; its other lessons take the classes nearest what they had', () => {
    // Tuesday 2pm: section B's lecture; the Thursday 9am tutorial becomes B's Thursday 10am one
    expect(dropClass({ A, B }, now, 'Lecture', 1, 14 * 60)).toEqual({ section: 'B', classes: { Lecture: '1', Tutorial: 'T2' } });
  });
  it('a type the module does not have goes nowhere', () => {
    expect(dropClass({ A }, now, 'Lab', 0, 600)).toBeNull();
  });
});
