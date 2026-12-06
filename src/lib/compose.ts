/**
 * Builds the runtime programme objects from the layered data in shared/data.
 *
 * Rules run from general to specific, and each layer only adds what the one below it
 * doesn't already say:
 *
 *   1. University  every degree is 160 units; six GE pillars; unrestricted electives
 *                  fill whatever the other buckets leave.
 *   2. Faculty     the faculty's common curriculum. Pillar slots take the course the degree
 *                  names (CS1101S for Digital Literacy) or any course from the pillar's GE list.
 *   3. Degree      the plain degree: its programme buckets and sample plan.
 *   4. College     a modifier for students in a college (NUS College): its courses replace
 *                  some common-curriculum slots, it may waive a course (NTW clears IS2101),
 *                  and programmes with waiver (double degrees, XDPs) read fewer electives.
 *   5. Double degree  general DDP rules, for any two degrees: GE pillars are read once, one
 *                  common curriculum if both degrees share a faculty, no second set of
 *                  unrestricted electives, and up to 40% of the second degree may double
 *                  count. An official pairing (double-degrees/*.json) adds its own cap,
 *                  exemptions and course lists on top.
 *
 *   6. Second major / minor  written like a degree's programme buckets, and composed by the same
 *                  parts builder as a second degree: every add-on programme is a set of parts
 *                  (cards), each with its rows.
 *
 * Pathways (NOC) are applied later, in buildPlanMajor.
 */
import { RULES } from './rules';
import officialDdps from '@shared/data/rules/double-degree-programmes.json';
import type {
  CollegeOverlay, CommonRowDef, DegreeProfile, DoubleDegreePair, FacultyProfile, Major,
  MajorCategory, Module, ProgrammeProfile, RequirementRule, SecondaryProgramme, WaivedModule,
} from '@shared/types';
import { applyPwwWaiver, matchesFulfiller, termUnits } from './studyPlan';
import { generatePlan, type PlanContext } from './generate';
import { bridgingInfo, bridgingNeeds } from './prereqs';
export { isPartId, partId, partOfRule, partsOf, programmeOfPart } from './parts';
import { COURSES as KNOWN } from './courses';


const values = <T>(files: Record<string, unknown>) => Object.values(files).map((m) => (m as { default: T }).default);
const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));

const FACULTIES = byId(values<FacultyProfile>(import.meta.glob('../../shared/data/faculties/*.json', { eager: true })));
const DEGREES = byId(values<DegreeProfile>(import.meta.glob('../../shared/data/degrees/*.json', { eager: true })));
const COLLEGES = byId(values<CollegeOverlay>(import.meta.glob('../../shared/data/colleges/*.json', { eager: true })));
const PAIRS = values<DoubleDegreePair>(import.meta.glob('../../shared/data/double-degrees/*.json', { eager: true }));
const PROGRAMMES: Record<ProgrammeProfile['kind'], Map<string, ProgrammeProfile>> = {
  'second-major': byId(values<ProgrammeProfile>(import.meta.glob('../../shared/data/second-majors/*.json', { eager: true }))),
  minor: byId(values<ProgrammeProfile>(import.meta.glob('../../shared/data/minors/*.json', { eager: true }))),
};

export const UE_ID = 'unrestricted-electives';
const UE_CATEGORY: MajorCategory = { id: UE_ID, label: 'Unrestricted Electives', color: '#e6e2f5' };
const unitsOf = (row: { units?: number; count?: number }) => row.units ?? (row.count ?? 1) * RULES.unitsPerCourse;
const literal = (code: string) => !code.endsWith('*');

export const listDegrees = (): DegreeProfile[] => [...DEGREES.values()];
export const getDegree = (id: string | null | undefined) => (id ? DEGREES.get(id) ?? null : null);
export const getFaculty = (id: string) => FACULTIES.get(id) ?? null;
export const listColleges = (): CollegeOverlay[] => [...COLLEGES.values()];
export const getCollege = (id: string | null | undefined) => (id ? COLLEGES.get(id) ?? null : null);
/** What a college replaces in a faculty's common curriculum: the faculty's own entry, else the general one. */
export const collegeOverlayFor = (college: CollegeOverlay | null | undefined, facultyId: string) => college?.faculties[facultyId] ?? college?.faculties.default;
/** The Home tab stores the college's name; the planner uses its id. */
export const collegeIdFromHome = (name: string | null | undefined): string | null =>
  listColleges().find((c) => c.id === name || c.homeNames.some((n) => n.toLowerCase() === String(name ?? '').trim().toLowerCase()))?.id ?? null;

/* ---------------------------------------------------------------- 2. faculty common curriculum */

export interface CommonRow {
  slot: string;
  pillar?: string;
  name: string;
  fulfilledBy: string[];
  count?: number;
  units: number;
  degreeCourse: boolean;
  /** units already counted in a programme bucket (not in the common curriculum's target) */
  countsIn?: string;
}

const pillarOf = (row: CommonRowDef) => row.pillar ?? (RULES.pillars.some((p) => p.id === row.slot) ? row.slot : undefined);

/** The faculty's common curriculum as this degree reads it. */
export const commonRows = (degree: DegreeProfile, faculty: FacultyProfile): CommonRow[] => faculty.rows.map((row) => {
  const pillar = pillarOf(row);
  const generic = RULES.pillars.find((p) => p.id === pillar);
  const fill = degree.pillars[row.slot];
  const fulfilledBy = fill?.fulfilledBy ?? row.fulfilledBy ?? generic?.fulfilledBy ?? [];
  const listName = `${generic?.label ?? row.slot} (${fulfilledBy.map((f) => f.replace('*', '')).join(' / ')})`;
  return {
    slot: row.slot, pillar, fulfilledBy,
    name: fill?.name ?? (fill ? listName : row.name ?? listName),
    ...(row.count ? { count: row.count } : {}),
    units: unitsOf(row),
    degreeCourse: !!(fill?.degreeCourse ?? row.degreeCourse),
    ...(fill?.countsIn ? { countsIn: fill.countsIn } : {}),
  };
});

const toRule = (row: CommonRow, extra: Partial<RequirementRule>): RequirementRule => ({
  name: row.name, fulfilledBy: row.fulfilledBy, ...(row.count ? { count: row.count } : {}), ...extra,
});

/* ---------------------------------------------------------------- 3 + 4. degree with college */

/** Every course a piece of data names (a degree, a college, a programme), with its title and units
 * from the course list (a module read over several semesters: its units in each): the data itself never repeats them. */
const catalogCache = new WeakMap<object, Record<string, Module>>();
const catalogFrom = (data: object | null | undefined): Record<string, Module> => {
  if (!data) return {};
  if (!catalogCache.has(data)) {
    const codes = new Set<string>();
    const walk = (x: unknown) => {
      if (typeof x === 'string') { if (KNOWN[x]) codes.add(x); }
      else if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (KNOWN[k]) codes.add(k); walk(v); }
    };
    walk(data);
    catalogCache.set(data, Object.fromEntries([...codes].map((code) => [code, { code, name: KNOWN[code].name, mcs: termUnits(code, KNOWN[code].mcs ?? RULES.unitsPerCourse) }])));
  }
  return catalogCache.get(data)!;
};
const nameIn = (catalogs: Record<string, Module>[], code: string) => catalogs.map((c) => c[code]?.name).find(Boolean) ?? code;

/** A plain degree, optionally with a college modifier, as the planner's Major. */
// the data never changes while the app runs: compose each combination once, and generate its sample
// plan only when something asks for the plan (lists of degrees don't)
const outlines = new Map<string, Major | null>();
const composed = new Map<string, Major | null>();
/** A degree's buckets and rows, without a sample plan (for lists: Explore, the degree picker). */
export const composeOutline = (degreeId: string, collegeId: string | null = null, opts: { doubleDegree?: boolean } = {}): Major | null => {
  const key = `${degreeId}|${collegeId}|${!!opts.doubleDegree}`;
  if (!outlines.has(key)) outlines.set(key, composeUncached(degreeId, collegeId, opts));
  return outlines.get(key)!;
};
/** A degree with its generated sample plan. */
export const composeMajor = (degreeId: string, collegeId: string | null = null, opts: { doubleDegree?: boolean } = {}): Major | null => {
  const key = `${degreeId}|${collegeId}|${!!opts.doubleDegree}`;
  if (!composed.has(key)) {
    const outline = composeOutline(degreeId, collegeId, opts);
    composed.set(key, outline && withPlan(outline, planContext(outline)));
  }
  return composed.get(key)!;
};
const composeUncached = (degreeId: string, collegeId: string | null, opts: { doubleDegree?: boolean }): Major | null => {
  const degree = getDegree(degreeId);
  const faculty = degree && getFaculty(degree.faculty);
  if (!degree || !faculty) return null;
  const college = getCollege(collegeId);
  const rules = collegeOverlayFor(college, faculty.id);
  let rows = commonRows(degree, faculty);
  // a college course that can also fill a degree slot (Acacia's UTC2851 for CS1010)
  for (const [slot, extra] of Object.entries(getCollege(collegeId)?.slotExtras ?? {})) {
    rows = rows.map((r) => (r.slot === slot && r.fulfilledBy.some((f) => extra.ifAny.some((x) => matchesFulfiller(x, f) || matchesFulfiller(f, x)))
      ? { ...r, fulfilledBy: [...new Set([...r.fulfilledBy, ...extra.add])] } : r));
  }
  const collegeRules: RequirementRule[] = [];
  let collegeUnits = 0;
  const autoWaived: Major['autoWaivedModules'] = [];
  if (college && rules) {
    // a slot the college fills drops out, unless the degree's own course fills it and the college
    // accepts that course for its row (BT1101 for Reasoning with Data, CS1101S for NPS)
    const absorbs = new Set(college.rows.flatMap((r) => (r.degreeSlot ? [r.degreeSlot] : [])));
    rows = rows.filter((r) => !rules.replaces.includes(r.slot) || (r.degreeCourse && absorbs.has(r.slot)));
    for (const row of college.rows) {
      const own = row.degreeSlot ? rows.find((r) => r.slot === row.degreeSlot && r.degreeCourse) : undefined;
      if (own && row.whenDegreeCourse === 'drop') continue;
      collegeRules.push({
        name: row.name, categoryId: college.category.id,
        fulfilledBy: own ? [...row.fulfilledBy, ...own.fulfilledBy] : row.fulfilledBy,
        ...(row.count ? { count: row.count } : {}),
        ...(row.id === 'mc' && rules.culturesConnections ? { culturesConnections: rules.culturesConnections } : {}),
        ...(row.display ? { display: row.display } : {}),
        ...(row.excludedCodes ? { excludedCodes: row.excludedCodes } : {}),
        ...(row.noSuggest ? { noSuggest: true } : {}),
      });
      if (!own) collegeUnits += unitsOf(row);
    }
    // courses the college clears (NTW stands in for IS2101 and ES2002)
    for (const code of rules.waives ?? []) {
      const rule = degree.requirements.find((r) => r.fulfilledBy.includes(code))
        ?? (rows.some((r) => r.fulfilledBy.includes(code)) ? { categoryId: faculty.common.id } : null);
      if (rule) autoWaived.push({ code, name: nameIn([catalogFrom(degree), catalogFrom(college)], code), mcs: KNOWN[code]?.mcs ?? RULES.unitsPerCourse, categoryId: rule.categoryId ?? faculty.common.id, reason: college.waivedBy?.[code] });
    }
  }
  const common: MajorCategory = { ...faculty.common, mcTarget: rows.reduce((n, r) => n + (r.countsIn ? 0 : r.units), 0) };
  const categories: MajorCategory[] = [
    common,
    ...degree.categories,
    ...(college && rules ? [{ ...college.category, mcTarget: collegeUnits }] : []),
    UE_CATEGORY,
  ];
  let major: Major = {
    id: degree.id, degreeId: degree.id, collegeId: college && rules ? college.id : null, facultyId: faculty.id,
    label: degree.label, school: degree.school ?? faculty.label, batches: degree.batches,
    totalMcTarget: RULES.degreeUnits,
    categories,
    requirements: [...rows.map((r) => toRule(r, { categoryId: common.id })), ...degree.requirements, ...collegeRules],
    ...(degree.focusAreas ? { focusAreas: degree.focusAreas } : {}),
    ...(degree.breadthDepth ? { breadthDepth: degree.breadthDepth } : {}),
    ...(degree.programmeElectives ? { programmeElectives: degree.programmeElectives } : {}),
    ...(degree.sameSemesterGroups ? { sameSemesterGroups: degree.sameSemesterGroups } : {}),
    ...(degree.requirementStatus ? { requirementStatus: degree.requirementStatus } : {}),
    ...(degree.businessMajors ? { businessMajors: degree.businessMajors } : {}),
    ...(degree.businessInternships ? { businessInternships: degree.businessInternships } : {}),
    moduleCatalog: { ...catalogFrom(college), ...catalogFrom(degree) },
    defaultPlan: [],
    defaultWaivedModules: degree.defaultWaivedModules ?? [],
    autoWaivedModules: autoWaived,
  };
  // a programme with waiver (an XDP such as DSE, or any double degree) reads fewer college electives
  const pww = college?.pww;
  if (pww && rules && (((degree.xdp || degree.pww) && pww.appliesTo.includes('xdp')) || (opts.doubleDegree && pww.appliesTo.includes('double-degree')))) {
    major = applyPwwWaiver(major, pww.waivers);
  }
  major = withRemainderUe(major);
  // the sample plan is generated from the requirements, never stored
  return major;
};

/** Attach a generated sample plan, with catalogue entries for every course it picked. */
export const withPlan = (major: Major, ctx: PlanContext): Major => {
  const plan = generatePlan(major, ctx);
  const catalog = { ...major.moduleCatalog };
  for (const e of plan) {
    if (!catalog[e.moduleCode]) catalog[e.moduleCode] = { code: e.moduleCode, name: e.moduleCode.startsWith('UE') ? 'Unrestricted Elective' : KNOWN[e.moduleCode]?.name ?? e.moduleCode, mcs: ctx.units(e.moduleCode) };
  }
  // a course needing "the A-level subject OR a bridging course" (MA1521: A-level maths or MA1301)
  // lists the bridging course as waived, on that course's card ("Waived −4", target unchanged;
  // ES1000 is 0 units, so nothing comes off). See bridgingNeeds.
  const waived = major.defaultWaivedModules ?? [];
  const cardOf = new Map(plan.map((e) => [e.moduleCode, e.categoryId]));
  const extra = bridgingNeeds(plan.map((e) => e.moduleCode), waived.map((w) => w.code))
    .map(({ code, neededBy }) => ({ code, ...bridgingInfo(code), categoryId: cardOf.get(neededBy)!, autoSource: 'prerequisite' }));
  return { ...major, defaultPlan: plan, moduleCatalog: catalog, ...(extra.length ? { defaultWaivedModules: [...waived, ...extra] } : {}) };
};

/** What the sample plan generator needs for a composed (or built) degree. */
export const planContext = (major: Major, extra: Partial<PlanContext> & { secondId?: string | null } = {}): PlanContext => {
  const degree = getDegree(major.degreeId ?? major.id);
  const second = getDegree(extra.secondId ?? null);
  const college = getCollege(major.collegeId ?? null);
  const catalogs = [major.moduleCatalog, ...(extra.secondaries ?? []).map((p) => p.moduleCatalog ?? {})];
  return {
    recommended: [...(degree?.recommended ?? []), ...(second?.recommended ?? []), ...(college?.recommended ?? []), ...(RULES.recommended ?? [])],
    terms: { ...(second?.terms ?? {}), ...(degree?.terms ?? {}) },
    softTerms: college?.terms ?? {},
    // (a module read over several semesters: its units in each)
    units: (code) => termUnits(code, KNOWN[code]?.mcs ?? catalogs.map((c) => c[code]?.mcs).find((u) => u !== undefined) ?? (code.startsWith('UEH') ? 2 : 4)),
    // courses offered this year first, so a plan picks what students can actually read
    known: [...new Set([...Object.keys(KNOWN).filter((c) => !KNOWN[c].x), ...catalogs.flatMap((c) => Object.keys(c)), ...Object.keys(KNOWN)])],
    waived: [...(major.defaultWaivedModules ?? []), ...(major.autoWaivedModules ?? [])].map((w) => w.code),
    ...extra,
  };
};

/** Unrestricted electives are whatever the degree total leaves after every other bucket. */
export const withRemainderUe = (major: Major): Major => {
  const others = major.categories.filter((c) => c.id !== UE_ID).reduce((n, c) => n + (c.mcTarget ?? 0), 0);
  return { ...major, categories: major.categories.map((c) => (c.id === UE_ID ? { ...c, mcTarget: Math.max(0, major.totalMcTarget - others) } : c)) };
};

/* ---------------------------------------------------------------- 5. double degree */

export const findPair = (homeId: string, secondId: string) => PAIRS.find((p) => p.degrees[0] === homeId && p.degrees[1] === secondId) ?? null;
/** The official double degree programme two degrees belong to (Business + Engineering), either way round. */
export const officialProgrammeOf = (a: string, b: string) => officialDdps.programmes.find((p) =>
  (p.sides[0].includes(a) && p.sides[1].includes(b)) || (p.sides[0].includes(b) && p.sides[1].includes(a))) ?? null;
export const isOfficialPair = (a: string, b: string) => !!(findPair(a, b) ?? findPair(b, a) ?? officialProgrammeOf(a, b));
/** Old saved plans stored the pairing's id; the planner now stores the second degree's id. */
export const LEGACY_DDP_IDS: Record<string, string> = Object.fromEntries(PAIRS.map((p) => [p.id, p.degrees[1]]));

/** Rows for a bucket the degree data describes only through its sample plan (CS Foundation)
 * or its elective lists (Breadth & Depth, programme electives). */
const rowsFromBucket = (d: DegreeProfile, c: MajorCategory): RequirementRule[] => {
  const units = c.mcTarget ?? 0;
  // a units bucket never takes a course another bucket of the degree names (CS3230 is CS Foundation)
  const elsewhere = [...new Set([...d.requirements.filter((r) => r.categoryId !== c.id).flatMap((r) => r.fulfilledBy.filter(literal)),
    ...(composeMajor(d.id)?.defaultPlan ?? []).filter((e) => e.categoryId !== c.id).map((e) => e.moduleCode)])];
  if (d.breadthDepth?.categoryId === c.id) {
    const pool = [...new Set([...(d.focusAreas ?? []).flatMap((a) => [...a.primaries, ...(a.electives ?? [])]), ...d.breadthDepth.industryExperience.courses])];
    return [{ name: `${c.label} (${units} AU)`, fulfilledBy: pool.filter((x) => !elsewhere.includes(x)), minUnits: units, categoryId: c.id }];
  }
  if (d.programmeElectives?.categoryId === c.id) {
    const pool = [...new Set(d.programmeElectives.categories.flatMap((x) => x.courses))];
    return [{ name: `${c.label} (${units} AU)`, fulfilledBy: pool.filter((x) => !elsewhere.includes(x)), minUnits: units, categoryId: c.id }];
  }
  return (composeMajor(d.id)?.defaultPlan ?? []).filter((e) => e.categoryId === c.id)
    .map((e) => ({ name: `${KNOWN[e.moduleCode]?.name ?? e.moduleCode} (${e.moduleCode})`, fulfilledBy: [e.moduleCode], categoryId: c.id }));
};

/** A programme's buckets as parts (cards) with their rows: the same for a second degree, a second
 * major and a minor. A bucket without rows of its own takes them from its course lists. */
const programmeParts = (p: DegreeProfile | ProgrammeProfile, label: (c: MajorCategory) => string) => {
  const groups: NonNullable<SecondaryProgramme['groups']> = [];
  const requirements: RequirementRule[] = [];
  for (const c of p.categories) {
    if (c.id === UE_ID) continue;
    groups.push({ id: c.id, label: label(c), units: c.mcTarget ?? 0, ...(c.color ? { color: c.color } : {}) });
    const own = p.requirements.filter((x) => x.categoryId === c.id);
    for (const r of own.length || !('pillars' in p) ? own : rowsFromBucket(p, c)) {
      const { categoryId: _drop, ...rest } = r;
      requirements.push({ ...rest, group: c.id });
    }
  }
  return { groups, requirements };
};

/** Names for the literal codes a programme's rows list. */

const KIND_LABEL: Record<ProgrammeProfile['kind'], string> = { 'second-major': '2nd Major', minor: 'Minor' };

/** A second major or minor, built by the same parts builder as a second degree. */
export const composeProgramme = (kind: ProgrammeProfile['kind'], id: string): SecondaryProgramme | null => {
  const p = PROGRAMMES[kind].get(id);
  if (!p) return null;
  const single = p.categories.length === 1;
  const { groups, requirements } = programmeParts(p, (c) => `${single ? p.label : c.label} (${KIND_LABEL[kind]})`);
  return {
    id: p.id, label: p.label, kind,
    mcTarget: groups.reduce((n, g) => n + g.units, 0),
    groups, requirements,
    moduleCatalog: catalogFrom(requirements),
    ...(p.school ? { school: p.school } : {}),
    ...(p.admission ? { admission: p.admission } : {}),
    ...(p.sourceUrl ? { sourceUrl: p.sourceUrl } : {}),
    ...(p.reviewedOn ? { reviewedOn: p.reviewedOn } : {}),
    notes: p.notes ?? '',
    requirementStatus: p.requirementStatus ?? 'partial',
    ...(p.excludedDegrees ? { excludedPrimaryIds: p.excludedDegrees } : {}),
  };
};

// Editorial shortcuts shown first, not an enrolment ranking (NUS does not publish one).
const FEATURED = ['management', 'economics', 'data-analytics', 'mathematics', 'statistics', 'psychology', 'entrepreneurship', 'public-health', 'quantitative-finance', 'interactive-media-development'];
export const listProgrammes = (kind: ProgrammeProfile['kind']): SecondaryProgramme[] => [...PROGRAMMES[kind].keys()]
  .flatMap((id) => composeProgramme(kind, id) ?? [])
  .sort((a, b) => {
    const rank = (id: string) => { const i = FEATURED.indexOf(id); return i < 0 ? 999 : i; };
    return rank(a.id) - rank(b.id) || a.label.localeCompare(b.label);
  });
/** The second degree of a double degree, under the general DDP rules plus any official pairing. */
export const composeDoubleDegree = (homeId: string, secondId: string, collegeId: string | null = null): SecondaryProgramme | null => {
  const home = getDegree(homeId), second = getDegree(secondId);
  if (!home || !second || home.id === second.id) return null;
  const faculty = getFaculty(second.faculty);
  if (!faculty) return null;
  const pair = findPair(home.id, second.id);
  const official = isOfficialPair(home.id, second.id);
  const college = getCollege(collegeId);
  // the college modifies the student's own (home) faculty; its waivers also clear the second degree's courses (NTW for ES2002)
  const collegeWaives = collegeOverlayFor(college, home.faculty) ? collegeOverlayFor(college, second.faculty)?.waives ?? [] : [];
  const groups: NonNullable<SecondaryProgramme['groups']> = [];
  const requirements: RequirementRule[] = [];
  const waived: NonNullable<SecondaryProgramme['waivedModules']> = [];
  const catalogs = [catalogFrom(second), catalogFrom(pair), catalogFrom(college)];
  const waive = (code: string, reason: string) => {
    if (!waived.some((w) => w.code === code)) waived.push({ code, name: nameIn(catalogs, code), mcs: KNOWN[code]?.mcs ?? RULES.unitsPerCourse, reason });
  };
  // the second degree's common curriculum, unless both degrees share a faculty (read once)
  if (!(RULES.doubleDegree.sameFacultyCommonOnce && home.faculty === second.faculty)) {
    const rows = commonRows(second, faculty);
    // GE pillars are read once, in the home degree: a pillar read from a GE list drops out. A course
    // the degree names for a pillar (CS1101S, DAO1704) is still part of its programme, so it stays
    // unless the official guide exempts it.
    const kept = rows.filter((r) => !(RULES.doubleDegree.pillarsOnce && r.pillar && !r.degreeCourse));
    const units = kept.reduce((n, r) => n + (r.countsIn ? 0 : r.units), 0);
    if (units > 0) {
      groups.push({ id: faculty.common.id, label: faculty.common.label, units, color: faculty.common.color });
      for (const r of kept) requirements.push(toRule(r, { group: faculty.common.id }));
    }
  }
  // a part named like one of the first degree's buckets (Math & Sciences) says which degree it is
  const homeLabels = new Set([...(composeOutline(home.id)?.categories ?? []).map((c) => c.label)]);
  const own = programmeParts(second, (c) => (homeLabels.has(c.label) ? `${c.label} (${second.label})` : c.label));
  groups.push(...own.groups);
  requirements.push(...own.requirements);
  const parts = pair?.secondParts ? groups.filter((g) => pair.secondParts!.includes(g.id)) : groups;
  const inParts = (r: RequirementRule) => parts.some((g) => g.id === r.group);
  const rules = requirements.filter(inParts).map((r) => {
    const add = pair?.rowExtras?.[r.name] ?? [], drop = pair?.rowRemovals?.[r.name] ?? [], eq = pair?.rowEquivalents?.[r.name];
    if (!add.length && !drop.length && !eq) return r;
    return { ...r, fulfilledBy: [...r.fulfilledBy.filter((c) => !drop.includes(c)), ...add], ...(eq ? { equivalentGroups: [...(r.equivalentGroups ?? []), ...eq] } : {}) };
  });
  const named = new Set(rules.flatMap((r) => r.fulfilledBy));
  for (const code of pair?.exempt ?? []) if (named.has(code)) waive(code, 'Exempted in the official double degree guide');
  for (const code of collegeWaives) if (named.has(code) && college) waive(code, college.waivedBy?.[code] ?? college.label);
  const mcTarget = parts.reduce((n, g) => n + g.units, 0);
  // general rule: up to 40% of the second degree, in whole courses; courses both degrees name may count twice
  const cap = pair?.doubleCountCap ?? Math.floor((mcTarget * RULES.doubleDegree.doubleCountShare) / RULES.unitsPerCourse) * RULES.unitsPerCourse;
  // without an official list, the courses both degrees require may count twice (MA1521 for CS and BAIS)
  const required = (d: DegreeProfile, major: Major | null, cats: Set<string>) => new Set([
    ...(major?.requirements ?? []).filter((r) => !r.categoryId || cats.has(r.categoryId)).flatMap((r) => r.fulfilledBy.filter(literal)),
    ...(composeMajor(d.id)?.defaultPlan ?? []).filter((e) => cats.has(e.categoryId) && !(d.programmeElectives?.categoryId === e.categoryId || d.breadthDepth?.categoryId === e.categoryId)).map((e) => e.moduleCode),
  ]);
  const homeMajor = composeMajor(home.id);
  const homeCodes = required(home, homeMajor, new Set((homeMajor?.categories ?? []).map((c) => c.id).filter((id) => id !== UE_ID)));
  const secondCodes = new Set([...named].filter(literal));
  for (const code of required(second, null, new Set(parts.map((g) => g.id)))) secondCodes.add(code);
  const shared = [...secondCodes].filter((c) => homeCodes.has(c));
  const businessMajors = second.businessMajors?.filter((m) => !(pair?.excludeBusinessMajors ?? []).includes(m));
  return {
    id: second.id,
    label: `${second.label} (DDP${official ? '' : ', unofficial'})`,
    kind: 'double-degree',
    ...(official ? {} : { unofficial: true }),
    ...(pair ? { officialPairId: pair.id } : {}),
    mcTarget,
    groups: parts,
    requirements: rules,
    moduleCatalog: { ...catalogFrom(second), ...catalogFrom(pair) },
    primaryIds: [home.id],
    doubleCountCap: cap,
    doubleCountCodes: pair?.doubleCountCodes ?? shared,
    ...(pair?.primarySubstitutes ? { primarySubstitutes: pair.primarySubstitutes } : {}),
    ...(pair?.unitCaps ? { unitCaps: pair.unitCaps } : {}),
    ...(pair?.csElectiveCodes ? { csElectiveCodes: pair.csElectiveCodes, maxCsElectives: pair.maxCsElectives, csElectiveExtra: pair.csElectiveExtra } : {}),
    ...(pair?.bizElectiveCodes ? { bizElectiveCodes: pair.bizElectiveCodes } : {}),
    ...(pair?.homeTheses ? { homeTheses: pair.homeTheses } : {}),
    ...(businessMajors ? { businessMajors } : {}),
    ...(second.businessInternships ? { businessInternships: second.businessInternships } : {}),
    ...(waived.length ? { waivedModules: waived } : {}),
    school: faculty.label,
    sourceUrl: pair?.sourceUrl ?? (official ? officialDdps.sourceUrl : RULES.doubleDegree.sourceUrl),
    reviewedOn: pair?.reviewedOn,
    notes: pair?.notes ?? '',
    requirementStatus: second.requirementStatus ?? 'partial',
  };
};

export type { WaivedModule };
