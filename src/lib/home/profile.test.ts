import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOME_DATA } from './data';
import { blocked, degreeDataNote, degreeMatches, initials, loadProfile, nameSize, saveProfile, secondMatches, secondSub, setDegree, setSecond, yearOf, type Profile } from './profile';

const base = (extra: Partial<Profile> = {}): Profile => ({ matric: '2025-2026', minorIds: [], pathways: [], ...extra });

let disk: Map<string, string>;
beforeEach(() => {
  disk = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); },
    removeItem: (k: string) => { disk.delete(k); }, key: (i: number) => [...disk.keys()][i] ?? null, get length() { return disk.size; },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('Home data', () => {
  it('lists every planner degree plus Medicine and Dentistry, sorted by name', () => {
    const labels = HOME_DATA.degrees.map((d) => d.l);
    expect(labels).toContain('Computer Science');
    expect(HOME_DATA.degrees.find((d) => d.l === 'Medicine')?.p).toBeUndefined();
    expect([...labels].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1))).toEqual(labels);
    expect(HOME_DATA.maxMinors).toBe(3);
  });
});

describe('Home profile', () => {
  it('fills in the defaults without saving them', () => {
    const P = loadProfile(HOME_DATA, 2026);
    expect(P).toMatchObject({ matric: '2026-2027', minorIds: [], pathways: [] });
    expect(disk.size).toBe(0);
  });

  it('brings an NUS College-bound degree up to date and saves it', () => {
    disk.set('moderated.profile', JSON.stringify({ majorId: 'computer-science-nusc' }));
    const P = loadProfile(HOME_DATA, 2026);
    expect(P.majorId).toBe('computer-science');
    expect(P.college).toBe('NUS College');
    expect(P.degree).toBe('Computer Science');
    expect(JSON.parse(disk.get('moderated.profile')!).majorId).toBe('computer-science');
  });

  it('stamps every save so the planner applies it once', () => {
    saveProfile(base({ name: 'A' }), 42);
    expect(JSON.parse(disk.get('moderated.profile')!)).toMatchObject({ name: 'A', v: 42 });
  });

  it('gives degrees without planner data a free-form plan', () => {
    expect(setDegree(base(), 'Medicine').majorId).toBe('your-degree');
    expect(setDegree(base(), '').majorId).toBeNull();
    expect(setDegree(base(), 'computer science').majorId).toBe('computer-science');
  });

  it('checks the second degree', () => {
    const P = setDegree(base(), 'Computer Science');
    expect(secondSub(setSecond(P, 'Nonsense'))).toEqual({ text: 'Not an NUS degree. Pick one from the list.', bad: true });
    expect(secondSub(setSecond(P, 'computer science'))).toEqual({ text: 'Same as your first degree.', bad: true });
    expect(secondSub(setSecond(P, 'Medicine'))?.text).toMatch(/not in the planner yet$/);
    expect(setSecond(P, 'Nonsense').doubleDegreeId).toBeNull();
  });

  it('offers official partners first, before anything is typed', () => {
    const P = setDegree(base(), 'Business Administration');
    const first = secondMatches(P, '');
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((d) => d.l !== 'Business Administration')).toBe(true);
    expect(degreeMatches('')).toEqual([]);
    expect(degreeMatches('computer science')[0].l).toBe('Computer Science');
  });

  it('blocks programmes by the planner\'s rules', () => {
    const P = base({ majorId: 'anthropology', secondMajorId: 'economics', minorIds: ['history'] });
    expect(blocked(P, { id: 'anthropology', label: 'A', x: ['anthropology'] }, 'minor')).toBe('not offered with your degree');
    expect(blocked(P, { id: 'economics', label: 'E' }, 'minor')).toBe('your second major');
    expect(blocked(P, { id: 'history', label: 'H' }, 'second-major')).toBe('already a minor');
    expect(blocked(P, { id: 'n', label: 'N', notes: '(wef AY2027/28)' }, 'minor', new Date(2026, 11, 1))).toBe('from Sem 1, AY27/28');
    expect(blocked(P, { id: 'n', label: 'N', notes: 'with effect from Semester 2, AY2026/27' }, 'minor', new Date(2026, 9, 1))).toBe('from Sem 2, AY26/27');
    expect(blocked(P, { id: 'n', label: 'N', notes: 'with effect from Semester 2, AY2026/27' }, 'minor', new Date(2027, 0, 5))).toBe('');
  });

  it('works out the year of study, name size and initials', () => {
    expect(yearOf('2024-2025', 2026)).toBe(3);
    expect(yearOf('2027-2028', 2026)).toBe(1);
    expect(nameSize('Short')).toBe('');
    expect(nameSize('A name of seventeen')).toBe('sm');
    expect(nameSize('x'.repeat(25))).toBe('xs');
    expect(initials('  ada   king lovelace ')).toBe('AL');
    expect(initials('')).toBe('?');
  });
});

describe('degree data freshness', () => {
  const cs = { l: 'Computer Science', d: 'BComp', s: 'SoC', p: 'computer-science', r: '2026-12-02', b: ['AY2026/2027'] };
  it('is quiet when the requirements cover the cohort and were checked this academic year', () => {
    expect(degreeDataNote(cs, '2026-2027', '2026-2027')).toBeNull();
    expect(degreeDataNote({ l: 'Law', d: 'LLB', s: 'Law' }, '2020-2021', '2026-2027')).toBeNull(); // no requirements in the planner
  });
  it('says when they are for other cohorts, or not checked since the year began', () => {
    expect(degreeDataNote(cs, '2024-2025', '2026-2027')).toBe('Check with your faculty: its requirements are for the AY26/27 cohort, not AY24/25.');
    expect(degreeDataNote(cs, '2026-2027', '2027-2028')).toBe('Check with your faculty: they were last checked on 2026-12-02, before AY27/28 began.');
    expect(degreeDataNote({ ...cs, r: undefined, b: ['AY2025/2026', 'AY2026/2027'] }, '2027-2028', '2027-2028')).toMatch(/AY25\/26, AY26\/27 cohorts, not AY27\/28, and they haven't been checked/);
  });
});
