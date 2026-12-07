import { describe, expect, it } from 'vitest';
import { weeksFor } from './calendar';
import { datedLesson } from './commitments';
import { DEFAULT_HOURS_PER_AU, deadlinesOf, dueSoon, readStudyHours, semesterLoad, setStudyHours, weekLoad } from './load';
import { lessonsOf } from './timetable';

const S1 = weeksFor('2026-2027', 1);
const mod = (code: string, assess: { name: string; w: number; due?: string }[]) => ({ code, title: code, ay: '2026-2027', sem: 1,
  assess: assess.map((a, i) => ({ id: String(i), s: '', max: 100, mean: '', sd: '', ...a })) });

describe('load', () => {
  it('uses NUS\'s 2.5 hours per AU by default; commitments add their hours, not AU', () => {
    expect(DEFAULT_HOURS_PER_AU).toBe(2.5);
    const band = { id: 'b', name: 'Band', type: 'cca' as const, terms: ['2026-2027:1'], hoursPerWeek: 4, entries: [] };
    expect(semesterLoad([{ id: '2026-2027:1', au: 20 }, { id: '2026-2027:2', au: 22 }], [band], 2.5))
      .toEqual([{ id: '2026-2027:1', au: 20, modules: 50, commitments: 4 }, { id: '2026-2027:2', au: 22, modules: 55, commitments: 0 }]);
  });
  it('uses the study hours the student set for a term over the AU estimate, saved until cleared', () => {
    setStudyHours('2026-2027:2', 30);
    expect(readStudyHours()).toEqual({ '2026-2027:2': 30 });
    expect(semesterLoad([{ id: '2026-2027:1', au: 20 }, { id: '2026-2027:2', au: 22 }], [], 2.5, readStudyHours()).map((t) => t.modules)).toEqual([50, 30]);
    setStudyHours('2026-2027:2', null);
    expect(readStudyHours()).toEqual({});
  });

  it('lists deadlines in date order and finds those due soon', () => {
    const d = deadlinesOf({ mods: [mod('CS2030S', [{ name: 'Lab 3', w: 5, due: '2026-09-02' }, { name: 'Exam', w: 50 }]), mod('MA1521', [{ name: 'Quiz', w: 10, due: '2026-08-28' }])] } as never);
    expect(d.map((x) => `${x.code} ${x.name}`)).toEqual(['MA1521 Quiz', 'CS2030S Lab 3']);
    expect(dueSoon(d, '2026-08-30').map((x) => x.name)).toEqual(['Lab 3']);
  });

  it('adds up each week: lesson hours, commitment hours and deadlines; recess has no lessons', () => {
    const lec = lessonsOf('CS2030S', { semester: 1, timetable: [{ lessonType: 'Lecture', classNo: '1', day: 'Monday', startTime: '1000', endTime: '1200', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], venue: '' }] })
      .map((l) => datedLesson(l, S1));
    const fair = { ...lec[0], code: '@f', weeks: { dates: ['2026-09-23'] }, start: 600, end: 840 };
    const deadlines = deadlinesOf({ mods: [mod('CS2030S', [{ name: 'Lab', w: 5, due: '2026-08-12' }])] } as never);
    const w = weekLoad(S1, lec, [fair], deadlines);
    expect(w.find((x) => x.label === 'W1')).toMatchObject({ lessons: 2, commitments: 0, deadlines: [{ name: 'Lab' }] });
    expect(w.find((x) => x.label === 'Recess')).toMatchObject({ lessons: 0, commitments: 4 });
    expect(w.find((x) => x.label === 'W0')!.lessons).toBe(0);
  });
});
