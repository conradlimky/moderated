/** S/U rules: 32 units in Year 1, up to 12 of them carry over (legacy moderated.html, as-is). */
import { S_OK } from './curve';
import type { GradeCtx } from './gpa';
import { modGrade } from './stats';
import { termKey, yearOf } from './terms';
import type { GradeMod, GradesState } from './types';
import { isNum } from './util';

export const SU_Y1 = 32, SU_CARRY = 12;
export const levelOf = (m: Pick<GradeMod, 'code'>) => +((m.code.match(/\d/) || ['0'])[0]);

/** Why a mod can't be S/U'd, or ''. */
export const suBlock = (m: GradeMod) => {
  if (m.mode !== 'letter') return 'CS/CU modules can’t be S/U’d';
  if (m.suEligible === true) return '';
  if (m.suEligible === false) return 'not S/U-eligible';
  if (levelOf(m) >= 3) return `Level ${levelOf(m)}000 can’t be S/U’d`;
  return '';
};

export interface SuRow { y: number; mods: number; plan: number; left: number; carry?: number }
export interface SuResult {
  valid: Set<string>; flags: Record<string, string>; notes: Record<string, string>;
  y1: number; later: number; carry: number; rows: SuRow[]; planned: number; now: number;
}

/** Which S/U choices stand, in term order, and the year-by-year allowance with the units the
 * student plans to S/U later. */
export const suCheck = (S: Pick<GradesState, 'mods' | 'matric' | 'suPlan'>, nowAy: string): SuResult => {
  const sus = S.mods.filter((m) => m.su).sort((a, b) => termKey(a.ay, a.sem) - termKey(b.ay, b.sem));
  const valid = new Set<string>(), flags: Record<string, string> = {}, notes: Record<string, string> = {};
  const yr = (ay: string) => yearOf(ay, S.matric);
  let y1All = 0;
  sus.forEach((m) => { if (!suBlock(m) && yr(m.ay) === 1) y1All += +m.units; });
  const carry = Math.min(SU_CARRY, Math.max(0, SU_Y1 - y1All));
  let y1 = 0, later = 0;
  for (const m of sus) {
    const b = suBlock(m), y = yr(m.ay), u = +m.units;
    if (b) { flags[m.id] = b; continue; }
    if (y < 1) { flags[m.id] = 'before your matriculation year'; continue; }
    if (y === 1) { if (y1 + u > SU_Y1) { flags[m.id] = `over the ${SU_Y1}-unit limit`; continue; } y1 += u; }
    else { if (later + u > carry) { flags[m.id] = carry ? `only ${carry} units carry over past Y1` : 'no S/U units left after Y1'; continue; } later += u; }
    valid.add(m.id);
    if (levelOf(m) === 2 && m.suEligible == null) notes[m.id] = 'Level 2000: only if it has no NUS prerequisites';
  }
  // planner: units S/U'd on mods per year, plus units the student plans to S/U later
  const byYear: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  sus.forEach((m) => { if (valid.has(m.id)) { const y = Math.min(4, Math.max(1, yr(m.ay))); byYear[y] += +m.units; } });
  const plan = (y: number) => (isNum(S.suPlan[y]) ? Math.max(0, +S.suPlan[y]!) : 0);
  const y1Total = byYear[1] + plan(1);
  const pCarry = Math.min(SU_CARRY, Math.max(0, SU_Y1 - y1Total));
  const rows: SuRow[] = [];
  let pool = pCarry;
  for (let y = 1; y <= 4; y++) {
    if (y === 1) rows.push({ y, mods: byYear[1], plan: plan(1), left: SU_Y1 - y1Total, carry: pCarry });
    else { pool -= byYear[y] + plan(y); rows.push({ y, mods: byYear[y], plan: plan(y), left: pool }); }
  }
  const planned = [1, 2, 3, 4].reduce((a, y) => a + plan(y), 0);
  return { valid, flags, notes, y1, later, carry: pCarry, rows, planned, now: Math.max(1, yr(nowAy)) };
};

export const isSU = (m: GradeMod, ctx: GradeCtx) => !!m.su && ctx.valid.has(m.id);

export interface SuWarning { cls: 'bad' | 'warn'; text: string; title: string }
/** Short warnings shown beside a mod's S/U switch. `base` is the cGPA before any S/U. */
export const suWarn = (m: GradeMod, su: SuResult, base: number | null, rho: number): SuWarning[] => {
  if (!m.su || m.mode !== 'letter') return [];
  const f = su.flags[m.id], w: [SuWarning['cls'], string][] = [];
  if (f) {
    if (m.suEligible === false) w.push(['bad', 'Ineligible']);
    else if (/^Level/.test(f)) w.push(['bad', 'Ineligible (Level 3000+)']);
    else if (/limit/.test(f)) w.push(['bad', 'Over S/U limit']);
    else if (/carry|left after/.test(f)) w.push(['bad', 'Over carry-over']);
    else if (/matric/.test(f)) w.push(['bad', 'Before matriculation']);
    else w.push(['bad', 'Not allowed']);
  } else {
    if (su.notes[m.id]) w.push(['warn', 'Check prerequisites']);
    const g = modGrade(m, rho);
    if (!g.kind && g.g && base != null && g.gp! > base + 1e-9) w.push(['warn', 'Lowers cGPA']);
    if (!g.kind && g.g === 'F') w.push(['warn', 'U: no units']);
  }
  return w.map(([cls, t]) => ({ cls, text: t, title: f || su.notes[m.id] || t }));
};

/** S or U for a grade. */
export const suLetter = (g: string) => (S_OK.has(g) ? 'S' : 'U');

