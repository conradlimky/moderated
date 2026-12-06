import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as storage from './storage';
import { loadTimetable, pruneTimetableCache, nusmodsYears, TIMETABLE_CACHE_PREFIX } from './nusmods';

const lesson = { classNo: '1', lessonType: 'Lecture', day: 'Monday', startTime: '1000', endTime: '1200', weeks: [1, 2, 3], venue: 'LT19' };
const page = (sems: number[]) => ({
  moduleCode: 'CS2030S', title: 'Programming Methodology II', moduleCredit: '4',
  semesterData: sems.map((semester) => ({ semester, timetable: [lesson], examDate: '2026-11-26T05:00:00.000Z', examDuration: 120 })),
});
/** NUSMods as the tests answer it: a page per year, 404 for a year without one, or no network. */
const nusmods = (years: Record<string, number[] | 'offline'>) => vi.fn(async (url: string) => {
  const ay = url.match(/v2\/(\d{4}-\d{4})\//)![1], y = years[ay];
  if (y === 'offline') throw new TypeError('Failed to fetch');
  if (!y) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => page(y) };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T10:00:00+08:00')); // AY2026/27, Semester 1
  for (const k of storage.keys()) storage.remove(k);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('timetables from NUSMods', () => {
  it('tries the year asked for (at most next year), then the two before it', () => {
    expect(nusmodsYears('2026-2027')).toEqual(['2026-2027', '2025-2026', '2024-2025']);
    expect(nusmodsYears('2029-2030')).toEqual(['2027-2028', '2026-2027', '2025-2026']);
    // with no year asked for: next year first (once NUSMods publishes it), then this year and last
    expect(nusmodsYears()).toEqual(['2027-2028', '2026-2027', '2025-2026']);
    expect(nusmodsYears(undefined, 1)).toEqual(['2027-2028', '2026-2027']);
  });

  it("loads the semester asked for, and keeps it in the browser (left out of save links)", async () => {
    const fetch = nusmods({ '2026-2027': [1, 2] });
    vi.stubGlobal('fetch', fetch);
    const r = await loadTimetable('cs2030s', '2026-2027', 2);
    expect(r).toMatchObject({ status: 'ok', offline: false, data: { code: 'CS2030S', units: 4, acadYear: '2026-2027', estimate: false, semester: { semester: 2 } } });
    expect(storage.keys()).toContain(`${TIMETABLE_CACHE_PREFIX}2026-2027.CS2030S`);
    await loadTimetable('CS2030S', '2026-2027', 1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("uses last year's lessons as an estimate when the year's timetable isn't published", async () => {
    vi.stubGlobal('fetch', nusmods({ '2026-2027': [1], '2025-2026': [1, 2] }));
    expect(await loadTimetable('CS2030S', '2027-2028', 2)).toMatchObject({ status: 'ok', data: { acadYear: '2025-2026', estimate: true } });
  });

  it('says when NUSMods has nothing for the semester, and when it cannot be reached', async () => {
    vi.stubGlobal('fetch', nusmods({ '2026-2027': [1] }));
    expect(await loadTimetable('CS2030S', '2026-2027', 3)).toEqual({ status: 'none', title: 'Programming Methodology II', units: 4 });
    vi.stubGlobal('fetch', nusmods({ '2026-2027': 'offline', '2025-2026': 'offline', '2024-2025': 'offline' }));
    expect(await loadTimetable('MA1521', '2026-2027', 1)).toEqual({ status: 'offline' });
  });

  it('shows what it kept once a day old, and fetches a fresh copy in the background', async () => {
    vi.stubGlobal('fetch', nusmods({ '2026-2027': [1] }));
    await loadTimetable('CS2030S', '2026-2027', 1);
    vi.setSystemTime(new Date('2026-12-09T10:00:00+08:00'));
    const fetch = nusmods({ '2026-2027': [1, 2] });
    vi.stubGlobal('fetch', fetch);
    const seen: (string | null)[] = [];
    const stop = storage.subscribe((k) => seen.push(k));
    expect(await loadTimetable('CS2030S', '2026-2027', 2)).toMatchObject({ status: 'none' }); // the kept copy has no Semester 2 yet
    await vi.waitFor(() => expect(seen).toContain(`${TIMETABLE_CACHE_PREFIX}2026-2027.CS2030S`));
    stop();
    expect(await loadTimetable('CS2030S', '2026-2027', 2)).toMatchObject({ status: 'ok', data: { semester: { semester: 2 } } });
  });

  it('forgets kept timetables after a month', async () => {
    vi.stubGlobal('fetch', nusmods({ '2026-2027': [1] }));
    await loadTimetable('CS2030S', '2026-2027', 1);
    pruneTimetableCache(Date.now() + 10 * 864e5);
    expect(storage.keys().some((k) => k.startsWith(TIMETABLE_CACHE_PREFIX))).toBe(true);
    pruneTimetableCache(Date.now() + 31 * 864e5);
    expect(storage.keys().some((k) => k.startsWith(TIMETABLE_CACHE_PREFIX))).toBe(false);
  });
});
