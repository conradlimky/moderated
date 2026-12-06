/** GPA and Academic Units (legacy moderated.html, as-is). */
import { modGrade } from './stats';
import { termKey } from './terms';
import type { GradeMod } from './types';

/** What a grade depends on beyond the mod: the correlation ρ and which S/U choices stand. */
export interface GradeCtx { rho: number; valid: Set<string> }

/** GPA over mods with a grade (released or predicted). S/U'd mods leave it, unless `preSU`. */
export const gpaOf = (mods: GradeMod[], preSU: boolean, ctx: GradeCtx) => {
  let pts = 0, u = 0, su = 0;
  for (const m of mods) {
    const g = modGrade(m, ctx.rho);
    if (g.kind === 'cscu' || !g.g) continue;
    if (m.su && ctx.valid.has(m.id) && !preSU) { su += +m.units; continue; }
    pts += g.gp! * m.units; u += +m.units;
  }
  return { v: u ? pts / u : null, u, su };
};

/** Units taken up to a term, S/U'd ones included; F, U and CU earn none. */
export const auThrough = (mods: GradeMod[], ay: string, sem: number, ctx: GradeCtx) => {
  let au = 0, su = 0;
  for (const m of mods) {
    if (termKey(m.ay, m.sem) > termKey(ay, sem)) continue;
    const g = modGrade(m, ctx.rho);
    if (m.actual === 'F' || m.actual === 'CU' || (!g.kind && g.g === 'F')) continue;
    au += +m.units;
    if (m.su && ctx.valid.has(m.id)) su += +m.units;
  }
  return { au, su };
};

export const cgpaThrough = (mods: GradeMod[], ay: string, sem: number, preSU: boolean, ctx: GradeCtx) =>
  gpaOf(mods.filter((m) => termKey(m.ay, m.sem) <= termKey(ay, sem)), preSU, ctx);

export const termMods = (mods: GradeMod[], ay: string, sem: number) => mods.filter((m) => m.ay === ay && +m.sem === +sem);
