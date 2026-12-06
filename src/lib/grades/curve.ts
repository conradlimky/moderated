/** The grade curve the Grade Predictor assumes, and the normal-distribution maths it needs.
 * Ported as-is from legacy/grade-predictor/moderated.html. */

export interface Grade { g: string; gp: number; p: number; cum: number }

/** Grades best first, with the share of a class each one usually gets (p, in %). */
export const GRADES: Grade[] = ([
  { g: 'A+', gp: 5, p: 8.33 }, { g: 'A', gp: 5, p: 8.33 }, { g: 'A-', gp: 4.5, p: 8.33 },
  { g: 'B+', gp: 4, p: 13.33 }, { g: 'B', gp: 3.5, p: 13.33 }, { g: 'B-', gp: 3, p: 13.33 },
  { g: 'C+', gp: 2.5, p: 15 }, { g: 'C', gp: 2, p: 15 }, { g: 'D+', gp: 1.5, p: 1.33 }, { g: 'D', gp: 1, p: 1.33 }, { g: 'F', gp: 0, p: 1.33 },
] as Omit<Grade, 'cum'>[]).map((g) => ({ ...g, cum: 0 }));
export const NG = GRADES.length, LAST = NG - 1, PASS = NG - 2; // PASS = index of D, the lowest passing grade
const PTOT = GRADES.reduce((a, b) => a + b.p, 0);
{ let acc = 0; GRADES.forEach((g) => { acc += g.p / PTOT; g.cum = acc; }); }
export const CURVE_MEAN = GRADES.reduce((a, b) => a + b.gp * b.p / PTOT, 0);
export const GP: Record<string, number> = Object.fromEntries(GRADES.map((g) => [g.g, g.gp]));
/** Grades that count as Satisfactory under S/U. */
export const S_OK = new Set(['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D+', 'D']);

/** Abramowitz–Stegun 7.1.26. */
export const erf = (x: number) => {
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
};
export const Phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
export const phi = (z: number) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
/** Acklam's inverse normal CDF. */
export const PhiInv = (p: number) => {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
    d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], pl = 0.02425;
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p <= 1 - pl) { const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
};
/** z-score cut-offs between grades: ZC[i] is the lowest z that still earns GRADES[i]. */
export const ZC = GRADES.slice(0, LAST).map((g) => PhiInv(1 - g.cum));
