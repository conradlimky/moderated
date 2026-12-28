/**
 * The CourseReg Simulator: what to bid for in each round of NUS's CourseReg, from the plan.
 *
 * NUS (nus.edu.sg/coursereg, undergraduate): Select Courses runs in rounds; Round 1 is protected
 * (only courses that count towards the student's programme, second major, a restricted minor or
 * prescribed English). An oversubscribed course goes by Priority Score = A × B × C, where A is the
 * requirement category (`TIERS`), B seniority and C the rank the student gave it, rank 1 scoring
 * most. Select Tutorials/Labs ranks up to 20 tutorial and lab timeslots across the courses
 * allocated, none clashing with the classes already held.
 *
 * One rule ranks both: every slot to fill (a module, or a module's tutorial or lab) gets its best
 * option first, in the student's order, so the top ranks (worth most) hold one first choice each;
 * then every slot's second option, and so on, up to 20. A slot's first option is the class the
 * Timetable has, else the one clashing least with the first choices before it; the rest follow by
 * fewest clashes with the other first choices. An option clashing with a class already held is
 * left out.
 */
import type { Major, RequirementRule, SecondaryProgramme } from '@shared/types';
import { matchesFulfiller } from './studyPlan';
import { overlaps, type Lesson } from './timetable';

export const COURSEREG_KEY = 'moderated.coursereg';
export const ROUNDS = ['Round 1', 'Round 2', 'Round 3', 'TutReg 1', 'TutReg 2', 'TutReg 3'] as const;
export type Round = (typeof ROUNDS)[number];
export const isTutReg = (r: Round) => r.startsWith('TutReg');
export const BIDS = 20;

/** NUS's requirement categories (A), highest priority first. */
export const TIERS = ['College', 'Major core', 'Major', 'Faculty requirement', 'Second major', 'Minor', 'Elective'] as const;
export type Tier = (typeof TIERS)[number];

const names = (r: RequirementRule, code: string) =>
  !(r.excludedCodes ?? []).some((p) => matchesFulfiller(code, p)) && r.fulfilledBy.some((f) => f !== '*' && matchesFulfiller(code, f));

/** A module's category: the highest any of the student's programmes gives it. A rule of the student's
 * college gives College; a rule of the faculty's common curriculum (`-common`) gives Faculty
 * requirement, or Elective for a General Education module (GE…); a major's (or a double degree's
 * other degree's) rule naming only this module gives Major core, any other of its rules Major. */
export const tierOf = (code: string, major: Pick<Major, 'requirements' | 'collegeId'>, secondaries: Pick<SecondaryProgramme, 'kind' | 'requirements'>[]): Tier => {
  const tiers: Tier[] = [];
  const degree = (rules: RequirementRule[]) => {
    for (const r of rules.filter((x) => names(x, code))) {
      tiers.push(major.collegeId && r.categoryId === major.collegeId ? 'College'
        : r.categoryId?.endsWith('-common') ? (/^GE/.test(code) ? 'Elective' : 'Faculty requirement')
        : r.fulfilledBy.length === 1 && !r.fulfilledBy[0].endsWith('*') ? 'Major core' : 'Major');
    }
  };
  degree(major.requirements);
  for (const p of secondaries) {
    if (p.kind === 'double-degree') degree(p.requirements);
    else if (p.requirements.some((r) => names(r, code))) tiers.push(p.kind === 'second-major' ? 'Second major' : 'Minor');
  }
  return TIERS[Math.min(TIERS.length - 1, ...tiers.map((t) => TIERS.indexOf(t)))];
};

/** Round 1 is protected: only modules that count towards a programme. */
export const inRound = (round: Round, tier: Tier) => round !== 'Round 1' || tier !== 'Elective';

/** Tutorials, labs and recitations are balloted in TutReg; every other lesson type comes with the
 * module in CourseReg. */
export const isTutType = (lessonType: string) => /tutorial|laboratory|recitation/i.test(lessonType);

/** One class to bid for: a module's class (in CourseReg, its section or lecture group) or one of its
 * tutorials or labs (in TutReg). `lessons` are its sessions. */
export interface BidOption { code: string; variant?: string; lessonType?: string; classNo?: string; lessons: Lesson[] }
/** A slot to fill, in the student's order: its options, the Timetable's choice first if it has one. */
export interface Slot { key: string; options: BidOption[]; preferred?: number }
export interface Bid extends BidOption { rank: number; slot: string }

const clashCount = (o: BidOption, others: Lesson[]) => o.lessons.filter((l) => others.some((x) => overlaps(l, x))).length;

/** The ranked bids, up to `limit`: each slot's best option first, then each slot's next, and so on.
 * `held` are the classes already allocated: an option clashing with one is left out. */
export const rankBids = (slots: Slot[], held: Lesson[], limit = BIDS): Bid[] => {
  // first choices in the student's order: the Timetable's class, else the one clashing least with the choices before it
  const usable: { key: string; options: BidOption[]; pick?: BidOption }[] = [];
  for (const s of slots) {
    const options = s.options.filter((o) => clashCount(o, held) === 0);
    const want = s.preferred === undefined ? undefined : s.options[s.preferred];
    const before = usable.flatMap((x) => x.pick?.lessons ?? []);
    const least = options.map((o, n) => ({ o, c: clashCount(o, before), n })).sort((a, b) => a.c - b.c || a.n - b.n)[0]?.o;
    usable.push({ key: s.key, options, pick: want && options.includes(want) ? want : least });
  }
  const ordered = usable.map((s, i) => {
    const others = usable.filter((_, j) => j !== i).flatMap((x) => x.pick?.lessons ?? []);
    const rest = s.options.filter((o) => o !== s.pick).map((o, n) => ({ o, c: clashCount(o, others), n })).sort((a, b) => a.c - b.c || a.n - b.n).map((x) => x.o);
    return { key: s.key, options: s.pick ? [s.pick, ...rest] : [] };
  });
  const out: Bid[] = [];
  for (let k = 0; out.length < limit && ordered.some((s) => s.options.length > k); k++) {
    for (const s of ordered) if (s.options[k] && out.length < limit) out.push({ ...s.options[k], rank: out.length + 1, slot: s.key });
  }
  return out;
};

/** A term's choices: modules added beside the plan's (substitutes), the student's order of all of
 * them, and what is allocated already: module codes, and `code:lesson type` for a tutorial or lab. */
export interface TermChoices { extra: string[]; order: string[]; allocated: string[] }
export interface CourseRegState { round?: Round; term?: string; terms: Record<string, TermChoices> }

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
export const normalizeCourseReg = (v: unknown): CourseRegState => {
  const o = v && typeof v === 'object' ? v as Record<string, unknown> : {};
  const terms: Record<string, TermChoices> = {};
  if (o.terms && typeof o.terms === 'object') for (const [t, c] of Object.entries(o.terms as Record<string, unknown>)) {
    const x = c && typeof c === 'object' ? c as Record<string, unknown> : {};
    terms[t] = { extra: strings(x.extra), order: strings(x.order), allocated: strings(x.allocated) };
  }
  return {
    ...(ROUNDS.includes(o.round as Round) ? { round: o.round as Round } : {}),
    ...(typeof o.term === 'string' ? { term: o.term } : {}),
    terms,
  };
};

/** The term's modules in the student's order: the ones they ordered, then the rest as given. */
export const ordered = (codes: string[], order: string[]) =>
  [...order.filter((c) => codes.includes(c)), ...codes.filter((c) => !order.includes(c))];

/** NUS's Priority Score, A × B × C, on Moderated's scale (NUS publishes the order, not the figures):
 * A from the requirement category (College 7 … Elective 1), B the year of study (Year 4 and up: 4),
 * C from the bid's rank (rank 1: 20 … rank 20: 1). */
export const priorityScore = (tier: Tier, year: number, rank: number) => {
  const a = TIERS.length - TIERS.indexOf(tier), b = Math.max(1, Math.min(4, year)), c = Math.max(1, BIDS + 1 - rank);
  return { a, b, c, score: a * b * c };
};
export const MAX_SCORE = TIERS.length * 4 * BIDS;

/** A class in NUS's Demand and Allocation Report: places left (null: full), bids, bids allocated, and
 * bids turned down because the quota was exceeded. */
export type DemandRow = [vacancy: number | null, demand: number, allocated: number, quota: number];
/** term ("2026-1") → round ("1") → code → class → row */
export type DemandData = Record<string, Record<string, Record<string, Record<string, DemandRow>>>>;

/** The report to go by for a term: its own, else the newest of the same semester, else the newest. */
export const reportFor = (data: DemandData, term: string, round: Round) => {
  if (isTutReg(round)) return undefined;
  const r = round.slice(-1);
  const terms = Object.keys(data).filter((t) => data[t][r]).sort().reverse();
  const pick = terms.includes(term) ? term : terms.find((t) => t.slice(-2) === term.slice(-2)) ?? terms[0];
  return pick ? data[pick][r] : undefined;
};

/** Where a bid stands among bidders of its own category (whom it mostly competes with): the share of
 * the other bidders' years (1–4) and ranks (1–20), each as likely, whose year × rank it beats, a tie
 * counting half. */
export const standing = ({ b, c }: { b: number; c: number }) => {
  let beaten = 0;
  for (let y = 1; y <= 4; y++) for (let r = 1; r <= BIDS; r++) beaten += y * r < b * c ? 1 : y * r === b * c ? 0.5 : 0;
  return beaten / (4 * BIDS);
};

/** The chance a bid wins its place. Last time, `allocated` places went to the highest scores among
 * the `allocated + quota` bidders the quota decided; each other bidder, of the same category, comes
 * ahead with probability 1 − standing, so the bid wins when fewer than `allocated` of them do. */
export const winChance = (stand: number, row: DemandRow) => {
  const [, , places, turnedAway] = row;
  if (turnedAway <= 0) return 1;
  if (places <= 0) return 0;
  const others = places + turnedAway - 1, q = Math.min(1, Math.max(0, 1 - stand));
  if (q === 0) return 1;
  if (q === 1) return 0;
  // P(Binomial(others, q) < places), in logs so large classes don't overflow
  let logTerm = others * Math.log(1 - q), sum = 0;
  for (let k = 0; k < places && k <= others; k++) {
    sum += Math.exp(logTerm);
    logTerm += Math.log((others - k) / (k + 1)) + Math.log(q / (1 - q));
  }
  return Math.min(1, sum);
};

/** A seeded random number source, so a simulation is the same each time for the same bids. */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Runs the round `runs` times. Bids are taken in rank order: one already won for its module (or
 * slot) is skipped, as is one clashing with a class won or held, or one past the AU limit; otherwise
 * it wins with its chance. A bid with no chance known (its class isn't in the report) is taken as won,
 * so the bids after it are judged rightly, and has no chance of its own: undefined, as is a module
 * none of whose bids has one, and the whole list's when any module has none. Returns how often each
 * bid, each module (or slot) and the whole list came out allocated. */
export const simulate = (bids: Bid[], chances: (number | undefined)[], opts: { held: Lesson[]; units: (code: string) => number; maxUnits: number; heldUnits: number; runs?: number; random?: () => number }) => {
  const runs = opts.runs ?? 5000, random = opts.random ?? seeded(bids.length * 7919 + 17);
  const bidWins = bids.map(() => 0), slotWins: Record<string, number> = {};
  const slots = [...new Set(bids.map((b) => b.slot))];
  const known = (s: string) => bids.some((b, i) => b.slot === s && chances[i] !== undefined);
  let allWins = 0;
  for (let r = 0; r < runs; r++) {
    const won = new Set<string>(), lessons = [...opts.held];
    let units = opts.heldUnits;
    bids.forEach((b, i) => {
      if (won.has(b.slot)) return;
      if (b.lessons.some((l) => lessons.some((x) => overlaps(l, x)))) return;
      const u = b.slot === b.code ? opts.units(b.code) : 0;
      if (units + u > opts.maxUnits) return;
      if (random() >= (chances[i] ?? 1)) return;
      won.add(b.slot); lessons.push(...b.lessons); units += u; bidWins[i]++;
    });
    for (const s of won) slotWins[s] = (slotWins[s] ?? 0) + 1;
    if (slots.every((s) => won.has(s))) allWins++;
  }
  return {
    bids: bidWins.map((n, i) => (chances[i] === undefined ? undefined : n / runs)),
    slots: Object.fromEntries(slots.map((s) => [s, known(s) ? (slotWins[s] ?? 0) / runs : undefined])),
    all: slots.every(known) ? allWins / runs : undefined,
  };
};

/** A bid's row in the report: its module's (or section's) class whose number is the bid's, the one
 * starting with its lesson type's letter when several end so; a module with one class, that class. */
export const rowOf = (report: Record<string, Record<string, DemandRow>> | undefined, b: Bid): DemandRow | undefined => {
  const classes = report?.[b.variant ?? b.code] ?? report?.[b.code];
  if (!classes) return undefined;
  const names = Object.keys(classes);
  const ends = b.classNo ? names.filter((n) => n === b.classNo || (n.endsWith(b.classNo!) && /^[A-Z]+$/.test(n.slice(0, -b.classNo!.length)))) : [];
  const name = ends.length > 1 ? ends.find((n) => n[0] === b.lessonType?.[0]) ?? ends[0] : ends[0] ?? (names.length === 1 ? names[0] : undefined);
  return name ? classes[name] : undefined;
};
