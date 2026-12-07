import { describe, expect, it } from 'vitest';
import { bothForms, buildCalendar, CALENDARS, parseWeekDay, termOf, termWeeks, weekDayLabel, weekOf } from './calendar';

const AY = '2026-2027';
describe('NUS calendar files', () => {
  it('has AY2026/27 and AY2027/28 from the Registrar, with sources', () => {
    expect(Object.keys(CALENDARS).sort()).toEqual(expect.arrayContaining(['2026-2027', '2027-2028']));
    for (const c of Object.values(CALENDARS).filter((x) => !x.built)) expect(c.sourceUrl).toMatch(/^https:\/\/nus\.edu\.sg\/registrar\//);
  });

  it('builds a year with no file from the nearest one, by NUS\'s usual pattern', () => {
    for (const ay of ['2024-2025', '2025-2026', '2028-2029', '2031-2032']) expect(CALENDARS[ay]?.built).toBe(true);
    // made from AY2027/28, AY2026/27 comes out as NUS printed it
    const made = buildCalendar('2026-2027', CALENDARS['2027-2028']);
    for (const s of [1, 2, 3, 4]) expect(termWeeks(made, s)).toEqual(termWeeks(CALENDARS['2026-2027'], s));
    const w = termWeeks(CALENDARS['2028-2029'], 1).map((x) => `${x.label} ${x.monday}`);
    expect(w).toContain('W1 2028-08-14');
    expect(w).toContain('Recess 2028-09-25');
    expect(termWeeks(CALENDARS['2028-2029'], 4)[0].monday).toBe('2029-06-25'); // six weeks after Special Term 1 (14 May)
  });

  it('lists each term\'s weeks Monday by Monday: W0–W6, Recess, W7–W13, Reading, Exam1, Exam2', () => {
    const w = termWeeks(CALENDARS[AY], 1);
    expect(w.map((x) => x.label)).toEqual(['W0', 'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'Recess', 'W7', 'W8', 'W9', 'W10', 'W11', 'W12', 'W13', 'Reading', 'Exam1', 'Exam2']);
    expect(w.find((x) => x.label === 'Recess')!.monday).toBe('2026-09-21');
    expect(w.find((x) => x.label === 'Exam2')!.monday).toBe('2026-11-30');
    expect(termWeeks(CALENDARS[AY], 2)[0]).toEqual({ label: 'W1', monday: '2027-01-11' });
    // special terms: six numbered weeks, no recess
    expect(termWeeks(CALENDARS[AY], 3).map((x) => x.label)).toEqual(['W1', 'W2', 'W3', 'W4', 'W5', 'W6']);
    expect(termWeeks(CALENDARS[AY], 4)[0].monday).toBe('2027-06-21');
  });
});

describe('dates in two forms', () => {
  it('turns a date into its week and day, across terms and year boundaries', () => {
    expect(bothForms('2027-01-21')).toBe('W2 Thu · 21/01/27');
    expect(weekDayLabel('2026-09-21')).toBe('Recess Mon');
    expect(weekDayLabel('2026-09-27')).toBe('Recess Sun');
    expect(weekDayLabel('2026-11-20')).toBe('Reading Fri');
    expect(weekDayLabel('2026-12-01')).toBe('Exam2 Tue');
    expect(weekDayLabel('2026-08-03')).toBe('W0 Mon');
    expect(weekDayLabel('2027-05-12')).toBe('W1 Wed'); // Special Term 1
    expect(weekOf('2027-06-22')).toMatchObject({ ay: AY, sem: 4, week: { label: 'W1' } });
    expect(weekDayLabel('2027-08-09')).toBe('W1 Mon'); // the next academic year's file
  });

  it('has no week form in a vacation', () => {
    expect(weekDayLabel('2026-12-25')).toBeNull();
    expect(bothForms('2026-12-25')).toBe('25/12/26');
    expect(termOf('2026-12-25')).toEqual({ ay: AY, sem: 2 }); // the next term
  });

  it('turns a week and day back into the same date', () => {
    for (const iso of ['2027-01-21', '2026-09-23', '2026-11-16', '2026-11-26', '2026-12-04', '2027-05-14']) {
      const w = weekOf(iso)!;
      expect(parseWeekDay(weekDayLabel(iso)!, w.ay, w.sem)).toEqual({ ok: true, date: iso });
    }
    expect(parseWeekDay('week 2 thursday', AY, 2)).toEqual({ ok: true, date: '2027-01-21' });
    expect(parseWeekDay('Exam Sat', AY, 1)).toEqual({ ok: true, date: '2026-11-28' });
  });

  it('says what is wrong with input that does not work', () => {
    expect(parseWeekDay('W14 Mon', AY, 1)).toMatchObject({ ok: false, error: expect.stringContaining('This term has no W14') });
    expect(parseWeekDay('W0 Mon', AY, 2)).toMatchObject({ ok: false, error: expect.stringContaining('no W0') });
    expect(parseWeekDay('W2 Thu', '2060-2061', 1)).toMatchObject({ ok: false, error: expect.stringContaining('No calendar for AY60/61') });
    expect(parseWeekDay('W2 Thu', '2030-2031', 1)).toEqual({ ok: true, date: '2030-08-22' }); // a built year
    expect(parseWeekDay('W2', AY, 1).ok).toBe(false);
  });
});
