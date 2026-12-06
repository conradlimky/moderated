/** The prediction model of the Grade Predictor (legacy moderated.html, as-is).
 *
 * Each assessment's score is normal around the class mean with its SD; assessments are equally
 * correlated (ρ). Scores already in condition the rest. The class total is normal too, and the
 * grade cut-offs sit where the usual grade shares (curve.ts) put them on it; with a known cohort
 * size each cut-off carries a sampling error. */
import { GP, GRADES, LAST, PASS, Phi, ZC, phi } from './curve';
import { cohortOf, defs } from './scheme';
import type { Assessment, GradeMod } from './types';
import { isNum, r1 } from './util';

export const maxOf = (a: Assessment) => (isNum(a.max) && +a.max! > 0 ? +a.max! : 100);
/** The class mean of an assessment in its own marks: as entered, else the usual one for its name. */
export const meanOf = (a: Assessment) => (isNum(a.mean) ? +a.mean! : r1((a._m ?? defs(a.name).mean) * maxOf(a) / 100));

export interface Remaining { a: Assessment; mx: number; w: number; mean: number }
export interface Stats {
  W: number; k: number; anyDone: boolean; allDone: boolean;
  /** class mean, SD of the class total, your expected total and its SD, your marks so far (all in %) */
  M: number; sig: number; mu: number; sd: number; E: number; WC: number; WR: number;
  soFar: number | null; classSoFar: number | null; zSoFar: number | null;
  cut: number[]; se: number[]; probs: number[]; z: number; gi: number; g: string; top: number; n: number | null;
  rank: number | null; dkw: number | null; zLo: number; zHi: number;
  rem: Remaining[];
  /** the % needed on what's left to reach grade i (null when nothing is left) */
  need: (i: number) => number | null;
}

export const stats = (m: GradeMod, rho: number): Stats | null => {
  const A = m.assess.filter((a) => isNum(a.w) && +a.w! > 0);
  if (!A.length) return null;
  let W = 0, WC = 0, WR = 0, E = 0, MC = 0, MR = 0, sC = 0, sC2 = 0, sR = 0, sR2 = 0;
  const rem: Remaining[] = [];
  for (const a of A) {
    const w = +a.w!, mx = maxOf(a);
    const mean = meanOf(a) / mx, sd = (isNum(a.sd) ? +a.sd! : (m.sd * mx / 100)) / mx, sig = w * sd;
    W += w;
    if (isNum(a.s)) { WC += w; E += w * (+a.s!) / mx; MC += w * mean; sC += sig; sC2 += sig * sig; }
    else { WR += w; MR += w * mean; sR += sig; sR2 += sig * sig; rem.push({ a, mx, w, mean }); }
  }
  // equal-correlation model: Var = (1-ρ)Σσ² + ρ(Σσ)²
  const v = (s: number, s2: number) => (1 - rho) * s2 + rho * s * s;
  const VC = v(sC, sC2), VR = v(sR, sR2), cov = rho * sC * sR;
  const M = MC + MR, sigT = Math.max(1e-9, Math.sqrt(v(sC + sR, sC2 + sR2)));
  let muT = E + MR, varT = VR;
  if (WC > 0 && VC > 0) { muT += cov / VC * (E - MC); varT = Math.max(0, VR - cov * cov / VC); }
  const k = 100 / W;
  const n = cohortOf(m);
  const sM = M * k, sS = sigT * k, sMu = muT * k, sSd = Math.sqrt(varT) * k, sE = E * k, sWR = WR * k, sWC = WC * k;
  const cut = ZC.map((z) => sM + z * sS);
  const se = ZC.map((z, i) => { if (!n) return 0; const q = GRADES[i].cum; return Math.sqrt(q * (1 - q) / n) / phi(z) * sS; });
  const pGE = cut.map((ct, i) => { const sd = Math.sqrt(sSd * sSd + se[i] * se[i]); return sd > 1e-9 ? Phi((sMu - ct) / sd) : (sMu >= ct ? 1 : 0); });
  const probs = GRADES.map((_, i) => Math.max(0, i === 0 ? pGE[0] : i === LAST ? 1 - pGE[PASS] : pGE[i] - pGE[i - 1]));
  const z = (sMu - sM) / sS;
  let gi = ZC.findIndex((zc) => z >= zc);
  if (gi < 0) gi = LAST;
  const top = 1 - Phi(z);
  return {
    W, k, anyDone: WC > 0, allDone: WR === 0, M: sM, sig: sS, mu: sMu, sd: sSd, E: sE, WC: sWC, WR: sWR,
    soFar: WC > 0 ? E / WC * 100 : null, classSoFar: WC > 0 ? MC / WC * 100 : null,
    zSoFar: WC > 0 && VC > 0 ? (E - MC) / Math.sqrt(VC) : null,
    cut, se, probs, z, gi, g: GRADES[gi].g, top, n,
    rank: n ? Math.min(n, Math.max(1, Math.ceil(top * n))) : null,
    dkw: n ? Math.sqrt(Math.log(40) / (2 * n)) : null,
    zLo: (sMu - sSd - sM) / sS, zHi: (sMu + sSd - sM) / sS,
    rem, need: (i) => (sWR > 0 ? (cut[i] - sE) / sWR * 100 : null),
  };
};

export type ModGrade = { kind: 'cscu' } | { kind?: undefined; g: string | null; gp?: number; src: 'set' | 'predicted' | 'none' };
/** A mod's grade: the one released, else the predicted one once a score is in, else none.
 * CS/CU mods have no grade point. */
export const modGrade = (m: GradeMod, rho: number): ModGrade => {
  if (m.mode === 'cscu') return { kind: 'cscu' };
  if (m.actual) return { g: m.actual, gp: GP[m.actual], src: 'set' };
  const st = stats(m, rho);
  if (!st || !st.anyDone) return { g: null, src: 'none' };
  return { g: st.g, gp: GP[st.g], src: 'predicted' };
};
