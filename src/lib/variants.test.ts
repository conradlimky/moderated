// Sections (ACC1701A, B…) against lettered modules of their own (CS1010E), and the families colleges
// fill with any one module (NTW*).
import { describe, expect, it } from 'vitest';
import { catalogueSections, familyMembers, familyOf, FAMILY_PATTERNS, isSectionCode, sectionedModules } from './variants';

describe('module variants', () => {
  it('finds sections: lettered from A, no gaps, the same title, at least two', () => {
    expect(catalogueSections('NGN2001')).toEqual('ABCDEFGHIJKLM'.split('').map((l) => `NGN2001${l}`));
    expect(catalogueSections('NSW2001')).toHaveLength(13);
    expect(catalogueSections('CS1010')).toEqual([]); // CS1010A alone: a module of its own
    expect(catalogueSections('ACC1701')).toEqual([]); // ACC1701X only; the sections live on NUSMods
    expect(catalogueSections('GEA1000')).toEqual([]);
  });
  it('tells a section from a module of its own', () => {
    for (const c of ['NGN2001B', 'NSW2001M', 'NPS2001A', 'FIN3101C']) expect(isSectionCode(c), c).toBe(true);
    for (const c of ['CS1010E', 'CS1010S', 'CS1010A', 'CS1231S', 'ACC1701X', 'GEA1000N', 'MNO1706X', 'CS2030S', 'NGN2001', 'CS1010']) expect(isSectionCode(c), c).toBe(false);
  });
  it('lists every module in sections, and none of the lettered modules of their own', () => {
    const all = sectionedModules();
    expect(Object.keys(all)).toEqual(expect.arrayContaining(['NGN2001', 'NSW2001', 'NPS2001', 'NSS2001', 'FIN3101', 'MNO2705']));
    expect(all).not.toHaveProperty('CS1010');
    expect(all).not.toHaveProperty('ACC1701');
    for (const s of Object.values(all)) expect(s.length).toBeGreaterThanOrEqual(2);
  });
  it('a family is a college pattern: any NTW module stands in for another', () => {
    expect(FAMILY_PATTERNS).toEqual(expect.arrayContaining(['NTW*', 'NHS*', 'NST*', 'UTC11*', 'RVX*']));
    expect(familyOf('NTW2035')).toBe('NTW*');
    expect(familyOf('CS2030S')).toBeNull();
    const m = familyMembers('NTW2035');
    expect(m.length).toBeGreaterThan(5);
    expect(m).not.toContain('NTW2035');
    expect(m.every((c) => c.startsWith('NTW'))).toBe(true);
    // sections are reached through their module; spanning modules are not swapped in
    expect(familyMembers('NSW2001')).toEqual([]);
    expect(familyMembers('NEP3002')).toEqual([]);
  });
});
