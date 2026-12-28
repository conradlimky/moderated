import { describe, expect, it } from 'vitest';
import { examSchedule, lessonDate, lessonDates, lessonsOf, termStart, toIcs } from './timetable';

const W = [1, 2, 6, 7, 13];
const CS = lessonsOf('CS2030S', { semester: 1, timetable: [
  { lessonType: 'Lecture', classNo: '1', day: 'Monday', startTime: '1000', endTime: '1200', weeks: W, venue: 'LT19, COM' },
  { lessonType: 'Tutorial', classNo: '2', day: 'Thursday', startTime: '0900', endTime: '1000', venue: 'COM1-0210',
    weeks: { start: '2025-08-21', end: '2025-09-04' } },
] });

describe('term dates', () => {
  it('uses NUS calendar dates it knows, and a rule (marked as an estimate) for the rest', () => {
    expect(termStart('2026-2027', 1)).toEqual({ date: '2026-08-10', estimate: false });
    expect(termStart('2026-2027', 2)).toEqual({ date: '2027-01-11', estimate: false });
    expect(termStart('2026-2027', 3)).toEqual({ date: '2027-05-10', estimate: false });
    expect(termStart('2027-2028', 4)).toEqual({ date: '2028-06-19', estimate: false });
    // the rule matches the years it knows where it applies…
    expect(termStart('2028-2029', 1)).toEqual({ date: '2028-08-14', estimate: true });
    expect(termStart('2025-2026', 1)).toEqual({ date: '2025-08-11', estimate: true });
    // …and gives Mondays for later years
    for (const s of [1, 2, 3, 4]) expect(new Date(termStart('2030-2031', s).date).getUTCDay()).toBe(1);
    expect(termStart('2030-2031', 1)).toMatchObject({ estimate: true });
  });

  it('skips the recess week after week 6 in semesters, not in special terms', () => {
    expect(lessonDate('2025-08-11', 1, 1, 0)).toBe('2025-08-11');
    expect(lessonDate('2025-08-11', 1, 6, 3)).toBe('2025-09-18');
    expect(lessonDate('2025-08-11', 1, 7, 0)).toBe('2025-09-29');
    expect(lessonDate('2026-05-11', 3, 7, 0)).toBe('2026-06-22');
    expect(lessonDates(CS[0], '2025-08-11', 1)).toEqual(['2025-08-11', '2025-08-18', '2025-09-15', '2025-09-29', '2025-11-10']);
    // date ranges are already dates
    expect(lessonDates(CS[1], '2025-08-11', 1)).toEqual(['2025-08-21', '2025-08-28', '2025-09-04']);
  });
});

describe('calendar export', () => {
  const ics = toIcs([{ code: 'CS2030S', title: 'Programming Methodology II; with a very long title that goes on and on past the line limit', lessons: CS,
    exam: { date: '2025-11-26T05:00:00.000Z', duration: 120 } }], '2025-08-11', 1, Date.UTC(2025, 7, 1));
  const events = ics.split('BEGIN:VEVENT').slice(1);

  it('has an event for every meeting and the exam, in Singapore time', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(events).toHaveLength(5 + 3 + 1);
    expect(events[0]).toContain('DTSTART:20250811T020000Z'); // 10am in Singapore
    expect(events[0]).toContain('DTEND:20250811T040000Z');
    expect(events[0]).toContain('SUMMARY:CS2030S Lecture 1');
    expect(events[8]).toContain('SUMMARY:CS2030S Exam');
    expect(events[8]).toContain('DTSTART:20251126T050000Z');
    expect(events[8]).toContain('DTEND:20251126T070000Z');
    expect(new Set(ics.match(/UID:.*/g)).size).toBe(9);
  });

  it('names the section the lessons come from, keeping the module\'s ID', () => {
    const one = toIcs([{ code: 'NGN2001', section: 'NGN2001F', title: 'Global Narratives', lessons: [CS[0]] }], '2025-08-11', 1, 0);
    expect(one).toContain('SUMMARY:NGN2001F Lecture 1');
    expect(one).toContain('X-MODERATED-ID:NGN2001 Lecture');
  });
  it('gives every time an ID that stays when its class or date changes, and the term when it is all there', () => {
    const run = { uid: 'c-e-2026-08-12', id: 'c-e', date: '2026-08-12', start: 600, end: 660, summary: 'Run' };
    const ids = (text: string) => [...new Set(text.match(/X-MODERATED-ID:.*/g))];
    expect(ids(ics)).toEqual(['X-MODERATED-ID:CS2030S Lecture', 'X-MODERATED-ID:CS2030S Tutorial', 'X-MODERATED-ID:CS2030S exam']);
    expect(ics).not.toContain('X-MODERATED-TERM');
    const term = toIcs([], '2026-08-10', 1, 0, [run], '2026-2027:3');
    expect(term).toContain('X-WR-CALNAME:Moderated 2026-2027 ST1\r\nX-WR-TIMEZONE:Asia/Singapore\r\nX-MODERATED-TERM:2026-2027:3\r\nLAST-MODIFIED:19700101T000000Z\r\nBEGIN:VEVENT');
    expect(ids(term)).toEqual(['X-MODERATED-ID:c-e']);
  });

  it('escapes text and folds long lines', () => {
    expect(events[0]).toContain('LOCATION:LT19\\, COM');
    expect(ics.replace(/\r\n /g, '')).toContain('Programming Methodology II\\; with');
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
    expect(ics.split('\r\n').some((l) => l.startsWith(' '))).toBe(true);
  });
});

it('never splits an emoji between two lines', () => {
  for (let n = 60; n < 75; n++) {
    const text = toIcs([], '2026-08-10', 1, 0, [{ uid: 'a', date: '2026-08-10', start: 600, end: 660, summary: 'x'.repeat(n) + '🏀' }]);
    expect(new TextDecoder().decode(new TextEncoder().encode(text)).replace(/\r\n /g, '')).toContain('x🏀');
  }
});

describe('exam schedule', () => {
  it('puts exams in date order and names each clash on both exams', () => {
    const s = examSchedule([
      { code: 'MA1521', date: '2025-11-28T01:00:00.000Z', duration: 120 },
      { code: 'GEA1000', date: '2025-11-26T06:00:00.000Z', duration: 120 },
      { code: 'CS2030S', date: '2025-11-26T05:00:00.000Z', duration: 120 },
    ]);
    expect(s.map((e) => e.code)).toEqual(['CS2030S', 'GEA1000', 'MA1521']);
    expect(s.map((e) => e.clashesWith)).toEqual([['GEA1000'], ['CS2030S'], []]);
  });
});
