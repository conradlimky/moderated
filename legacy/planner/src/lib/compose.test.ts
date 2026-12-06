import { describe, expect, it } from 'vitest';
import { composeDoubleDegree, composeMajor, listDegrees, collegeIdFromHome, LEGACY_DDP_IDS } from './compose';

const targets = (id: string, college: string | null = null) =>
  Object.fromEntries((composeMajor(id, college)?.categories ?? []).map((c) => [c.id, c.mcTarget]));
const total = (t: Record<string, number | undefined>) => Object.values(t).reduce<number>((n, v) => n + (v ?? 0), 0);

describe('plain degrees follow the official unit split', () => {
  const ue: Record<string, number> = {
    'computer-science': 40, 'artificial-intelligence': 40, 'business-analytics': 40, 'business-ai-systems': 40,
    'information-security': 36, 'data-science-economics': 20, 'business-administration': 48,
  };
  for (const [id, units] of Object.entries(ue)) {
    it(`${id}: 160 units, ${units} unrestricted`, () => {
      const t = targets(id);
      expect(total(t)).toBe(160);
      expect(t['unrestricted-electives']).toBe(units);
      expect(t['nus-college']).toBeUndefined();
    });
  }
  it('SoC degrees read a 40-unit common curriculum, BIZ 52, CHS 52 less the DSE1101 already in the major', () => {
    expect(targets('computer-science')['soc-common']).toBe(40);
    expect(targets('business-analytics')['soc-common']).toBe(40);
    expect(targets('business-administration')['biz-common']).toBe(52);
    expect(targets('data-science-economics')['chs-common']).toBe(48);
  });
  it('every sample plan fills each bucket exactly', () => {
    for (const d of listDegrees()) {
      const major = composeMajor(d.id)!;
      if (!major.defaultPlan.length) continue;
      const got: Record<string, number> = {};
      for (const e of major.defaultPlan) got[e.categoryId] = (got[e.categoryId] ?? 0) + (major.moduleCatalog[e.moduleCode]?.mcs ?? 0);
      for (const c of major.categories) expect([d.id, c.id, got[c.id] ?? 0]).toEqual([d.id, c.id, c.mcTarget]);
    }
  });
});

describe('NUS College is a modifier on the plain degree', () => {
  it('maps the Home name to the college', () => expect(collegeIdFromHome('NUS College')).toBe('nus-college'));
  it('keeps the unit split NUS College publishes', () => {
    expect(targets('computer-science', 'nus-college')).toMatchObject({ 'soc-common': 8, 'nus-college': 52, 'unrestricted-electives': 20 });
    expect(targets('information-security', 'nus-college')).toMatchObject({ 'soc-common': 8, 'nus-college': 52, 'unrestricted-electives': 16 });
    // BT1101 clears Reasoning with Data, so the college reads one course fewer
    expect(targets('business-analytics', 'nus-college')).toMatchObject({ 'soc-common': 12, 'nus-college': 48, 'unrestricted-electives': 20 });
    // DSE is a programme with waiver: 3 Making Connections fewer
    expect(targets('data-science-economics', 'nus-college')).toMatchObject({ 'chs-common': 16, 'nus-college': 36, 'unrestricted-electives': 16 });
    expect(targets('business-administration', 'nus-college')).toMatchObject({ 'biz-common': 32, 'nus-college': 52, 'unrestricted-electives': 16 });
    // a large major (Law, Nursing, Music) has no unrestricted electives left to give NUS College: it goes past 160
    for (const d of listDegrees()) {
      const t = targets(d.id, 'nus-college');
      expect([d.id, total(t) === 160 || (t['unrestricted-electives'] === 0 && total(t) > 160)]).toEqual([d.id, true]);
    }
  });
  it('NTW clears IS2101 for Business Analytics', () => {
    expect(composeMajor('business-analytics', 'nus-college')!.autoWaivedModules!.map((w) => w.code)).toEqual(['IS2101']);
    expect(composeMajor('computer-science', 'nus-college')!.autoWaivedModules).toEqual([]);
  });
  it('a double degree is a programme with waiver', () => {
    const m = composeMajor('computer-science', 'nus-college', { doubleDegree: true })!;
    expect(m.categories.find((c) => c.id === 'nus-college')!.mcTarget).toBe(40);
    expect(m.requirements.find((r) => r.name === 'Making Connections')!.count).toBe(3);
  });
  it('NUS College sample plans fill every bucket (less what NUS College waives) and total 160', () => {
    for (const d of listDegrees()) {
      const major = composeMajor(d.id, 'nus-college')!;
      if (!major.defaultPlan.length) continue;
      const got: Record<string, number> = {};
      for (const e of major.defaultPlan) got[e.categoryId] = (got[e.categoryId] ?? 0) + (major.moduleCatalog[e.moduleCode]?.mcs ?? 0);
      const waived: Record<string, number> = {};
      for (const w of major.autoWaivedModules!) waived[w.categoryId] = (waived[w.categoryId] ?? 0) + w.mcs;
      for (const c of major.categories.filter((x) => x.id !== 'unrestricted-electives'))
        expect([d.id, c.id, got[c.id] ?? 0]).toEqual([d.id, c.id, (c.mcTarget ?? 0) - (waived[c.id] ?? 0)]);
      expect([d.id, total(got) === 160 || (major.categories.find((c) => c.id === 'unrestricted-electives')!.mcTarget === 0 && total(got) > 160)]).toEqual([d.id, true]);
    }
  });
  it('NUS College sample plans fill the college bucket', () => {
    for (const d of listDegrees()) {
      const major = composeMajor(d.id, 'nus-college')!;
      if (!major.defaultPlan.length) continue;
      const units = major.defaultPlan.filter((e) => e.categoryId === 'nus-college').reduce((n, e) => n + (major.moduleCatalog[e.moduleCode]?.mcs ?? 0), 0);
      expect([d.id, units]).toEqual([d.id, major.categories.find((c) => c.id === 'nus-college')!.mcTarget]);
    }
  });
});

describe('double degrees: general rules, then the official pairing', () => {
  it('CS + BBA matches the official guide', () => {
    const p = composeDoubleDegree('computer-science', 'business-administration', 'nus-college')!;
    expect(p.unofficial).toBeUndefined();
    expect(p.groups!.map((g) => [g.id, g.units])).toEqual([['biz-common', 32], ['business-function', 24], ['business-major', 36]]);
    expect(p.waivedModules!.map((w) => w.code).sort()).toEqual(['DAO1704', 'DAO2702', 'ES2002']);
    expect(p.doubleCountCap).toBe(32);
    expect(p.businessMajors).toContain('applied-business-analytics');
  });
  it('ES2002 is only cleared for NUS College students', () => {
    const p = composeDoubleDegree('computer-science', 'business-administration')!;
    expect(p.waivedModules!.map((w) => w.code).sort()).toEqual(['DAO1704', 'DAO2702']);
  });
  it('BA + BBA leaves out Applied Business Analytics', () => {
    expect(composeDoubleDegree('business-analytics', 'business-administration')!.businessMajors).not.toContain('applied-business-analytics');
  });
  it('CS + Mathematics reads only the Mathematics major', () => {
    const p = composeDoubleDegree('computer-science', 'mathematics')!;
    expect(p.groups!.map((g) => [g.id, g.units])).toEqual([['math-major', 60]]);
    expect(p.doubleCountCap).toBe(16);
  });
  it('any two degrees combine under the general rules, marked unofficial', () => {
    const p = composeDoubleDegree('computer-science', 'business-ai-systems')!;
    expect(p.unofficial).toBe(true);
    // same faculty: one common curriculum
    expect(p.groups!.some((g) => g.id === 'soc-common')).toBe(false);
    expect(p.mcTarget).toBe(80);
    expect(p.doubleCountCap).toBe(32);
    expect(p.doubleCountCodes).toEqual(expect.arrayContaining(['MA1521', 'MA1522', 'ST2334']));
    for (const a of listDegrees()) for (const b of listDegrees()) {
      if (a.id === b.id) continue;
      const x = composeDoubleDegree(a.id, b.id, 'nus-college');
      expect([a.id, b.id, !!x && x.mcTarget > 0 && x.requirements.length > 0]).toEqual([a.id, b.id, true]);
    }
  });
  it('reads old saved pairing ids', () => expect(LEGACY_DDP_IDS['business-computing']).toBe('business-administration'));
});

describe('residential colleges are modifiers like NUS College', () => {
  const colleges = ['tembusu', 'capt', 'rc4', 'acacia', 'rvrc'];
  it('maps every Home college name', () => {
    expect(['College of Alice & Peter Tan', 'Residential College 4', 'Acacia College', 'Tembusu College', 'Ridge View Residential College'].map(collegeIdFromHome))
      .toEqual(['capt', 'rc4', 'acacia', 'tembusu', 'rvrc']);
  });
  for (const college of colleges) {
    it(`${college}: four college courses replace 16 units of the common curriculum`, () => {
      for (const d of listDegrees()) {
        const plain = targets(d.id), t = targets(d.id, college);
        // the four courses take the place of the GE pillars the faculty reads (Law reads three); a degree
        // with no unrestricted electives left goes past 160 by the difference
        expect([d.id, t[college]]).toEqual([d.id, 16]);
        const fits = total(t) === 160 && t['unrestricted-electives'] === plain['unrestricted-electives'];
        expect([d.id, fits || (t['unrestricted-electives'] === 0 && total(t) > 160)]).toEqual([d.id, true]);
      }
    });
    it(`${college}: the generated plan fills every bucket`, () => {
      for (const d of listDegrees()) {
        const major = composeMajor(d.id, college)!;
        const got: Record<string, number> = {};
        for (const e of major.defaultPlan) got[e.categoryId] = (got[e.categoryId] ?? 0) + (major.moduleCatalog[e.moduleCode]?.mcs ?? 4);
        for (const c of major.categories) expect([d.id, c.id, got[c.id] ?? 0]).toEqual([d.id, c.id, c.mcTarget]);
      }
    });
  }
  it('Acacia offers UTC2851 for CS1010', () => {
    expect(composeMajor('business-analytics', 'acacia')!.requirements[0].fulfilledBy).toContain('UTC2851');
    expect(composeMajor('data-science-economics', 'acacia')!.requirements.find((r) => r.name.startsWith('Digital Literacy'))!.fulfilledBy).toContain('UTC2851');
  });
});
