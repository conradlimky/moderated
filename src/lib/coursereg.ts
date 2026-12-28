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
