import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CURVE_MEAN, GRADES, LAST, PASS, Phi, PhiInv, ZC, erf } from './curve';
import { auThrough, cgpaThrough, gpaOf } from './gpa';
import { buildModule, cohortOf, guessScheme, norm, semInfo } from './scheme';
import { modGrade, stats } from './stats';
import { SU_Y1, suBlock, suCheck } from './su';
import { syncModules } from './sync';
import { ayList, nowTerm, termKey, termLabel } from './terms';
import { loadState } from './state';
import type { GradeMod } from './types';

const mod = (over: Partial<GradeMod> = {}): GradeMod => ({
  id: over.code ?? 'm', code: 'CS1010', title: 'T', units: 4, faculty: '', ay: '2025-2026', sem: 1, semInfo: [], mode: 'letter',
  suEligible: null, su: false, cohort: '', sd: 15, target: 'A-', actual: '', showSD: false,
  assess: [
    { id: 'a', name: 'Midterm', w: 40, s: '', max: 100, mean: 60, sd: '' },
    { id: 'b', name: 'Final exam', w: 60, s: '', max: 100, mean: 60, sd: '' },
  ],
  ...over,
});
const ctx = (valid: string[] = []) => ({ rho: 0.5, valid: new Set(valid) });

describe('curve', () => {
  it('has the normal distribution right', () => {
    expect(erf(0)).toBeCloseTo(0, 6);
    expect(Phi(0)).toBeCloseTo(0.5, 6);
    expect(Phi(1.96)).toBeCloseTo(0.975, 3);
    expect(PhiInv(0.5)).toBeCloseTo(0, 9);
    expect(PhiInv(0.975)).toBeCloseTo(1.96, 3);
    expect(PhiInv(0)).toBe(-Infinity);
    expect(PhiInv(1)).toBe(Infinity);
  });
  it('places the grades best first, D the lowest pass', () => {
    expect(GRADES[0].g).toBe('A+');
    expect(GRADES[PASS].g).toBe('D');
    expect(GRADES[LAST].g).toBe('F');
    expect(GRADES[LAST].cum).toBeCloseTo(1, 9);
    expect(ZC).toHaveLength(10);
    expect([...ZC].sort((a, b) => b - a)).toEqual(ZC);
    expect(CURVE_MEAN).toBeCloseTo(3.35, 2);
  });
});

describe('terms', () => {
  it('orders a year Sem 1, ST1, Sem 2, ST2 and names terms', () => {
    expect(termKey('2025-2026', 3)).toBeLessThan(termKey('2025-2026', 2));
    expect(termKey('2025-2026', 4)).toBeLessThan(termKey('2026-2027', 1));
    expect(termLabel('2025-2026', 3)).toBe('AY25/26 ST1');
  });
  it('picks the term a student is entering results for', () => {
    expect(nowTerm(new Date(2027, 0, 10))).toEqual({ ay: '2026-2027', sem: 1 });
    expect(nowTerm(new Date(2027, 3, 10))).toEqual({ ay: '2026-2027', sem: 2 });
    expect(nowTerm(new Date(2027, 6, 1))).toEqual({ ay: '2026-2027', sem: 3 });
  });
  it('lists four years from matriculation plus years holding modules', () => {
    expect(ayList({ matric: '2025-2026', mods: [{ ay: '2030-2031' }] })).toEqual(['2025-2026', '2026-2027', '2027-2028', '2028-2029', '2030-2031']);
  });
});

describe('scheme', () => {
  it('reads a scheme that adds up to 100% from the description', () => {
    expect(guessScheme({ description: 'Class participation 20%, Group project (30%), Final exam - 50%' }, 'ACC1701', true))
      .toEqual([{ name: 'Class participation', w: 20 }, { name: 'Group project', w: 30 }, { name: 'Final exam', w: 50 }]);
  });
  it('else guesses by kind of module, adding to 100 in steps of 5', () => {
    for (const code of ['CS1010', 'ACC1701', 'GEA1000']) for (const exam of [true, false]) {
      const s = guessScheme(null, code, exam);
      expect(s.reduce((a, b) => a + b.w, 0)).toBe(100);
    }
    expect(guessScheme(null, 'ACC1701', true).map((x) => x.name)).toContain('Class participation');
    expect(norm([{ name: 'a', w: 1 }, { name: 'b', w: 2 }])).toEqual([{ name: 'a', w: 35 }, { name: 'b', w: 65 }]);
  });
  it('takes class sizes from lectures, else the biggest lesson type', () => {
    const info = semInfo({ semesterData: [
      { semester: 1, examDate: 'd', timetable: [{ lessonType: 'Lecture', classNo: '1', size: 300 }, { lessonType: 'Tutorial', classNo: 'T1', size: 20 }] },
      { semester: 2, timetable: [{ lessonType: 'Laboratory', classNo: 'L1', size: 15 }, { lessonType: 'Laboratory', classNo: 'L2', size: 18 }] },
    ] });
    expect(info).toEqual([{ sem: 1, n: 300, exam: true }, { sem: 2, n: 33, exam: false }]);
    expect(cohortOf({ cohort: '', semInfo: info, sem: 2 })).toBe(33);
    expect(cohortOf({ cohort: 80, semInfo: info, sem: 2 })).toBe(80);
  });
  it('builds CS/CU modules and custom units', () => {
    expect(buildModule('X1', { gradingBasisDescription: 'Completed Satisfactory' }, { ay: '2025-2026', sem: 1 }, null).mode).toBe('cscu');
    expect(buildModule('X1', null, { ay: '2025-2026', sem: 1 }, { title: 'Mine', units: '6' })).toMatchObject({ title: 'Mine', units: 6, suEligible: null });
  });
});

describe('the model', () => {
  it('predicts nothing before a score is in, then a grade from the scores', () => {
    expect(modGrade(mod(), 0.5)).toEqual({ g: null, src: 'none' });
    const top = mod({ assess: [{ id: 'a', name: 'Midterm', w: 40, s: 95, max: 100, mean: 60, sd: '' }, { id: 'b', name: 'Final exam', w: 60, s: '', max: 100, mean: 60, sd: '' }] });
    const st = stats(top, 0.5)!;
    expect(st.anyDone).toBe(true);
    expect(st.M).toBeCloseTo(60, 9);
    expect(st.mu).toBeGreaterThan(st.M);
    expect(st.probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(['A+', 'A', 'A-']).toContain(st.g);
    expect(st.need(0)).not.toBeNull();
    expect(modGrade(mod({ actual: 'B+' }), 0.5)).toEqual({ g: 'B+', gp: 4, src: 'set' });
    expect(modGrade(mod({ mode: 'cscu' }), 0.5)).toEqual({ kind: 'cscu' });
  });
  it('has no prediction without weighted assessments', () => {
    expect(stats(mod({ assess: [] }), 0.5)).toBeNull();
  });
});

describe('S/U', () => {
  it('blocks CS/CU, ineligible and Level 3000+ modules', () => {
    expect(suBlock(mod({ mode: 'cscu' }))).toMatch(/CS\/CU/);
    expect(suBlock(mod({ suEligible: false }))).toBe('not S/U-eligible');
    expect(suBlock(mod({ code: 'CS3230' }))).toBe('Level 3000 can’t be S/U’d');
    expect(suBlock(mod({ code: 'CS3230', suEligible: true }))).toBe('');
  });
  it(`allows ${SU_Y1} units in Year 1 and carries up to 12 over`, () => {
    const mods = Array.from({ length: 9 }, (_, i) => mod({ id: `y1-${i}`, code: `GE100${i}`, su: true, ay: '2025-2026' }));
    const later = mod({ id: 'y2', code: 'GE2000', su: true, ay: '2026-2027' });
    const r = suCheck({ mods: [...mods, later], matric: '2025-2026', suPlan: {} }, '2025-2026');
    expect(r.y1).toBe(32);
    expect(r.flags['y1-8']).toBe('over the 32-unit limit');
    expect(r.flags.y2).toBe('no S/U units left after Y1');
    const r2 = suCheck({ mods: [mods[0], later], matric: '2025-2026', suPlan: { 1: '4' } }, '2025-2026');
    expect(r2.valid.has('y2')).toBe(true);
    expect(r2.rows[0]).toEqual({ y: 1, mods: 4, plan: 4, left: 24, carry: 12 });
  });
});

describe('GPA and AU', () => {
  it('leaves S/U\'d modules out of the GPA unless asked for the GPA before S/U', () => {
    const a = mod({ id: 'a', code: 'A1000', actual: 'A' }), b = mod({ id: 'b', code: 'B1000', actual: 'C', su: true });
    expect(gpaOf([a, b], false, ctx(['b']))).toEqual({ v: 5, u: 4, su: 4 });
    expect(gpaOf([a, b], true, ctx(['b']))).toEqual({ v: 3.5, u: 8, su: 0 });
  });
  it('counts units up to a term, none for F, U or CU', () => {
    const mods = [mod({ id: 'a', actual: 'A' }), mod({ id: 'f', actual: 'F' }), mod({ id: 'l', actual: 'A', ay: '2026-2027' })];
    expect(auThrough(mods, '2025-2026', 2, ctx())).toEqual({ au: 4, su: 0 });
    expect(cgpaThrough(mods, '2026-2027', 1, false, ctx()).v).toBeCloseTo(10 / 3, 9);
  });
});

describe('state and sync', () => {
  let disk: Map<string, string>;
  beforeEach(() => {
    disk = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); },
      removeItem: (k: string) => { disk.delete(k); }, key: (i: number) => [...disk.keys()][i] ?? null, get length() { return disk.size; },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fills in what older saves lack', () => {
    const S = loadState({ mods: [{ code: 'CS1010', ay: '', sem: '' }], ay: '2024-2025', sem: 2, view: 'CS1010' }, { ay: '2026-2027', sem: 1 });
    expect(S.term).toEqual({ ay: '2024-2025', sem: 2 });
    expect(S.mods[0]).toMatchObject({ ay: '2024-2025', sem: 2, suEligible: null });
    expect(S.view).toBe(S.mods[0].id);
    expect(S.matric).toBe('2026-2027');
    expect('ay' in S).toBe(false);
  });

  it('takes in a module the planner added, and publishes its own', () => {
    disk.set('moderated.modules', JSON.stringify({ MA1521: { code: 'MA1521', title: 'Calculus', units: 4, year: 1, sem: 2 } }));
    const S = loadState(null, { ay: '2025-2026', sem: 1 });
    S.matric = '2025-2026';
    S.mods.push(mod({ id: 'x', code: 'CS1010', ay: '2025-2026', sem: 1 }));
    expect(syncModules(S)).toBe(true);
    expect(S.mods.find((m) => m.code === 'MA1521')).toMatchObject({ ay: '2025-2026', sem: 2, pending: true, title: 'Calculus' });
    expect(Object.keys(JSON.parse(disk.get('moderated.modules')!)).sort()).toEqual(['CS1010', 'MA1521']);
  });
});
