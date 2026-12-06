import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syncModules } from './sync';
import { syncHome } from './state';
import { buildModule } from './scheme';
import type { GradesState } from './types';

const state = (matric: string, mods: { code: string; ay: string; sem: number; units: string }[]): GradesState => ({
  prior: { gpa: '', units: '' }, view: 'home', disp: 'raw', preSU: false, rho: 0.5, term: { ay: matric, sem: 1 }, matric, suPlan: {},
  mods: mods.map((m) => buildModule(m.code, null, { ay: m.ay, sem: m.sem }, { title: m.code, units: m.units })),
} as GradesState);

describe('the Calculator and the shared module list', () => {
  let disk: Map<string, string>;
  beforeEach(() => {
    disk = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, String(v)); },
      removeItem: (k: string) => { disk.delete(k); }, key: (i: number) => [...disk.keys()][i] ?? null, get length() { return disk.size; },
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const ledger = () => JSON.parse(disk.get('moderated.modules') ?? '{}') as Record<string, { units: number; year: number; sem: number }>;

  it('keeps every module when the matriculation year moves later', () => {
    const S = state('2025-2026', [{ code: 'CS1010', ay: '2025-2026', sem: 1, units: '4' }]);
    syncModules(S);
    expect(ledger().CS1010).toMatchObject({ year: 1, sem: 1 });
    disk.set('moderated.profile', JSON.stringify({ matric: '2026-2027' }));
    expect(syncHome(S)).toBe(true);
    syncModules(S);
    // still in the list (as year 1), and still in the Calculator
    expect(ledger().CS1010).toMatchObject({ year: 1, sem: 1 });
    expect(S.mods.map((m) => m.code)).toEqual(['CS1010']);
  });

  it('carries an AU change each way', () => {
    const S = state('2025-2026', [{ code: 'CS1010', ay: '2025-2026', sem: 1, units: '4' }]);
    syncModules(S);
    // the planner changed it to 8 AU
    disk.set('moderated.modules', JSON.stringify({ CS1010: { code: 'CS1010', title: 'CS1010', units: 8, year: 1, sem: 1 } }));
    expect(syncModules(S)).toBe(true);
    expect(S.mods[0].units).toBe(8);
    expect(S.mods[0].ay).toBe('2025-2026');
    // the Calculator changes it to 6 AU
    S.mods[0].units = 6;
    syncModules(S);
    expect(ledger().CS1010.units).toBe(6);
  });
});
