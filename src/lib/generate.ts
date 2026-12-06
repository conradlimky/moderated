/**
 * Sample plan generator. Builds a plan from the requirements alone, so any degree, college,
 * double degree or pathway combination gets one; nothing is stored per combination.
 *
 *  1. Choose courses. Every requirement row is filled with the fewest units: a course already
 *     chosen that also clears the row is reused (BT1101 for Data Literacy and Reasoning with
 *     Data, MA2001 for both degrees of CS + Mathematics); otherwise the cheapest course,
 *     preferring the degree's recommended picks. Buckets defined by units rather than rows
 *     (Breadth & Depth, programme electives) are topped up the same way.
 *  2. Unrestricted electives make up whatever the degree total still needs (none in a
 *     double degree, where both degrees cover the total).
 *  3. Schedule. Courses with a recommended term go there; the rest go to the earliest
 *     semester their level allows with room (20 units a semester), and unrestricted
 *     electives fill the remaining room from the back.
 */
import type { DefaultPlanEntry, Major, RequirementRule, SecondaryProgramme } from '@shared/types';
import { matchesFulfiller, courseBase, courseLevel } from './studyPlan';
import { partOfRule, partsOf } from './parts';
import { coversRow, doubleCountCap } from './requirementAllocation';
import { plannedPrereqs, prereqViolations } from './prereqs';
import { RULES } from './rules';

const LOAD = RULES.semesterLoad;

export type Term = [number, number];
export interface PlanContext {
  /** preferred picks, most preferred first (degree, then college, then university GE picks) */
  recommended: string[];
  /** the degree's recommended terms: courses go exactly there */
  terms: Record<string, Term | Term[]>;
  /** a college's recommended terms: used when the semester has room, else the nearest one that does;
   * a course read over several terms (NEP3002) lists each */
  softTerms?: Record<string, Term | Term[]>;
  units: (code: string) => number;
  /** every code the data knows, for rows written as patterns (GEC*, NHS*) */
  known: string[];
  /** courses already waived (MA1301, IS2101): they clear rows without units */
  waived?: string[];
  /** the second degree of a double degree */
  secondaries?: SecondaryProgramme[];
  /** units of unrestricted electives; by default whatever the degree total still needs */
  ueUnits?: number;
  /** told about a course the plan waives because its stand-in is waived */
  onWaive?: (code: string, categoryId: string) => void;
  /** units already credited (polytechnic APCs): fewer unrestricted electives */
  credited?: number;
  /** semesters (Y1S1 … Y4S2) and the load to aim for */
  years?: number;
  load?: number;
  /** pick modules that count for the most requirements, so fewer are needed */
  share?: boolean;
  /** electives go to the earlier years, so the final year is lighter */
  lightFinal?: boolean;
  /** a semester kept lighter ("3.1": Y3S1), for an internship or exchange */
  lightTerm?: string;
}

/** The student's criteria for Generate Plan (saved under PLAN_GOALS_KEY). */
export interface PlanGoals { load?: number; share?: boolean; lightFinal?: boolean; lightTerm?: string }
export const PLAN_GOALS_KEY = 'moderated.planGoals';
/** Only the criteria a plan can use, each within its limits. */
export const goalsOf = (raw: unknown): PlanGoals => {
  const g = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const load = typeof g.load === 'number' && Number.isFinite(g.load) ? Math.round(Math.min(LOAD.max, Math.max(LOAD.underload - 6, g.load))) : undefined;
  const lightTerm = typeof g.lightTerm === 'string' && /^[1-6]\.[12]$/.test(g.lightTerm) ? g.lightTerm : undefined;
  return { ...(load !== undefined ? { load } : {}), ...(g.share === true ? { share: true } : {}), ...(g.lightFinal === true ? { lightFinal: true } : {}), ...(lightTerm ? { lightTerm } : {}) };
};

const UE = 'unrestricted-electives';
const RULES_UNITS = 4;
const ueCode = (n: number) => `UE${String(n).padStart(4, '0')}`;

interface Row { rule: RequirementRule; categoryId: string; need: number; byUnits: boolean }

/** A plan that can't keep every semester within the limit in its years (a double degree, a heavy
 * second major or minor) gets another year, up to six: NUS extends candidature the same way. */
export const generatePlan = (major: Major, ctx: PlanContext): DefaultPlanEntry[] => {
  for (let years = ctx.years ?? 4; ; years++) {
    const plan = generateIn(major, { ...ctx, years });
    if (years >= MAX_YEARS) return plan;
    const load = new Map<string, number>();
    for (const e of plan) load.set(`${e.year}.${e.sem}`, (load.get(`${e.year}.${e.sem}`) ?? 0) + ctx.units(e.moduleCode));
    const over = [...load.entries()].some(([t, u]) => u > (t === '1.1' ? LOAD.firstSemesterMax : LOAD.max));
    // (a prerequisite the plan holds but couldn't place earlier is room, not data, missing)
    const planned = new Set(plan.map((e) => courseBase(e.moduleCode)));
    const late = prereqViolations(plan, ctx.waived).some(([code]) => plannedPrereqs(code, planned).length);
    if (!over && !late) return plan;
  }
};
const MAX_YEARS = 6;

const generateIn = (major: Major, ctx: PlanContext & { years: number }): DefaultPlanEntry[] => {
  const years = ctx.years, cap = ctx.load ?? LOAD.normal;
  const rank = new Map<string, number>();
  ctx.recommended.forEach((c, i) => { if (!rank.has(c)) rank.set(c, i); }); // the first (most specific) list wins
  const chosen = new Map<string, string>(); // code → bucket
  const waived = new Set((ctx.waived ?? []).map(courseBase));
  // every add-on programme (a second degree, second major or minor) is a set of parts, each a card
  const programmes = ctx.secondaries ?? [];
  const ddp = programmes.find((p) => p.kind === 'double-degree');
  const partOwner = new Map(programmes.flatMap((p) => partsOf(p).map((part) => [part.id, p] as const)));
  const programmeOf = (cat: string | undefined) => (cat ? partOwner.get(cat) ?? null : null);

  const rows: Row[] = [
    ...major.requirements.filter((r) => r.categoryId && r.fulfilledBy.length)
      .map((r) => ({ rule: r, categoryId: r.categoryId!, need: r.minUnits ?? r.count ?? 1, byUnits: Boolean(r.minUnits) })),
    ...programmes.flatMap((p) => p.requirements.filter((r) => r.fulfilledBy.length)
      .map((r) => ({ rule: r, categoryId: partOfRule(p, r), need: r.minUnits ?? r.count ?? 1, byUnits: Boolean(r.minUnits) }))),
  ];
  const fits = (code: string, r: RequirementRule) =>
    (r.fulfilledBy.some((f) => matchesFulfiller(code, f)) || (r.altGroups ?? []).flat().includes(code))
    && !(r.excludedCodes ?? []).some((p) => matchesFulfiller(code, p));
  const homeRow = (row: Row) => !programmeOf(row.categoryId);
  // a course may count for two programmes if each allows it (a double degree lists the courses that may)
  const mayCross = (code: string, ...ps: (SecondaryProgramme | null)[]) =>
    ps.every((p) => !p?.doubleCountCodes || p.doubleCountCodes.some((c) => courseBase(c) === courseBase(code)));
  // units a programme already counts from courses filed elsewhere: at most its double-count cap
  const sharedIn = (p: SecondaryProgramme) => [...usedBy].filter(([code, list]) => list.some((r) => programmeOf(r.categoryId) === p)
    && programmeOf(chosen.get(code)) !== p).reduce((n, [code]) => n + ctx.units(code), 0);
  const usable = (code: string, row: Row, owner?: string) => {
    if (!owner || owner === row.categoryId) return true;
    const a = programmeOf(row.categoryId), b = programmeOf(owner);
    if (a !== b) {
      if (!mayCross(code, a, b)) return false;
      // a programme counting a course filed elsewhere uses its sharing allowance
      if (a && !(usedBy.get(code) ?? []).some((r) => programmeOf(r.categoryId) === a)) return sharedIn(a) + ctx.units(code) <= doubleCountCap(a);
      return true;
    }
    // within one programme a course counts in one bucket, unless a row names it to count again
    // (BT1101 for Reasoning with Data, DSE1101 for Data Literacy); a units bucket never borrows
    return !row.byUnits && row.rule.fulfilledBy.includes(code);
  };
  // which rows each course already counts for: rows sharing an allocation group (MA Level-2000+ and
  // Level-3000+) can't both use one course; the degree's other rows may overlap (DSE4288 is the
  // capstone and a DSE elective)
  const usedBy = new Map<string, Row[]>();
  const free = (code: string, row: Row) => {
    const others = (usedBy.get(code) ?? []).filter((r) => r !== row);
    if (row.rule.allocationGroup && others.some((r) => r.rule.allocationGroup === row.rule.allocationGroup)) return false;
    // an add-on programme's rows each need their own course unless one row includes the other ("40 units
    // of EC courses" includes EC3101), and two add-on programmes don't share one
    const mine = programmeOf(row.categoryId);
    if (mine && others.some((r) => programmeOf(r.categoryId) !== null && (programmeOf(r.categoryId) !== mine
      || !(coversRow(row.rule.fulfilledBy, r.rule.fulfilledBy) || coversRow(r.rule.fulfilledBy, row.rule.fulfilledBy))))) return false;
    return true;
  };
  const claim = (code: string, row: Row) => { const l = usedBy.get(code) ?? []; if (!l.includes(row)) usedBy.set(code, [...l, row]); };
  const progress = (row: Row) => {
    const hits = [...chosen].filter(([code, owner]) => fits(code, row.rule) && usable(code, row, owner) && free(code, row)).map(([code]) => code);
    hits.forEach((code) => {
      claim(code, row);
      // a course the degree and an add-on programme both count (MA2001 in CS + Mathematics, CS1231S
      // for a Mathematics second major) is filed under the degree; the programme counts it from its rows
      if (homeRow(row) && programmeOf(chosen.get(code))) chosen.set(code, row.categoryId);
    });
    const wv = [...waived].filter((code) => fits(code, row.rule));
    return row.byUnits ? [...hits, ...wv].reduce((n, c) => n + ctx.units(c), 0) : hits.length + wv.length;
  };
  const intro = (c: string, row: Row) => Number(courseLevel(c) === 1000 && !literalIn(row, c) && row.rule.fulfilledBy.some((f) => /\d/.test(f) && !/^[A-Z]+1/.test(f)));
  const literalIn = (row: Row, c: string) => row.rule.fulfilledBy.includes(c);
  // how many requirements a course counts for (with share on, the most go first)
  const reachMemo = new Map<string, number>();
  const reach = (c: string) => (ctx.share ? reachMemo.get(c) ?? reachMemo.set(c, rows.filter((r) => fits(c, r.rule)).length).get(c)! : 0);
  const candidates = (row: Row, left = 4) => {
    // a units row takes whole 4-unit courses while it needs 4 or more, then the closest fit (no overshoot)
    const fit = (c: string) => { const u = ctx.units(c); return u <= left ? Math.abs(u - Math.min(4, left)) : 100 + u; };
    const literal = [...row.rule.fulfilledBy.filter((f) => !f.endsWith('*')), ...(row.rule.altGroups ?? []).flat()];
    const exact = (c: string) => Number(literal.includes(c) || row.rule.fulfilledBy.some((f) => f.endsWith('*') && c.startsWith(f.slice(0, -1))));
    const pool = new Set([...literal, ...ctx.recommended.filter((c) => fits(c, row.rule)), ...ctx.known.filter((c) => fits(c, row.rule))]);
    return [...pool].filter((c) => !chosen.has(c) && !waived.has(courseBase(c)) && fits(c, row.rule))
      // fewest units for what the row still needs: recommended first, then the cheapest, then the row's own order
      // the code the row names exactly before a variant of it (GEA1000N, not GEA1000, for Reasoning with Data)
      // (a row counted in courses takes full 4-unit courses: a 2-unit one would leave its programme short)
      .sort((a, b) => exact(b) - exact(a) || reach(b) - reach(a) || (rank.get(a) ?? 1e6) - (rank.get(b) ?? 1e6)
        || (row.byUnits ? fit(a) - fit(b) : Math.abs(ctx.units(a) - 4) - Math.abs(ctx.units(b) - 4)) || literal.indexOf(a) - literal.indexOf(b)
        // an open elective row takes courses beyond the introductory level (LSM1301 is for non-majors)
        || intro(a, row) - intro(b, row));
  };
  // programme rows before the common curriculum and the college (DSE1101 belongs to the DSE major,
  // and the common row then reuses it), and rows naming one course before open ones
  const shared = new Set([major.categories[0]?.id, major.collegeId ?? '']);
  const open = (r: Row) => Number(r.rule.fulfilledBy.some((f) => f.endsWith('*')) || r.rule.fulfilledBy.length > 1);
  // an add-on programme's rows come last: they reuse what the degree already reads, within their sharing allowance
  const addOn = (r: Row) => Number(!homeRow(r));
  const order = [...rows].sort((a, b) => addOn(a) - addOn(b) || Number(shared.has(a.categoryId)) - Number(shared.has(b.categoryId)) || open(a) - open(b));
  for (const row of order) {
    let guard = 0;
    for (let have = progress(row); have < row.need && guard++ < 40; have = progress(row)) {
      const next = candidates(row, row.need - have)[0];
      if (!next) break;
      // a first-degree course the pairing lets count here (CS4246 as a business elective) is filed
      // under the first degree's bucket; the second degree counts it from its rows
      const home = (programmeOf(row.categoryId)?.bizElectiveCodes ?? []).some((c) => courseBase(c) === courseBase(next)) ? bucketOf(major, next) : undefined;
      chosen.set(next, home ?? row.categoryId);
    }
  }
  // a first-degree row cleared only by a waived stand-in from the other degree (ES2002, cleared by
  // NTW, for CS2101) waives the row's own course too
  for (const row of rows) {
    if (!ddp || !homeRow(row)) continue;
    const own = row.rule.fulfilledBy[0];
    if ([...chosen.keys()].some((c) => fits(c, row.rule))) continue;
    if ([...waived].some((w) => fits(w, row.rule) && w !== courseBase(own)) && !waived.has(courseBase(own))) ctx.onWaive?.(own, row.categoryId);
  }
  // a part still short of its units (its rows can be met by fewer, larger courses) takes more of the
  // courses its rows accept
  for (const p of programmes) for (const part of partsOf(p)) {
    const own = rows.filter((r) => r.categoryId === part.id);
    const counted = () => [...chosen].filter(([c, owner]) => own.some((r) => fits(c, r.rule) && usable(c, r, owner))).reduce((n, [c]) => n + ctx.units(c), 0);
    const pool = [...new Set(own.flatMap((r) => candidates(r)))].filter((c) => ctx.units(c) === RULES_UNITS);
    // (the card's target: a waived course already took its units off)
    const target = major.categories.find((c) => c.id === part.id)?.mcTarget ?? part.units;
    while (counted() < target && pool.length) { const c = pool.shift()!; if (!chosen.has(c)) chosen.set(c, part.id); }
  }
  // buckets measured in units (Breadth & Depth, programme electives, a double degree's parts)
  const placedIn = (cat: string) => [...chosen].filter(([, c]) => c === cat).reduce((n, [code]) => n + ctx.units(code), 0);
  for (const cat of major.categories) {
    if (cat.id === UE || !cat.mcTarget) continue;
    // recommended picks first, then the bucket's own lists (focus areas, elective lists)
    const lists = [...(major.focusAreas ?? []).flatMap((f) => [...f.primaries, ...(f.electives ?? [])]),
      ...(major.breadthDepth?.technicalElectives?.courses ?? []), ...(major.programmeElectives?.categories.flatMap((c) => c.courses) ?? [])];
    const pool = [...new Set([...ctx.recommended, ...lists])].filter((c) => !chosen.has(c) && !waived.has(courseBase(c)) && bucketOf(major, c) === cat.id);
    while (placedIn(cat.id) < cat.mcTarget && pool.length) chosen.set(pool.shift()!, cat.id);
  }

  // schedule
  const terms: Term[] = [];
  for (let y = 1; y <= years; y++) for (const s of [1, 2]) terms.push([y, s]);
  const key = (t: Term) => `${t[0]}.${t[1]}`;
  const load = new Map(terms.map((t) => [key(t), 0]));
  const plan: DefaultPlanEntry[] = [];
  const put = (code: string, categoryId: string, t: Term, units: number) => {
    plan.push({ year: t[0], sem: t[1], moduleCode: code, categoryId });
    load.set(key(t), (load.get(key(t)) ?? 0) + units);
  };
  const index = (t: Term) => (t[0] - 1) * 2 + (t[1] - 1);
  const asList = (t: Term | Term[]) => (Array.isArray(t[0]) ? t : [t]) as Term[];
  // earliest term the course's level allows: level 1000 from Y1, 2000 from Y1S2, 3000 from Y2S2, 4000 from Y3S1
  // and never before the courses it needs: one semester after the plan's prerequisite chain (CS1010S,
  // then CS2040, then CS3230)
  const plannedBases = new Set([...chosen.keys()].map(courseBase));
  const depthMemo = new Map<string, number>();
  const depth = (code: string, seen = new Set<string>()): number => {
    const b = courseBase(code);
    if (depthMemo.has(b)) return depthMemo.get(b)!;
    if (seen.has(b)) return 0;
    seen.add(b);
    const pre = plannedPrereqs(code, plannedBases);
    const d = pre.length ? 1 + Math.max(...pre.map((p) => depth(p, seen))) : 0;
    depthMemo.set(b, d);
    return d;
  };
  const levelFrom = (code: string) => Math.max(({ 1000: 0, 2000: 1, 3000: 3, 4000: 4 } as Record<number, number>)[courseLevel(code)] ?? 0, depth(code));
  // the semester after the last placed course it needs; the semester before the first placed course
  // that needs it; how many courses follow it in a chain
  const after = (code: string) => Math.max(0, ...plan.filter((e) => plannedPrereqs(code, plannedBases).includes(courseBase(e.moduleCode))).map((e) => index([e.year, e.sem]) + 1));
  const deadline = (code: string) => Math.min(terms.length - 1, ...plan.filter((e) => plannedPrereqs(e.moduleCode, plannedBases).includes(courseBase(code))).map((e) => index([e.year, e.sem]) - 1));
  const tailMemo = new Map<string, number>();
  const tail = (code: string, seen = new Set<string>()): number => {
    const b = courseBase(code);
    if (tailMemo.has(b)) return tailMemo.get(b)!;
    if (seen.has(b)) return 0;
    seen.add(b);
    const next = [...chosen.keys()].filter((c) => plannedPrereqs(c, plannedBases).includes(b));
    const d = next.length ? 1 + Math.max(...next.map((c) => tail(c, seen))) : 0;
    tailMemo.set(b, d);
    return d;
  };
  const limitOf = (i: number) => (i === 0 ? LOAD.firstSemesterMax : LOAD.max);
  const college = major.collegeId ?? '';
  const isSecond = (cat: string) => programmeOf(cat)?.kind === 'double-degree';
  const hard = (code: string) => ctx.terms[code] ?? ctx.terms[courseBase(code)];
  const soft = (code: string) => ctx.softTerms?.[code] ?? ctx.softTerms?.[courseBase(code)];
  // Y1S1 never goes above its limit (26 units)
  const Y1S1_MAX = LOAD.firstSemesterMax;
  const total = [...chosen].reduce((n, [code]) => n + ctx.units(code) * (soft(code) && asList(soft(code)!).length > 1 ? asList(soft(code)!).length : 1), 0);
  // the usual load, or more when the programme is larger than eight such semesters (a double degree, a
  // college on top of a large major): then the units are spread evenly
  const perTerm = Math.max(cap, Math.ceil(total / terms.length));
  const room = (t: Term, extra = 0) => Math.min(index(t) === 0 ? Y1S1_MAX : Infinity, perTerm + extra) - (load.get(key(t)) ?? 0);

  // 1. courses read over several terms (NEP3002) keep their spread
  const spread = [...chosen].filter(([code]) => soft(code) && asList(soft(code)!).length > 1);
  for (const [code, cat] of spread) for (const t of asList(soft(code)!)) put(code, cat, t, ctx.units(code));
  // 2. college courses are read early: two a semester from Y1S1 until they are done
  const collegeCodes = [...chosen].filter(([code, cat]) => cat === college && !spread.some(([c]) => c === code))
    .map(([code]) => code).sort((a, b) => (rank.get(a) ?? 1e6) - (rank.get(b) ?? 1e6));
  const placeCollege = () => {
    let ti = 0;
    for (const code of collegeCodes) {
      const units = ctx.units(code);
      while (ti < terms.length && (plan.filter((e) => e.categoryId === college && e.year === terms[ti][0] && e.sem === terms[ti][1] && !spread.some(([c]) => c === e.moduleCode)).length >= 2
        || room(terms[ti], 4) < units)) ti++;
      put(code, college, terms[Math.min(ti, terms.length - 1)], units);
    }
  };

  if (!ddp) {
    // 3. a single degree: its own courses go to their recommended terms, then the college's
    //    courses take the earliest room (two a semester), then everything else
    const rest: string[] = [];
    // (common-curriculum courses are flexible: they give way to the college's courses)
    const common = major.categories[0]?.id;
    for (const [code, cat] of [...chosen].filter(([code]) => !spread.some(([c]) => c === code) && !collegeCodes.includes(code))) {
      const t = cat === common ? undefined : hard(code);
      if (t) for (const term of asList(t)) put(code, cat, term, ctx.units(code));
      else rest.push(code);
    }
    placeCollege();
    // 4. everything else: the earliest semester its level allows with room
    rest.sort((a, b) => levelFrom(a) - levelFrom(b) || (rank.get(a) ?? 1e6) - (rank.get(b) ?? 1e6));
    for (const code of rest) {
      const units = ctx.units(code);
      const from = Math.min(Math.max(levelFrom(code), after(code)), terms.length - 1);
      // before any course already placed that needs it (CS1010S before a Y1S2 CS2040), and early
      // enough for the chain of courses that follow it (a performance major's eight studio courses)
      const by = Math.min(deadline(code), terms.length - 1 - tail(code));
      const within = terms.slice(from, Math.max(from, by) + 1);
      const slot = within.find((t) => room(t) >= units)
        ?? (by >= from ? within.find((t) => (load.get(key(t)) ?? 0) + units <= limitOf(index(t))) : undefined)
        ?? terms.slice(from).find((t) => room(t) >= units)
        ?? terms.slice(from).reduce((a, b) => ((load.get(key(a)) ?? 0) <= (load.get(key(b)) ?? 0) ? a : b));
      put(code, chosen.get(code)!, slot, units);
    }
  } else {
    placeCollege();
    const placed = new Set(plan.map((e) => e.moduleCode));
    const remaining = [...chosen].filter(([code]) => !placed.has(code));
    // 3. a double degree: each degree keeps its own order (recommended term, else level), and the two
    //    advance together, the one further behind taking the next free place in each semester
    // order by recommended term; a course may start as early as its level allows, since each degree
    // is stretched over the same eight semesters and mostly runs later than its single-degree plan
    const when = (code: string) => { const t = hard(code); return t ? index(asList(t)[0]) : levelFrom(code); };
    const streams = [false, true].map((second) => remaining.filter(([, cat]) => isSecond(cat) === second)
      .map(([code, cat]) => ({ code, cat, units: ctx.units(code), order: when(code), from: Math.min(when(code), levelFrom(code)) }))
      .sort((a, b) => a.order - b.order || (rank.get(a.code) ?? 1e6) - (rank.get(b.code) ?? 1e6)));
    const size = streams.map((st) => st.reduce((n, c) => n + c.units, 0) || 1);
    const done = [0, 0];
    for (const t of terms) {
      // spread what is left evenly over the semesters left (a course may take a semester up to 2 over)
      const left = streams.flat().reduce((n, c) => n + c.units, 0) + terms.filter((x) => index(x) >= index(t)).reduce((n, x) => n + (load.get(key(x)) ?? 0), 0);
      const target = Math.ceil(left / (terms.length - index(t))) + 2;
      const fits = (units: number) => (load.get(key(t)) ?? 0) + units <= Math.min(target, index(t) === 0 ? Y1S1_MAX : Infinity);
      // first, courses that can't wait: a placed course needs them next semester, or the chain of
      // courses after them needs every semester left
      for (const st of streams) {
        for (const c of [...st]) {
          const due = index(t) >= Math.min(deadline(c.code), terms.length - 1 - tail(c.code));
          if (due && c.from <= index(t) && after(c.code) <= index(t) && (load.get(key(t)) ?? 0) + c.units <= limitOf(index(t))) {
            st.splice(st.indexOf(c), 1);
            put(c.code, c.cat, t, c.units);
            done[streams.indexOf(st)] += c.units;
          }
        }
      }
      let last = -1;
      for (;;) {
        // the degrees take turns within a semester, the one proportionally further behind first;
        // a course waits for its earliest term
        const order = [0, 1].sort((a, b) => (a === last ? 1 : 0) - (b === last ? 1 : 0) || done[a] / size[a] - done[b] / size[b]);
        // the next course in a degree's order, or one of the two after it when the next doesn't fit
        // this semester (a 12-unit attachment shouldn't hold the whole degree back)
        const next = (k: number) => streams[k].slice(0, 3).findIndex((c) => c.from <= index(t) && after(c.code) <= index(t) && fits(c.units));
        const pick = order.find((k) => next(k) >= 0);
        if (pick === undefined) break;
        const c = streams[pick].splice(next(pick), 1)[0];
        last = pick;
        put(c.code, c.cat, t, c.units);
        done[pick] += c.units;
      }
    }
    // whatever is left goes to the lightest semester it may be read in (never past Y1S1's limit)
    for (const c of streams.flat()) {
      const options = terms.filter((t) => index(t) >= Math.min(Math.max(c.from, after(c.code)), terms.length - 1) && (index(t) > 0 || room(t, 99) >= c.units));
      const slot = options.reduce((a, b) => ((load.get(key(a)) ?? 0) <= (load.get(key(b)) ?? 0) ? a : b), options[options.length - 1] ?? terms[terms.length - 1]);
      put(c.code, c.cat, slot, c.units);
    }
  }
  // Y1S1 over its limit: move its lightest-tied courses on to the next semester
  while ((load.get('1.1') ?? 0) > Y1S1_MAX) {
    // (a course another Y1S2 course needs stays: CS1010S before CS2040)
    const e = plan.filter((x) => x.year === 1 && x.sem === 1 && deadline(x.moduleCode) > 0)
      .sort((a, b) => ctx.units(a.moduleCode) - ctx.units(b.moduleCode)).pop();
    if (!e) break;
    const u = ctx.units(e.moduleCode);
    e.sem = 2; load.set('1.1', (load.get('1.1') ?? 0) - u); load.set('1.2', (load.get('1.2') ?? 0) + u);
  }
  // no semester above 26 units (or the even spread plus 4): move a course without a fixed term to the
  // lightest semester its level allows
  const ceiling = Math.max(perTerm + 4, Math.min(LOAD.max, perTerm + 6));
  for (let guard = 0; guard < 40; guard++) {
    const over = terms.find((t) => (load.get(key(t)) ?? 0) > Math.min(LOAD.max, ceiling));
    if (!over) break;
    // (a college's courses keep their early place)
    const movable = plan.filter((e) => e.year === over[0] && e.sem === over[1] && !hard(e.moduleCode) && !spread.some(([c]) => c === e.moduleCode)
      && e.categoryId !== college && deadline(e.moduleCode) > index(over))
      .sort((a, b) => ctx.units(a.moduleCode) - ctx.units(b.moduleCode));
    const pick = movable.map((e) => {
      const u = ctx.units(e.moduleCode);
      const to = terms.filter((t) => index(t) >= Math.min(Math.max(levelFrom(e.moduleCode), after(e.moduleCode)), terms.length - 1) && index(t) <= deadline(e.moduleCode) && key(t) !== key(over)
        && (load.get(key(t)) ?? 0) + u <= Math.min(LOAD.max, ceiling) && (index(t) > 0 || (load.get(key(t)) ?? 0) + u <= Y1S1_MAX))
        .sort((x, y) => (load.get(key(x)) ?? 0) - (load.get(key(y)) ?? 0))[0];
      return to ? { e, to, u } : null;
    }).find(Boolean);
    if (!pick) break;
    load.set(key(over), (load.get(key(over)) ?? 0) - pick.u);
    load.set(key(pick.to), (load.get(key(pick.to)) ?? 0) + pick.u);
    pick.e.year = pick.to[0]; pick.e.sem = pick.to[1];
  }
  // prerequisites, checked again on the finished schedule: a course read before what it needs either
  // gets the prerequisite moved earlier (swapping with a free course if that semester is full) or
  // moves after it
  const waivedCodes = [...waived];
  const violations = () => prereqViolations(plan, waivedCodes).length;
  const violating = () => new Set(prereqViolations(plan, waivedCodes).map(([c]) => c));
  const at = (e: DefaultPlanEntry) => index([e.year, e.sem]);
  // a recommended term gives way to a prerequisite only when nothing else can (recommended terms can
  // clash with each other); a course read over several terms stays
  const fixed = (e: DefaultPlanEntry) => spread.some(([c]) => c === e.moduleCode);
  const limit = limitOf;
  const shift = (e: DefaultPlanEntry, t: Term) => {
    const u = ctx.units(e.moduleCode);
    load.set(key([e.year, e.sem]), (load.get(key([e.year, e.sem])) ?? 0) - u);
    load.set(key(t), (load.get(key(t)) ?? 0) + u);
    e.year = t[0]; e.sem = t[1];
  };
  // a move (or swap) stays only if it leaves fewer courses ahead of their prerequisites
  const attempt = (moves: [DefaultPlanEntry, Term][], before: number) => {
    const from = moves.map(([e]) => [e.year, e.sem] as Term);
    const was = violating();
    moves.forEach(([e, t]) => shift(e, t));
    // fewer courses out of order, and none newly so
    const now = violating();
    if (now.size < before && [...now].every((c) => was.has(c)) && terms.every((t) => (load.get(key(t)) ?? 0) <= (index(t) === 0 ? Y1S1_MAX : Math.max(limit(index(t)), heaviest + 2)))) return true;
    moves.forEach(([e], i) => shift(e, from[i]));
    return false;
  };
  // (a programme heavier than 26 a semester, such as a double degree, may keep its heaviest load)
  const heaviest = Math.max(...terms.map((t) => load.get(key(t)) ?? 0));
  for (let guard = 0; guard < 80; guard++) {
    const before = violations();
    if (!before) break;
    const bad = prereqViolations(plan, waivedCodes).map(([code, term]) => plan.find((e) => e.moduleCode === code && `Y${e.year}S${e.sem}` === term)!)
      .sort((a, b) => at(a) - at(b))[0];
    const late = plan.filter((p) => plannedPrereqs(bad.moduleCode, plannedBases).includes(courseBase(p.moduleCode)) && at(p) >= at(bad) && !fixed(p))
      .sort((a, b) => Number(!!hard(a.moduleCode)) - Number(!!hard(b.moduleCode)));
    let done = false;
    for (const p of late) {
      for (let i = at(bad) - 1; i >= 0 && !done; i--) {
        done = attempt([[p, terms[i]]], before);
        // that semester is full: swap with a course there that has no prerequisite tie
        for (const x of plan.filter((x) => at(x) === i && !fixed(x) && !hard(x.moduleCode) && x.categoryId !== college && x !== p)) {
          if (done) break;
          done = attempt([[p, terms[i]], [x, [p.year, p.sem]]], before);
        }
      }
      if (done) break;
    }
    // or the prerequisite moves earlier with the courses it needs in turn
    const pull = (e: DefaultPlanEntry, i: number, moves: [DefaultPlanEntry, Term][]): boolean => {
      if (i < 0 || fixed(e)) return false;
      if (moves.some(([m]) => m === e)) return true;
      moves.push([e, terms[i]]);
      return plan.filter((p) => p !== e && at(p) >= i && plannedPrereqs(e.moduleCode, plannedBases).includes(courseBase(p.moduleCode)))
        .every((p) => pull(p, i - 1, moves));
    };
    for (const p of late) {
      for (let i = at(bad) - 1; i >= 0 && !done; i--) {
        const moves: [DefaultPlanEntry, Term][] = [];
        if (pull(p, i, moves)) done = attempt(moves, before);
      }
      if (done) break;
    }
    // or the course moves later, and the courses that need it move after it
    const chain = (e: DefaultPlanEntry, i: number, moves: [DefaultPlanEntry, Term][]): boolean => {
      if (i >= terms.length || fixed(e)) return false;
      if (moves.some(([m]) => m === e)) return true;
      moves.push([e, terms[i]]);
      return plan.filter((d) => d !== e && at(d) <= i && plannedPrereqs(d.moduleCode, plannedBases).includes(courseBase(e.moduleCode)))
        .every((d) => chain(d, i + 1, moves));
    };
    for (let i = at(bad) + 1; i < terms.length && !done; i++) {
      if (done) break;
      const moves: [DefaultPlanEntry, Term][] = [];
      if (chain(bad, i, moves)) done = attempt(moves, before);
    }
    if (!done) break;
  }
  // even the load out again, without putting any course before what it needs
  // (a semester the student wants lighter counts as two modules heavier, the final year as one)
  const avg = Math.ceil([...load.values()].reduce((a, b) => a + b, 0) / terms.length);
  const bias = (t: Term) => (ctx.lightFinal && t[0] === years ? RULES_UNITS : 0) + (ctx.lightTerm === key(t) ? 2 * RULES_UNITS : 0);
  const felt = (t: Term) => (load.get(key(t)) ?? 0) + bias(t);
  for (let guard = 0; guard < 40; guard++) {
    const heavy = [...terms].sort((a, b) => felt(b) - felt(a))[0];
    if (felt(heavy) <= Math.max(avg + 3, cap)) break;
    const before = violations();
    let moved = false;
    // (a college's courses keep their early place, and recommended terms stay)
    for (const e of plan.filter((x) => at(x) === index(heavy) && !fixed(x) && !hard(x.moduleCode) && x.categoryId !== college).sort((a, b) => ctx.units(a.moduleCode) - ctx.units(b.moduleCode))) {
      const u = ctx.units(e.moduleCode);
      for (const t of [...terms].sort((a, b) => felt(a) - felt(b))) {
        if (index(t) < Math.min(levelFrom(e.moduleCode), terms.length - 1) || felt(t) + u >= felt(heavy)) continue;
        if (index(t) === 0 && (load.get(key(t)) ?? 0) + u > Y1S1_MAX) continue;
        const from: Term = [e.year, e.sem];
        shift(e, t);
        if (violations() <= before) { moved = true; break; }
        shift(e, from);
      }
      if (moved) break;
    }
    if (!moved) break;
  }
  // unrestricted electives: fill the lightest semesters, later ones first (earlier ones first, and the
  // final year counted a module heavier, for a lighter final year)
  const placedUnits = [...load.values()].reduce((a, b) => a + b, 0);
  let ue = Math.max(0, ctx.ueUnits ?? major.totalMcTarget - placedUnits - (ctx.credited ?? 0)), n = 0;
  const weight = felt;
  while (ue > 0) {
    const slot = (ctx.lightFinal ? terms : [...terms].reverse()).reduce((a, b) => (weight(b) < weight(a) ? b : a));
    // a remainder under 4 units (programmes with 6-unit courses) is a 2-unit elective
    const u = ue >= 4 ? 4 : 2;
    put(u === 4 ? ueCode(++n) : `UEH${String(++n).padStart(3, '0')}`, UE, slot, u);
    ue -= u;
  }
  return plan.sort((a, b) => a.year - b.year || a.sem - b.sem);
};

/** Which bucket a recommended course belongs to when no row names it (B&D, programme electives). */
const bucketOf = (major: Major, code: string): string | undefined => {
  const bd = major.breadthDepth;
  if (bd && ((major.focusAreas ?? []).some((a) => a.primaries.includes(code) || a.electives?.includes(code))
    || bd.industryExperience.courses.includes(code) || bd.technicalElectives?.courses.includes(code) || (bd.internships ?? []).includes(code))) return bd.categoryId;
  const pe = major.programmeElectives;
  if (pe && pe.categories.some((c) => c.courses.includes(code))) return pe.categoryId;
  return undefined;
};
