import { describe, expect, it } from 'vitest';
import { buildDirectory, DIRECTORY, directoryAgeNote, inCategory, pickList, residenceOf, BUSINESS } from './ccas';

const list = buildDirectory({ reviewedOn: '2026-12-07', groups: [
  { name: 'NUS Dragon Boat', categories: ['Sports'], tags: ['varsity', 'ras'] },
  { name: 'NUS Investment Society', categories: ['Finance'], tags: ['business'] },
] }, [
  { residence: 'eusoff', kind: 'hall', name: 'Eusoff Hall', sourceUrl: 'x', reviewedOn: '2026-12-07', groups: [{ name: 'Eusoff Dance', category: 'Performance' }] },
  { residence: 'tembusu', kind: 'college', name: 'Tembusu College', sourceUrl: 'x', reviewedOn: '2026-12-07', groups: [{ name: 'Tembusu Band', category: 'Performance' }] },
]);

describe('CCA directory', () => {
  it('lists the student\'s residence first, then NUS-wide groups, then other residences', () => {
    expect(pickList(list, { residence: 'tembusu' }).map((c) => c.name)).toEqual(['Tembusu Band', 'NUS Dragon Boat', 'NUS Investment Society', 'Eusoff Dance']);
    expect(pickList(list, { residence: null, query: 'eusoff' }).map((c) => c.name)).toEqual(['Eusoff Dance']);
    expect(pickList(list, { residence: null, category: 'Performance' })).toHaveLength(2);
  });

  it('has Business clubs as a category: every group tagged business', () => {
    expect(list.filter((c) => inCategory(c, BUSINESS)).map((c) => c.name)).toEqual(['NUS Investment Society']);
  });

  it('finds the residence from Home: a hall, else a college by name', () => {
    expect(residenceOf({ hall: 'eusoff' })).toBe('eusoff');
    expect(residenceOf({ college: 'Tembusu College' })).toBe('tembusu');
    expect(residenceOf(null)).toBeNull();
  });

  it('gives every group its own id, even names that read alike', () => {
    const two = buildDirectory(undefined, [{ residence: 'capt', kind: 'college', name: 'CAPT', sourceUrl: 'x', reviewedOn: 'x', groups: [{ name: 'Kindle', category: 'Mentorship' }, { name: 'Kindle+', category: 'Mentorship' }] }]);
    expect(new Set(two.map((c) => c.id)).size).toBe(2);
    expect(new Set(DIRECTORY.map((c) => c.id)).size).toBe(DIRECTORY.length);
  });

  it('holds only groups a student joins: no halls, houses, colleges or offices', () => {
    const kinds = ['Halls', 'Houses', 'Residences', 'Residential Colleges', 'Office'];
    expect(DIRECTORY.filter((c) => c.categories.some((k) => kinds.includes(k))).map((c) => c.name)).toEqual([]);
  });

  it('warns when the directory is older than a semester', () => {
    expect(directoryAgeNote('2026-12-07', '2027-03-01')).toBeNull();
    expect(directoryAgeNote('2026-12-07', '2027-07-01')).toMatch(/more than a semester ago/);
  });
});
