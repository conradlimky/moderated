import { describe, expect, it } from 'vitest';
import { CALENDARS, termWeeks, weeksFor } from './calendar';
import { clashes, lessonsOf } from './timetable';
import { datedLesson, entryDates, isPast, meetsInWeek, normalizeCommitments, sessionsIn, termId, type Commitment } from './commitments';

const AY = '2026-2027';
const weeksOf = (t: string) => { const [ay, s] = t.split(':'); return weeksFor(ay, +s); };
const S1 = weeksOf(termId(AY, 1));
const cca = (entries: Commitment['entries'], terms = [termId(AY, 1)]): Commitment => ({ id: 'c1', name: 'Hall band', type: 'cca', terms, entries });
const weekly = (repeat: Extract<Commitment['entries'][number], { kind: 'weekly' }>['repeat'], day = 1) => ({ id: 'e1', kind: 'weekly' as const, day, start: 19 * 60, end: 21 * 60, repeat });

describe('when entries happen', () => {
  it('runs in teaching weeks W1–W13 by default, skipping W0, recess, reading and exams', () => {
    const c = cca([weekly({ mode: 'teaching' })]);
    const d = entryDates(c.entries[0], c, weeksOf);
    expect(d).toHaveLength(13);
    expect(d[0]).toBe('2026-08-11'); // W1 Tue
    expect(d).not.toContain('2026-09-22'); // recess Tue
    expect(d[12]).toBe('2026-11-10'); // W13 Tue
  });

  it('runs in odd, even or chosen weeks, or between two dates', () => {
    const odd = cca([weekly({ mode: 'odd' })]), even = cca([weekly({ mode: 'even' })]);
    expect(entryDates(odd.entries[0], odd, weeksOf)).toHaveLength(7);
    expect(entryDates(even.entries[0], even, weeksOf)).toHaveLength(6);
    const chosen = cca([weekly({ mode: 'chosen', weeks: ['Recess', 'W0', 'Exam2'] }, 0)]);
    expect(entryDates(chosen.entries[0], chosen, weeksOf)).toEqual(['2026-08-03', '2026-09-21', '2026-11-30']);
    const range = cca([weekly({ mode: 'range', from: '2026-12-07', to: '2026-12-31' }, 4)], []);
    expect(entryDates(range.entries[0], range, weeksOf)).toEqual(['2026-12-11', '2026-12-18', '2026-12-25']);
  });

  it('runs in each of the commitment\'s terms', () => {
    const c = cca([weekly({ mode: 'teaching' })], [termId(AY, 1), termId(AY, 2)]);
    expect(entryDates(c.entries[0], c, weeksOf)).toHaveLength(26);
  });

  it('hides a one-time event once its week has ended, never deletes it', () => {
    const e = { id: 'x', kind: 'once' as const, date: '2026-12-02', start: 600, end: 660 };
    expect(isPast(e, '2026-12-06')).toBe(false); // Sunday of its week
    expect(isPast(e, '2026-12-07')).toBe(true);
    const c = cca([e]);
    const exam2 = S1.find((w) => w.label === 'Exam2')!;
    expect(sessionsIn([c], S1, weeksOf, { week: exam2, today: '2026-12-07' })).toHaveLength(0);
    expect(sessionsIn([c], S1, weeksOf, { week: exam2, today: '2026-12-07', showPast: true })).toHaveLength(1);
    expect(sessionsIn([c], S1, weeksOf, { today: '2026-11-01' })).toHaveLength(0); // the typical week has no one-time events
  });
});

describe('commitments on the timetable', () => {
  const lec = lessonsOf('CS2030S', { semester: 1, timetable: [
    { lessonType: 'Lecture', classNo: '1', day: 'Tuesday', startTime: '1800', endTime: '2000', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], venue: 'LT19' },
    { lessonType: 'Tutorial', classNo: '1', day: 'Tuesday', startTime: '1800', endTime: '1900', weeks: [3], venue: 'COM1' },
  ] }).map((l) => datedLesson(l, S1));

  it('turns week numbers into dates with the term\'s calendar', () => {
    expect(lec[1].weeks).toEqual({ dates: ['2026-08-25'] });
    expect(meetsInWeek(lec[1], S1.find((w) => w.label === 'W3')!)).toBe(true);
    expect(meetsInWeek(lec[1], S1.find((w) => w.label === 'W4')!)).toBe(false);
  });

  it('clashes lessons with commitments and commitments with each other, by shared dates', () => {
    const band = cca([weekly({ mode: 'teaching' })]);
    const recessOnly = { ...cca([weekly({ mode: 'chosen', weeks: ['Recess'] })]), id: 'c2' };
    const once = { ...cca([{ id: 'o', kind: 'once', date: '2026-08-25', start: 20 * 60, end: 22 * 60 }]), id: 'c3' };
    const s = sessionsIn([band, recessOnly], S1, weeksOf, { today: '2026-08-01' });
    const pairs = clashes([...lec, ...s]);
    expect(pairs.map(([a, b]) => `${a.code}/${b.code}`).sort()).toEqual(['CS2030S/@c1', 'CS2030S/CS2030S']) // the 18:00 tutorial ends as the band starts;
    const w3 = sessionsIn([band, once], S1, weeksOf, { week: S1.find((w) => w.label === 'W3')!, today: '2026-08-01' });
    expect(clashes(w3)).toHaveLength(1);
  });
});

describe('saved data', () => {
  it('keeps what is well formed and drops the rest', () => {
    const v = normalizeCommitments({ v: 1, items: [
      { id: 'a', name: 'Band', type: 'cca', terms: ['2026-2027:1', 'junk'], entries: [{ id: 'e', kind: 'weekly', day: 1, start: 600, end: 660 }, { kind: 'once', date: 'x', start: 1, end: 2 }] },
      { name: 3 }, null,
    ] });
    expect(v).toEqual([{ id: 'a', name: 'Band', type: 'cca', terms: ['2026-2027:1'], entries: [{ id: 'e', kind: 'weekly', day: 1, start: 600, end: 660, repeat: { mode: 'teaching' } }] }]);
    expect(normalizeCommitments(null)).toEqual([]);
  });

  it('falls back to the pattern from week 1\'s Monday when the student moved it', () => {
    expect(weeksFor(AY, 1)).toEqual(termWeeks(CALENDARS[AY], 1));
    const moved = weeksFor(AY, 1, '2026-08-17');
    expect(moved.find((w) => w.label === 'Recess')!.monday).toBe('2026-09-28');
    expect(weeksFor('2040-2041', 3, '2041-05-13').map((w) => w.label)).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6']);
    expect(weeksFor('2040-2041', 1)).toEqual([]);
  });
});

describe('save links and files', () => {
  it('carry commitments, like every other saved key', async () => {
    const { isSavedKey } = await import('./saveLink');
    const { COMMITMENTS_KEY } = await import('./commitments');
    expect(isSavedKey(COMMITMENTS_KEY)).toBe(true);
  });
});

describe('terms and breaks', () => {
  it('names terms and breaks, and finds the next of each kind', async () => {
    const { nextTermId, termIdLabel, continueNext } = await import('./commitments');
    expect(termIdLabel('2027-2028:1', '2026-2027')).toBe('Y2S1');
    expect(termIdLabel('2026-2027:dec', '2026-2027')).toBe('Y1 Dec break');
    expect(termIdLabel('2026-2027:mayjul', '2026-2027')).toBe('Y1 May–Jul break');
    expect(['2026-2027:1', '2026-2027:2', '2026-2027:3', '2026-2027:dec'].map(nextTermId)).toEqual(['2026-2027:2', '2027-2028:1', '2026-2027:4', '2027-2028:dec']);
    const band = cca([weekly({ mode: 'teaching' }), { id: 'o', kind: 'once', date: '2026-08-26', start: 600, end: 700 }]);
    const next = continueNext(band, '2026-2027:1');
    expect(next).toMatchObject({ name: 'Hall band', terms: ['2026-2027:2'], entries: [{ kind: 'weekly', day: 1 }] });
    expect(next.entries).toHaveLength(1);
    expect(next.id).not.toBe(band.id);
    expect(normalizeCommitments({ items: [{ name: 'x', terms: ['2026-2027:dec', '2026-2027:mayjul', '2026-2027:may'], entries: [] }] })[0].terms).toEqual(['2026-2027:dec', '2026-2027:mayjul']);
  });
});
