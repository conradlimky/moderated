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
 * Select Courses takes a Main List, ranked, up to the round's AU, and up to two reserve classes for
 * each main choice. Every student's main choices are processed first; only then, for a main choice
 * lost, its reserves, at that choice's rank. So a reserve gets a place only where places are left over,
 * whatever its score (`mainSlots`, `courseBids`, `simulate`).
 *
 * In TutReg every slot to fill (a module's tutorial or lab) gets its best option first, in the
 * student's order, so the top ranks hold one first choice each; then the options that add most to a
 * slot's chance, up to 20 (`rankBids`). In both, a slot's options go likeliest first: each option's
 * chance of winning (from NUS's last demand figures; none known: an even chance), lessened by every
 * class picked elsewhere it clashes with; ties go to the class the Timetable has, then to fewest
 * clashes. An option clashing with a class already held is left out.
 */
import type { Major, RequirementRule, SecondaryProgramme } from '@shared/types';
import { matchesFulfiller } from './studyPlan';
import { breaksGoals, overlaps, type ArrangeGoals, type Lesson } from './timetable';

export const COURSEREG_KEY = 'moderated.coursereg';
export const ROUNDS = ['Round 1', 'Round 2', 'Round 3', 'TutReg 1', 'TutReg 2', 'TutReg 3'] as const;
export type Round = (typeof ROUNDS)[number];
export const isTutReg = (r: Round) => r.startsWith('TutReg');
export const BIDS = 20;
/** Select Courses ranks 1 to 8, each main choice with up to two reserves. */
export const RANKS = 8;
export const RESERVES = 2;
/** The AU a round's allocated modules and main choices may come to: 23 in Rounds 1 and 2, then the
 * most a semester takes (`max`). */
export const roundUnits = (round: Round, max: number) => (round === 'Round 3' ? max : Math.min(23, max));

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
/** `reserveOf`: a reserve, for the main choice of that slot, at its rank. */
export interface Bid extends BidOption { rank: number; slot: string; reserveOf?: string }

const clashCount = (o: BidOption, others: Lesson[]) => o.lessons.filter((l) => others.some((x) => overlaps(l, x))).length;

type Chance = (o: BidOption, place: number, reserve?: boolean) => number | undefined;
type Placed = { o: BidOption; i: number };
/** Judges options at a place (0-based) in the list against the classes picked elsewhere. */
const judge = (chance?: Chance, fit?: Map<BidOption, number>) => {
  // an option's chance at a place in the list (no chance known: an even one), times how well it fits
  // the timetable when that is considered
  const odds = (o: BidOption, i: number, reserve?: boolean) => (chance?.(o, i, reserve) ?? 0.5) * (fit?.get(o) ?? 1);
  // and lessened by each class picked elsewhere it clashes with, by that class's chance
  const worth = (o: BidOption, i: number, picks: Placed[], reserve?: boolean) =>
    picks.reduce((w, p) => (o.lessons.some((l) => p.o.lessons.some((x) => overlaps(l, x))) ? w * (1 - odds(p.o, p.i)) : w), odds(o, i, reserve));
  const best = (options: BidOption[], i: number, picks: Placed[], want?: BidOption) =>
    options.map((o, n) => ({ o, w: worth(o, i, picks), c: clashCount(o, picks.flatMap((p) => p.o.lessons)), n }))
      .sort((a, b) => b.w - a.w || Number(b.o === want) - Number(a.o === want) || a.c - b.c || a.n - b.n).map((x) => x.o);
  return { worth, best };
};

/** Each slot's options not clashing with a class held, and its first choice: the Timetable's class
 * with the timetable considered, else the likeliest, judged against the first choices before it. */
const firstChoices = (slots: Slot[], held: Lesson[], best: ReturnType<typeof judge>['best'], considered: boolean) => {
  const usable: { key: string; options: BidOption[]; pick?: BidOption; want?: BidOption }[] = [];
  slots.forEach((s, i) => {
    const options = s.options.filter((o) => clashCount(o, held) === 0);
    const want = s.preferred === undefined ? undefined : s.options[s.preferred];
    const picks = usable.flatMap((x, j) => (x.pick ? [{ o: x.pick, i: j }] : []));
    usable.push({ key: s.key, options, want, pick: considered && want && options.includes(want) ? want : best(options, i, picks, want)[0] });
  });
  return usable;
};

/** The modules the Main List takes, in the student's order: each with a class not clashing with one
 * held, and AU that still fit in `room`, up to 8. The rest can only be reserves. */
export const mainSlots = (slots: Slot[], held: Lesson[], units: (key: string) => number, room: number): Slot[] => {
  const out: Slot[] = [];
  for (const s of slots) {
    if (out.length === RANKS || units(s.key) > room || s.options.every((o) => clashCount(o, held) > 0)) continue;
    out.push(s);
    room -= units(s.key);
  }
  return out;
};

/** The Select Courses bids in the order NUS processes them: the main choices by rank, then their
 * reserves by rank. A main choice's reserves are its module's other classes, likeliest first, then the
 * classes of modules the Main List has no room for (`rest`); one that would hardly ever come (under 1
 * in 100, say for clashing with a near-certain main choice) goes after those that could. Each class is
 * a reserve once. */
export const courseBids = (main: Slot[], rest: Slot[], held: Lesson[], chance?: Chance, fit?: Map<BidOption, number>): Bid[] => {
  const { worth, best } = judge(chance, fit);
  const firsts = firstChoices(main, held, best, !!fit);
  const picks = firsts.flatMap((s, i) => (s.pick ? [{ o: s.pick, i, key: s.key }] : []));
  const used = new Set(picks.map((p) => p.o));
  const reserves = picks.flatMap(({ i, key }): Bid[] => {
    const others = picks.filter((p) => p.i !== i);
    const rated = (s: Slot, own: boolean) => s.options.filter((o) => !used.has(o) && clashCount(o, held) === 0)
      .map((o) => ({ o, slot: s.key, own, w: worth(o, i, others, true) }));
    return [...rated(main[i], true), ...rest.flatMap((s) => rated(s, false))]
      .sort((a, b) => Number(b.w >= 0.01) - Number(a.w >= 0.01) || Number(b.own) - Number(a.own) || b.w - a.w).slice(0, RESERVES)
      .map(({ o, slot }) => { used.add(o); return { ...o, rank: i + 1, slot, reserveOf: key }; });
  });
  return [...picks.map(({ o, i, key }): Bid => ({ ...o, rank: i + 1, slot: key })), ...reserves];
};

/** TutReg's ranked bids, up to `limit`: each slot's best option first, then the options that add most
 * to a slot's chance of a class, so a slot already near certain gets its backups last. `held` are the
 * classes already allocated: an option clashing with one is left out. `chance` gives an option's
 * chance at a place (0-based) in the list. With `fit` (the timetable considered: `fitShares`), the
 * Timetable's class goes first, and every option's worth is its chance × its fit. */
export const rankBids = (slots: Slot[], held: Lesson[], limit = BIDS, chance?: Chance, fit?: Map<BidOption, number>): Bid[] => {
  const { worth, best } = judge(chance, fit);
  const usable = firstChoices(slots, held, best, !!fit);
  // then each slot's other options, likeliest first, judged against every other slot's first choice
  const ordered = usable.map((s, i) => {
    const picks = usable.flatMap((x, j) => (x.pick && j !== i ? [{ o: x.pick, i: j }] : []));
    return { key: s.key, options: s.pick ? [s.pick, ...best(s.options.filter((o) => o !== s.pick), i, picks, s.want)] : [] };
  });
  // first choices take the top ranks, in the student's order; each later rank goes to the slot whose
  // next option adds most to its chance of a class: that option's chance at this rank × the chance
  // the slot has none yet (ties: the student's order)
  const out: Bid[] = [];
  const taken = ordered.map(() => 0), miss = ordered.map(() => 1);
  const others = (j: number) => ordered.flatMap((x, m) => (m !== j && x.options[0] ? [{ o: x.options[0], i: m }] : []));
  const gain = (j: number) => miss[j] * worth(ordered[j].options[taken[j]], out.length, others(j));
  const take = (j: number) => {
    miss[j] -= gain(j);
    out.push({ ...ordered[j].options[taken[j]++], rank: out.length + 1, slot: ordered[j].key });
  };
  ordered.forEach((s, j) => { if (s.options.length && out.length < limit) take(j); });
  while (out.length < limit) {
    const open = ordered.flatMap((s, j) => (taken[j] < s.options.length ? [{ j, g: gain(j) }] : []));
    if (!open.length) break;
    take(open.reduce((a, b) => (b.g > a.g ? b : a)).j);
  }
  return out;
};

/** How well each option fits a timetable: of every way to take one option per slot that clashes with
 * nothing (nor with `held`) and keeps to the student's criteria (none such: that clashes with
 * nothing), the number holding the option, over the most any option of its slot is in (1: the best
 * fit, 0: in none). Counting stops after `budget` steps, keeping what it has. Undefined when no way
 * fits at all. Also gives each option's count and the number of ways (`total`). */
export const fitShares = (slots: Slot[], held: Lesson[], goals: ArrangeGoals = {}, budget = 200_000): { shares: Map<BidOption, number>; counts: Map<BidOption, number>; total: number } | undefined => {
  const clash = (a: BidOption, b: BidOption) => a.lessons.some((l) => b.lessons.some((x) => overlaps(l, x)));
  for (const strict of [true, false]) {
    const lists = slots.map((s) => s.options.filter((o) => clashCount(o, held) === 0 && !(strict && o.lessons.some((l) => breaksGoals(l, goals)))));
    if (lists.some((l) => !l.length)) continue;
    const order = lists.map((_, i) => i).sort((a, b) => lists[a].length - lists[b].length);
    const counts = new Map<BidOption, number>();
    const picked: BidOption[] = [];
    let steps = 0, total = 0;
    const go = (k: number) => {
      if (steps++ > budget) return;
      if (k === order.length) { total++; for (const o of picked) counts.set(o, (counts.get(o) ?? 0) + 1); return; }
      for (const o of lists[order[k]]) if (!picked.some((p) => clash(p, o))) { picked.push(o); go(k + 1); picked.pop(); }
    };
    go(0);
    if (!total) continue;
    const shares = new Map<BidOption, number>();
    slots.forEach((s, i) => {
      const most = Math.max(...lists[i].map((o) => counts.get(o) ?? 0));
      for (const o of s.options) shares.set(o, most ? (counts.get(o) ?? 0) / most : 0);
    });
    return { shares, counts, total };
  }
  return undefined;
};

/** What CourseReg shows for classes now, typed by the student: "NSW2001E 1" (`liveKey`) → places and
 * students selected. */
export type LiveCounts = Record<string, { vacancy?: number; selected?: number }>;
export const liveKey = (o: Pick<BidOption, 'code' | 'variant' | 'classNo'>) => [o.variant ?? o.code, o.classNo].filter(Boolean).join(' ');

/** A term's choices: modules added beside the plan's (substitutes), the student's order of all of
 * them, what is allocated already (module codes, and `code:lesson type` for a tutorial or lab), and per
 * round the live counts. */
export interface TermChoices { extra: string[]; order: string[]; allocated: string[]; live?: Partial<Record<Round, LiveCounts>> }
/** `timetable`: rank with the Timetable considered (on unless switched off). */
export interface CourseRegState { round?: Round; term?: string; timetable?: boolean; terms: Record<string, TermChoices> }

const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined);
const liveCounts = (v: unknown): TermChoices['live'] => {
  const out: NonNullable<TermChoices['live']> = {};
  for (const r of ROUNDS) for (const [k, c] of Object.entries((v as Record<string, Record<string, Record<string, unknown> | null>> | null)?.[r] ?? {})) {
    const vacancy = count(c?.vacancy), selected = count(c?.selected);
    if (vacancy !== undefined || selected !== undefined) (out[r] ??= {})[k] = { ...(vacancy !== undefined && { vacancy }), ...(selected !== undefined && { selected }) };
  }
  return Object.keys(out).length ? out : undefined;
};
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
export const normalizeCourseReg = (v: unknown): CourseRegState => {
  const o = v && typeof v === 'object' ? v as Record<string, unknown> : {};
  const terms: Record<string, TermChoices> = {};
  if (o.terms && typeof o.terms === 'object') for (const [t, c] of Object.entries(o.terms as Record<string, unknown>)) {
    const x = c && typeof c === 'object' ? c as Record<string, unknown> : {};
    const live = liveCounts(x.live);
    terms[t] = { extra: strings(x.extra), order: strings(x.order), allocated: strings(x.allocated), ...(live && { live }) };
  }
  return {
    ...(ROUNDS.includes(o.round as Round) ? { round: o.round as Round } : {}),
    ...(typeof o.term === 'string' ? { term: o.term } : {}),
    ...(typeof o.timetable === 'boolean' ? { timetable: o.timetable } : {}),
    terms,
  };
};

/** The term's modules in the student's order: the ones they ordered, then the rest as given. */
export const ordered = (codes: string[], order: string[]) =>
  [...order.filter((c) => codes.includes(c)), ...codes.filter((c) => !order.includes(c))];

/** NUS's Priority Score, A × B × C, on Moderated's scale (NUS publishes the order, not the figures):
 * A from the requirement category (College 7 … Elective 1), B the year of study (Year 4 and up: 4),
 * C from the main choice's rank (rank 1: 8 … rank 8: 1), which its reserves share. */
export const priorityScore = (tier: Tier, year: number, rank: number) => {
  const a = TIERS.length - TIERS.indexOf(tier), b = Math.max(1, Math.min(4, year)), c = Math.max(1, RANKS + 1 - rank);
  return { a, b, c, score: a * b * c };
};
export const MAX_SCORE = TIERS.length * 4 * RANKS;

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
 * the other bidders' years (1–4) and ranks (1–8), each as likely, whose year × rank it beats, a tie
 * counting half. */
export const standing = ({ b, c }: { b: number; c: number }) => {
  let beaten = 0;
  for (let y = 1; y <= 4; y++) for (let r = 1; r <= RANKS; r++) beaten += y * r < b * c ? 1 : y * r === b * c ? 0.5 : 0;
  return beaten / (4 * RANKS);
};

const behind = (stand: number) => Math.min(1, Math.max(0, 1 - stand));
/** P(Poisson(mean) < places): certain only with no one ahead (rounding never makes it so) */
const fewerThan = (places: number, mean: number) => {
  if (mean <= 0) return places > 0 ? 1 : 0;
  // in logs: e^-mean itself is too small to hold for the largest modules
  let log = -mean, sum = 0;
  for (let k = 0; k < places; k++) { sum += Math.exp(log); log += Math.log(mean / (k + 1)); }
  return Math.min(1 - 1e-9, sum);
};

/** The chance a main choice wins its place. The other bidders this time number about as many as last time,
 * more or fewer (a Poisson spread around last time's demand less one); each comes ahead with
 * probability 1 − standing, so those ahead number Poisson((demand − 1) × (1 − standing)). The bid wins
 * when fewer are ahead than there are places: the vacancy, or when the class was full, the places
 * allocated. */
export const winChance = (stand: number, row: DemandRow) => {
  const [vacancy, demand, allocated] = row;
  const places = vacancy ?? allocated;
  if (places <= 0) return 0;
  return fewerThan(places, Math.max(0, demand - 1) * behind(stand));
};

/** The chance a reserve wins its place: it is processed after every student's main choices, so all of
 * those (about last time's demand) come ahead whatever their score, then the other reserves standing
 * higher (last time's allocated beyond the demand went to reserves). */
export const reserveChance = (stand: number, [vacancy, demand, allocated]: DemandRow) =>
  fewerThan(vacancy ?? allocated, demand + Math.max(0, allocated - demand) * behind(stand));

// how far a class's demand strays from the same semester a year before: the shape of a gamma spread
// around it, higher (steadier) for a larger class, fitted to NUS's Round 1 reports (2024/25 to
// 2025/26 Semester 2). So the large classes tell best how much of a round has gone.
const steady = (last: number) => Math.max(1, Math.sqrt(last) / 2);
/** The demand each class may end the round with, as equally likely figures: the students who have
 * selected it so far (`now`), and those still to come. Those number about last time's demand (`last`)
 * for the rest of the round, more or fewer as the class is running ahead of or behind it. How much of
 * the round has gone is judged from all the classes together. */
export const finalDemands = (classes: { now: number; last: number }[]): number[][] => {
  const steps = Array.from({ length: 10 }, (_, i) => 0.05 + i / 10); // the share of the round gone
  const weigh = (logs: number[]) => { const m = Math.max(...logs), w = logs.map((l) => Math.exp(l - m)), t = w.reduce((a, b) => a + b, 0); return w.map((x) => x / t); };
  const gone = weigh(steps.map((p) => classes.reduce((t, { now, last }) => t + now * Math.log(p * last) - (now + steady(last)) * Math.log(steady(last) + p * last), 0)));
  const spread = Array.from({ length: 25 }, (_, i) => Math.exp(-3 + i / 4));
  return classes.map(({ now, last }) => {
    const k = steady(last), a = now + k, near = weigh(spread.map((x) => a * (Math.log(x) - x)));
    const all = steps.flatMap((p, i) => spread.map((x, j) => ({ d: now + last * (1 - p) * (a / (k + p * last)) * x, w: gone[i] * near[j] }))).sort((x, y) => x.d - y.d);
    const out: number[] = [];
    let sum = 0;
    for (const { d, w } of all) { sum += w; while (out.length < 20 && sum >= (out.length + 0.5) / 20) out.push(d); }
    return out;
  });
};

/** What a class's chance goes by: the ways its round may end, each as likely. */
export type Outlook = DemandRow[];
/** Each live class's outlook: the student's counts, the report's figure where one is left empty (with
 * no report, last time's demand is taken as the places it has). None when its places aren't known. */
export const outlooks = (live: LiveCounts, row: (key: string) => DemandRow | undefined): Map<string, Outlook> => {
  const known = Object.entries(live).flatMap(([key, c]) => {
    const r = row(key), places = c.vacancy ?? (r && (r[0] ?? r[2])), last = r?.[1] ?? places;
    return places === undefined || last === undefined || (c.selected === undefined && !r) ? [] : [{ key, places, last: Math.max(1, last), now: c.selected }];
  });
  const counted = known.filter((c): c is typeof c & { now: number } => c.now !== undefined), demands = finalDemands(counted);
  return new Map(known.map((c) => [c.key, (c.now === undefined ? [c.last] : demands[counted.indexOf(c as typeof counted[number])]).map((d): DemandRow => [c.places, d, d, 0])]));
};
/** A chance (`winChance` or `reserveChance`) over an outlook. */
export const chanceOver = (chance: typeof winChance, stand: number, outlook: Outlook) => outlook.reduce((t, r) => t + chance(stand, r), 0) / outlook.length;

/** A seeded random number source, so a simulation is the same each time for the same bids. */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Runs the round `runs` times. Bids are taken in the order given (main choices, then reserves): one
 * already won for its module (or slot) is skipped, as is a reserve whose main choice, or that choice's
 * other reserve, was won, one clashing with a class won or held, or one past the AU limit; otherwise
 * it wins with its chance. A bid with no chance known (its class isn't in the report) is taken as won,
 * so the bids after it are judged rightly, and has no chance of its own: undefined, as is a module
 * none of whose bids has one, and the whole list's when any module has none. A reserve
 * of a main choice with no chance known has none either. Returns how often each bid, each module (or
 * slot) and every module with a main choice came out allocated. */
export const simulate = (bids: Bid[], chances: (number | undefined)[], opts: { held: Lesson[]; units: (code: string) => number; maxUnits: number; heldUnits: number; runs?: number; random?: () => number }) => {
  const runs = opts.runs ?? 5000, random = opts.random ?? seeded(bids.length * 7919 + 17);
  const blind = new Set(bids.filter((b, i) => !b.reserveOf && chances[i] === undefined).map((b) => b.slot));
  chances = chances.map((c, i) => (bids[i].reserveOf && blind.has(bids[i].reserveOf!) ? undefined : c));
  const bidWins = bids.map(() => 0), slotWins: Record<string, number> = {};
  const slots = [...new Set(bids.map((b) => b.slot))], mains = [...new Set(bids.filter((b) => !b.reserveOf).map((b) => b.slot))];
  const known = (s: string) => bids.some((b, i) => b.slot === s && chances[i] !== undefined);
  let allWins = 0;
  for (let r = 0; r < runs; r++) {
    const won = new Set<string>(), settled = new Set<string>(), lessons = [...opts.held];
    let units = opts.heldUnits;
    bids.forEach((b, i) => {
      if (won.has(b.slot) || settled.has(b.reserveOf ?? b.slot)) return;
      if (b.lessons.some((l) => lessons.some((x) => overlaps(l, x)))) return;
      const u = b.slot === b.code ? opts.units(b.code) : 0;
      if (units + u > opts.maxUnits) return;
      if (random() >= (chances[i] ?? 1)) return;
      won.add(b.slot); settled.add(b.reserveOf ?? b.slot); lessons.push(...b.lessons); units += u; bidWins[i]++;
    });
    for (const s of won) slotWins[s] = (slotWins[s] ?? 0) + 1;
    if (mains.every((s) => won.has(s))) allWins++;
  }
  // a share won in every run is only as sure as the bids behind it: there, the bid's own chance, a
  // module's chance of winning any of its bids, and the product of the modules' chances
  const share = (n: number, sure: number) => (n === runs ? sure : n / runs);
  const slotSure = (s: string) => 1 - bids.reduce((m, b, i) => (b.slot === s ? m * (1 - (chances[i] ?? 0)) : m), 1);
  return {
    bids: bidWins.map((n, i) => (chances[i] === undefined ? undefined : share(n, chances[i]!))),
    slots: Object.fromEntries(slots.map((s) => [s, known(s) ? share(slotWins[s] ?? 0, slotSure(s)) : undefined])),
    all: mains.every(known) ? share(allWins, mains.reduce((m, s) => m * slotSure(s), 1)) : undefined,
  };
};

/** A bid's row in the report: its module's (or section's) class whose number is the bid's, the one
 * starting with its lesson type's letter when several end so; a module with one class, that class. */
export const rowOf = (report: Record<string, Record<string, DemandRow>> | undefined, b: Pick<BidOption, 'code' | 'variant' | 'lessonType' | 'classNo'>): DemandRow | undefined => {
  const classes = report?.[b.variant ?? b.code] ?? report?.[b.code];
  if (!classes) return undefined;
  const names = Object.keys(classes);
  const ends = b.classNo ? names.filter((n) => n === b.classNo || (n.endsWith(b.classNo!) && /^[A-Z]+$/.test(n.slice(0, -b.classNo!.length)))) : [];
  const name = ends.length > 1 ? ends.find((n) => n[0] === b.lessonType?.[0]) ?? ends[0] : ends[0] ?? (names.length === 1 ? names[0] : undefined);
  return name ? classes[name] : undefined;
};
