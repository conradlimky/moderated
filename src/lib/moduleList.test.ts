import { describe, expect, it } from 'vitest';
import modules from '@shared/data/modules.json';
import people from '@shared/data/professors.json';
import { sectionsIn, type ModuleRow } from './moduleList';
import { professorsOf, type Professors } from './professors';

const ROWS = modules.modules as unknown as ModuleRow[];
const SECTIONS = sectionsIn(ROWS);
const ALL = people as unknown as Professors;

describe('sections', () => {
  it('a letter not offered this year does not end the run', () => {
    const rows = ['A', 'B', 'C', 'F', 'J'].map((l) => [`NGN2001${l}`, 'Global Narratives'] as const);
    expect(sectionsIn(rows).sectionsOf.get('NGN2001')).toEqual(['NGN2001A', 'NGN2001B', 'NGN2001C', 'NGN2001F']);
  });

  it('every sectioned module this year, in any faculty', () => {
    for (const [base, first, last] of [['NGN2001', 'A', 'J'], ['NSW2001', 'A', 'M'], ['NSS2001', 'A', 'I'], ['ACC1701', 'A', 'E'], ['ACC1701X', 'A', 'D'],
      ['MKT1705', 'A', 'E'], ['MNO1706', 'A', 'F'], ['FIN3701', 'A', 'D'], ['RE1708', 'A', 'E'], ['LSM3210', 'A', 'B']]) {
      const codes = SECTIONS.sectionsOf.get(base) ?? [];
      expect([codes[0], codes[codes.length - 1]], base).toEqual([base + first, base + last]);
    }
  });

  it('a variant is a module of its own', () => {
    for (const c of ['CS1010A', 'CS1010E', 'CS1010S', 'CS1231S', 'CS2040C', 'CS2040S', 'CS2103T', 'ACC1701X', 'MKT1705X', 'MNO1706X', 'DAO2703A', 'HS1401S']) expect(SECTIONS.baseOf.has(c), c).toBe(false);
  });
});

describe('professors', () => {
  it('are listed for semesters the module or one of its sections is offered in', () => {
    const sems = new Map<string, number[]>(ROWS.map((r) => [r[0], r[4]]));
    for (const [code, terms] of Object.entries(ALL)) {
      const offered = sems.get(code) ?? [...sems].flatMap(([c, s]) => (c.slice(0, -1) === code ? s : []));
      for (const [sem, names] of Object.entries(terms)) {
        expect(offered, code).toContain(Number(sem));
        expect(names.length, code).toBeGreaterThan(0);
        for (const n of names) expect(n, code).toMatch(/^\p{L}[\p{L}.'’ -]+$/u);
      }
    }
  });

  it('a section has its own, else its module\'s; a module lists its sections\'', () => {
    expect(professorsOf(ALL, 'NGN2001I', SECTIONS)).toEqual([{ code: 'NGN2001I', terms: { 1: ['Emily Dalton'], 2: ['Emily Dalton'] } }]);
    expect(professorsOf(ALL, 'MKT1705A', SECTIONS).map((r) => r.code)).toEqual(['MKT1705']);
    expect(professorsOf(ALL, 'NGN2001', SECTIONS).map((r) => r.code)).toEqual(SECTIONS.sectionsOf.get('NGN2001'));
    expect(professorsOf(ALL, 'ZZ9999', SECTIONS)).toEqual([]);
  });
});
