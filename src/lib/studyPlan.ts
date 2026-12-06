import { COURSES } from './courses';
import { fromFocusAreas, specialisationStatuses } from './specialisations';
import { normalizeSpecialProgrammes, getNocDuration, getMceWaiverCount } from '@shared/pathways';
import type {
  Major,
  StudentSemester,
  PlacedModule,
  WaivedModule,
  RequirementRule,
  NocDuration,
  SpecialProgramme,
  DefaultPlanEntry,
} from '@shared/types';

export const semesterLabel = (year: number, sem: number): string => {
  if (sem === 1) return `Y${year}S1`;
  if (sem === 2) return `Y${year}S2`;
  if (sem === 3) return `Y${year}ST1`;
  if (sem === 4) return `Y${year}ST2`;
  return `Y${year}S${sem}`;
};

/** Order inside a year: Sem 1, Special Term 1, Sem 2, Special Term 2. */
const SEM_RANK: Record<number, number> = { 1: 0, 3: 1, 2: 2, 4: 3 };
export const termRank = (year: number, sem: number): number => year * 4 + (SEM_RANK[sem] ?? sem);
export const compareTerms = (a: { year: number; sem: number }, b: { year: number; sem: number }): number =>
  termRank(a.year, a.sem) - termRank(b.year, b.sem);

/** Courses read across consecutive regular semesters, their units split evenly: NUS College's Impact
 * Experience Project is 8 AU over four (placed in Y1S2, 2 AU there and in Y2S1, Y2S2 and Y3S1). */
const SPANNING = [{ match: /^NEP\d{4}/, terms: 4, units: 8 }];
const spanning = (code: string) => SPANNING.find((s) => s.match.test(code));
export const spanOf = (code: string): number => spanning(code)?.terms ?? 1;
/** A module's units over its whole span (what the other tabs count it as). */
export const fullUnits = (code: string, units: number): number => spanning(code)?.units ?? units;
/** A module's units in one semester it sits in. */
export const termUnits = (code: string, units: number): number => { const s = spanning(code); return s ? s.units / s.terms : units; };

/** Place a spanning course in its start term and the following regular semesters. */
export const placeSpanning = (
  semesters: StudentSemester[],
  year: number,
  sem: number,
  module: PlacedModule,
  insertBeforeCode?: string,
): StudentSemester[] => {
  const cleared = semesters.map((s) => ({ ...s, modules: s.modules.filter((m) => m.code !== module.code) }));
  module = { ...module, mcs: termUnits(module.code, module.mcs) };
  const start = termRank(year, sem);
  const later = cleared.filter((s) => (s.sem === 1 || s.sem === 2) && termRank(s.year, s.sem) > start)
    .sort(compareTerms).slice(0, spanOf(module.code) - 1);
  const targets = new Set([`${year}-${sem}`, ...later.map((s) => `${s.year}-${s.sem}`)]);
  return cleared.map((s) => {
    if (!targets.has(`${s.year}-${s.sem}`)) return s;
    const modules = [...s.modules];
    const at = s.year === year && s.sem === sem && insertBeforeCode ? modules.findIndex((m) => m.code === insertBeforeCode) : -1;
    if (at >= 0) modules.splice(at, 0, module); else modules.push(module);
    return { ...s, modules };
  });
};

export const createEmptySemesters = (): StudentSemester[] =>
  [1, 2, 3, 4].flatMap((year) => [1, 2].map((sem) => ({ year, sem, modules: [] })));

export type PlanTemplate = 'standard' | 'poly-accelerated' | 'poly-balanced';

export const getPlanTemplateEntries = (
  major: Major,
  template: PlanTemplate = 'standard',
): DefaultPlanEntry[] => {
  if (template === 'standard') {
    return major.defaultPlan;
  }

  // Both polytechnic plans drop generic unrestricted electives (pre-satisfied by 20 AU Poly APCs)
  const nonGenericEntries = major.defaultPlan.filter(
    (entry) => entry.categoryId !== 'unrestricted-electives' && !entry.moduleCode.startsWith('GEN'),
  );

  if (template === 'poly-balanced') {
    return nonGenericEntries;
  }

  // poly-accelerated (3.5 years / 7 semesters)
  // Shift courses scheduled in Year 4 Semester 2 to Year 4 Semester 1 or appropriate earlier slot
  const y4s2Entries = nonGenericEntries.filter((e) => e.year === 4 && e.sem === 2);
  const otherEntries = nonGenericEntries.filter((e) => !(e.year === 4 && e.sem === 2));

  if (major.id === 'computer-science' && major.collegeId) {
    // Y4S2 has NHS2030 and NST2015 -> both move to Y4S1 (making Y4S1 20 AU)
    return [
      ...otherEntries,
      ...y4s2Entries.map((e) => ({ ...e, year: 4, sem: 1 })),
    ];
  }

  if (major.id === 'artificial-intelligence' && major.collegeId) {
    // Y4S2 has NHS2030 and NST2015.
    // Move NST2015 to Y3S1 (which has space since GEN2001 was removed), and NHS2030 to Y4S1 (making Y4S1 20 AU)
    return [
      ...otherEntries,
      ...y4s2Entries.map((e) => {
        if (e.moduleCode === 'NST2015') return { ...e, year: 3, sem: 1 };
        return { ...e, year: 4, sem: 1 };
      }),
    ];
  }

  // For business-ai-systems-nusc, business-analytics-nusc, information-security-nusc:
  // NST2015 moves to Y2S2 (which had GEN2001/GEN2002 removed), and remaining Y4S2 courses move to Y4S1 (making Y4S1 20 AU)
  return [
    ...otherEntries,
    ...y4s2Entries.map((e) => {
      if (e.moduleCode === 'NST2015') return { ...e, year: 2, sem: 2 };
      return { ...e, year: 4, sem: 1 };
    }),
  ];
};

export const defaultPlanToSemesters = (
  major: Major,
  options: { lockedOnly?: boolean; template?: PlanTemplate } = {},
): StudentSemester[] => {
  const planEntries = options.template
    ? getPlanTemplateEntries(major, options.template)
    : major.defaultPlan;
  // a plan past Year 4 (a double degree) brings its years with it
  const semesters = createEmptySemesters();
  for (let y = 5; y <= Math.max(4, ...planEntries.map((e) => e.year)); y++) for (const sem of [1, 2]) semesters.push({ year: y, sem, modules: [] });
  for (const entry of planEntries) {
    if (options.lockedOnly && !entry.locked) continue;
    const sem = semesters.find((s) => s.year === entry.year && s.sem === entry.sem);
    if (!sem) continue;
    const mod = major.moduleCatalog[entry.moduleCode];
    if (!mod) continue;
    sem.modules.push({ ...mod, mcs: termUnits(mod.code, mod.mcs), categoryId: entry.categoryId });
  }
  return semesters;
};

export const upsertModule = (
  semesters: StudentSemester[],
  year: number,
  sem: number,
  module: PlacedModule,
  insertBeforeCode?: string,
): StudentSemester[] => {
  const withoutModule = semesters.map((s) => ({
    ...s,
    modules: s.modules.filter((m) => m.code !== module.code),
  }));
  return withoutModule.map((s) => {
    if (s.year !== year || s.sem !== sem) return s;
    const modules = [...s.modules];
    const insertIndex = insertBeforeCode
      ? modules.findIndex((m) => m.code === insertBeforeCode)
      : -1;
    if (insertIndex >= 0) modules.splice(insertIndex, 0, module);
    else modules.push(module);
    return { ...s, modules };
  });
};

export const removeModule = (
  semesters: StudentSemester[],
  moduleCode: string,
  target?: { year: number; sem: number },
): StudentSemester[] =>
  semesters.map((s) => {
    if (target && (s.year !== target.year || s.sem !== target.sem)) return s;
    return { ...s, modules: s.modules.filter((m) => m.code !== moduleCode) };
  });

export const renameModule = (
  semesters: StudentSemester[],
  oldCode: string,
  updates: PlacedModule,
): StudentSemester[] =>
  semesters.map((s) => ({
    ...s,
    modules: s.modules.map((m) => (m.code === oldCode ? { ...m, ...updates } : m)),
  }));

/** Moves a module and any same-semester linked modules together as one group.
 * The module being moved stays first in the target semester; linked modules are
 * appended after it so the semester order stays stable and predictable. */
export const moveLinkedModules = (
  major: Major,
  semesters: StudentSemester[],
  year: number,
  sem: number,
  module: PlacedModule,
  insertBeforeCode?: string,
): StudentSemester[] => {
  const group = major.sameSemesterGroups?.find((codes) => codes.includes(module.code));
  if (spanOf(module.code) > 1) return placeSpanning(semesters, year, sem, module, insertBeforeCode);
  const codesToMove = group ? [module.code, ...group.filter((code) => code !== module.code)] : [module.code];
  let next = semesters;

  for (const code of codesToMove) {
    const currentModule = code === module.code
      ? module
      : next.flatMap((semester) => semester.modules).find((placed) => placed.code === code);
    if (!currentModule) continue;
    next = upsertModule(next, year, sem, currentModule, code === module.code ? insertBeforeCode : undefined);
  }

  return next;
};

/** Reassigns a placed module's `categoryId` in place, wherever it's currently
 * scheduled. Used when a manual requirement mapping links a module to a
 * requirement row (see `StudentPlan.requirementMappings`) — without this, a
 * module auto-categorized as Unrestricted Electives on first add (because its
 * code didn't match any `RequirementRule.fulfilledBy`) would stay tagged that
 * way even after being manually linked to satisfy a SoC Common Curriculum
 * requirement, so its AU would count toward the wrong category's target while
 * the requirement checklist shows it fulfilled. No-op if the code isn't
 * currently placed. */
export const recategorizeModule = (
  semesters: StudentSemester[],
  moduleCode: string,
  categoryId: string,
): StudentSemester[] =>
  semesters.map((s) => ({
    ...s,
    modules: s.modules.map((m) => (m.code === moduleCode ? { ...m, categoryId } : m)),
  }));

/** Same as {@link recategorizeModule} but for the waived-modules list, which
 * isn't shaped as `StudentSemester[]`. */
export const recategorizeWaivedModule = (
  waivedModules: WaivedModule[],
  moduleCode: string,
  categoryId: string,
): WaivedModule[] => waivedModules.map((m) => (m.code === moduleCode ? { ...m, categoryId } : m));

/** A course code without its variant letters: ACC1701A, ACC1701B and ACC1701 are one course
 * for requirements (NUSMods lists sections and variants this way). Variants NUSMods gives a different
 * title are different courses (CE2407A Uncertainty Analysis, CE2407B Numerical Methods). */
const baseMemo = new Map<string, string>();
export const courseBase = (code: string): string => {
  let out = baseMemo.get(code);
  if (out === undefined) {
    const c = code.trim().toUpperCase();
    const base = c.replace(/^([A-Z]+\d{4})[A-Z]+$/, '$1');
    out = base === c || !DISTINCT_VARIANTS().has(c) ? base : c;
    baseMemo.set(code, out);
  }
  return out;
};
let distinct: Set<string> | null = null;
const DISTINCT_VARIANTS = () => {
  if (distinct) return distinct;
  const groups = new Map<string, [string, string][]>();
  for (const [code, info] of Object.entries(COURSES)) {
    const base = code.replace(/^([A-Z]+\d{4})[A-Z]+$/, '$1');
    groups.set(base, [...(groups.get(base) ?? []), [code, info.name.trim().toLowerCase()]]);
  }
  distinct = new Set();
  for (const [base, members] of groups) {
    const own = members.find(([code]) => code === base)?.[1] ?? members.find(([code]) => code !== base)?.[1];
    for (const [code, name] of members) if (code !== base && name !== own) distinct.add(code);
    // no base course and the variants differ among themselves: each variant is its own course
    if (!members.some(([code]) => code === base) && new Set(members.map(([, n]) => n)).size > 1) members.forEach(([code]) => distinct!.add(code));
  }
  return distinct;
};

export const sameCourse = (a: string, b: string): boolean => courseBase(a) === courseBase(b);

export const matchesFulfiller = (moduleCode: string, fulfiller: string): boolean =>
  fulfiller.endsWith('*') ? moduleCode.startsWith(fulfiller.slice(0, -1)) : sameCourse(moduleCode, fulfiller);

export const matchesAnyRequirement = (requirements: RequirementRule[], code: string): boolean =>
  requirements.some((req) =>
    !(req.excludedCodes ?? []).some(pattern => matchesFulfiller(code, pattern)) &&
    (req.fulfilledBy.some((fulfiller) => matchesFulfiller(code, fulfiller)) ||
      req.altGroups?.some(group => group.includes(code))),
  );

/**
 * Best-effort category for a module code, derived from the major's own structure:
 * default plan → requirement mapping → Breadth & Depth (focus areas, Industry
 * Experience, CS/IFS/CP depth) → prefix heuristics → Unrestricted Electives. Used
 * to auto-fill the category picker; the user can still override.
 */
export const autoCategoryId = (major: Major, code: string): string => {
  const c = code.trim().toUpperCase();
  const categoryExists = (id: string): string | undefined =>
    major.categories.find((cat) => cat.id === id)?.id;
  const fallback = major.categories[0]?.id ?? '';
  if (!c) return fallback;

  // 0. Courses a double degree files in a specific bucket.
  const hinted = major.categoryHints?.[c] ?? major.categoryHints?.[courseBase(c)];
  if (hinted && categoryExists(hinted)) return hinted;
  // a double degree's course ranges (ACC3*, DBA4*) file under its part, unless the first degree claims the course
  const pattern = major.categoryPatterns?.find(([p]) => matchesFulfiller(c, p));
  const firstDegree = major.defaultPlan.some(e => e.moduleCode === c) || major.requirements.some(r => r.categoryId && r.fulfilledBy.some(f => matchesFulfiller(c, f)));
  if (pattern && !firstDegree && categoryExists(pattern[1])) return pattern[1];

  // 1. Fixed courses the plan already places in a bucket.
  const planned = major.defaultPlan.find((entry) => entry.moduleCode === c);
  if (planned) return planned.categoryId;

  // 1b. NOC courses (starts with ETP or TR) when NOC is declared
  if (categoryExists('noc') && /^(ETP|TR)\d/.test(c)) {
    return 'noc';
  }

  // 2. Courses named by a requirement rule.
  const req = major.requirements.find(
    (r) => r.categoryId && r.fulfilledBy.some((f) => matchesFulfiller(c, f)),
  );
  if (req?.categoryId && categoryExists(req.categoryId)) return req.categoryId;

  // 3. Breadth & Depth: focus-area courses, Industry Experience, or CS/IFS/CP depth.
  const bd = major.breadthDepth;
  if (bd && categoryExists(bd.categoryId)) {
    const inFocusArea = major.focusAreas?.some(
      (a) => a.primaries.includes(c) || a.electives?.includes(c),
    );
    const isIndustryExperience = bd.industryExperience.courses.includes(c);
    const isDepth = bd.allowedPrefixes.some((p) => c.startsWith(p)) && courseLevel(c) >= 3000;
    if (inFocusArea || isIndustryExperience || isDepth) return bd.categoryId;
  }

  // 3b. Programme Electives: named elective categories or specialisation tracks.
  const pe = major.programmeElectives;
  if (pe && categoryExists(pe.categoryId)) {
    const inCategory = pe.categories.some((cat) => cat.courses.includes(c));
    const inSpecialisation = pe.specialisations?.some((s) => s.courses.includes(c));
    if (inCategory || inSpecialisation) return pe.categoryId;
  }

  // 4. Maths & sciences by prefix.
  if (/^(MA|ST|PC|LSM|CM|PH)\d/.test(c)) {
    const math = categoryExists('math-sciences');
    if (math) return math;
  }

  // 5. Anything else is an unrestricted elective.
  return categoryExists('unrestricted-electives') ?? fallback;
};

export interface RequirementStatus {
  name: string;
  fulfilled: boolean;
  categoryId?: string;
  have: number;
  need: number;
  info?: string;
  /** Shown whether or not the row is met (e.g. an NHS that won't clear Cultures & Connections). */
  warning?: string;
}

/** Secondary programmes use the degree's elective space; their progress cards
 * do not reduce that space a second time. NOC-adjusted primary targets still apply. */
export const computeUeTarget = (major: Major): number => {
  const primaryTarget = major.categories
    .filter(cat => cat.id !== 'unrestricted-electives' && !/^(minor|second-major)-/.test(cat.id))
    .reduce((total, cat) => total + (cat.mcTarget ?? 0), 0);
  return Math.max(0, major.totalMcTarget - (primaryTarget - (major.sharedUnits ?? 0)));
};

export const computeRequirements = (
  source: Pick<Major, 'requirements'> & { id?: string },
  semesters: StudentSemester[],
  waivedModules: WaivedModule[] = [],
  requirementMappings: Record<string, string[]> = {},
  pathways: SpecialProgramme[] | SpecialProgramme | null = [],
  /** Exact course selections made by the allocation engine, keyed by row name. */
  selections?: Record<string, string[]>,
): RequirementStatus[] => {
  const specialProgrammes = normalizeSpecialProgrammes(pathways, pathways);
  const nocDuration = getNocDuration(specialProgrammes);
  const eligible = (m: PlacedModule) => !source.id || !m.excludedProgrammeIds?.includes(source.id);
  const plannedCodes = semesters.flatMap((s) => s.modules.filter(eligible).map((m) => m.code));
  const waivedCodes = waivedModules.filter(eligible).map((m) => m.code);
  const allCodes = Array.from(new Set([...plannedCodes, ...waivedCodes]));
  const modulesByCode = new Map([...semesters.flatMap(s => s.modules), ...waivedModules].map(m => [m.code, m]));
  const allocated = new Map<string, Set<string>>();
  return source.requirements.map((req) => {
    // Scanning `allCodes` keeps a mapped-but-removed module dormant: the link
    // survives in the plan, but only counts while the module is placed/waived.
    const mappedCodes = requirementMappings[req.name] ?? [];
    const selected = selections?.[req.name];
    const rowCodes = selected === undefined ? allCodes : allCodes.filter(code => selected.includes(code));
    const used = req.allocationGroup ? allocated.get(req.allocationGroup) ?? new Set<string>() : new Set<string>();
    let matchingCodes = rowCodes.filter(
      (code) =>
        !used.has(code) && !(req.excludedCodes ?? []).some(pattern => matchesFulfiller(code, pattern)) &&
        (req.fulfilledBy.some((fulfiller) => matchesFulfiller(code, fulfiller)) || mappedCodes.includes(code)),
    );
    if (req.name === 'Making Connections') {
      // A placed NEX course is credit; choosing the GEx chip alone is not.
      const gex = rowCodes.find(code => /^NEX\d/.test(code));
      if (gex && !matchingCodes.includes(gex)) matchingCodes.push(gex);
      let gexCount = 0;
      matchingCodes = matchingCodes.filter(code => !code.startsWith('NEX') || ++gexCount <= 1);
      const isPww = nocDuration === '6-month' || nocDuration === '1-year' || !!req.pwwWaivers;
      const domainMin = isPww ? 1 : 2;
      const exchange = matchingCodes.filter(code => /^(NFB|NFC)/.test(code));
      const local = matchingCodes.filter(code => !exchange.includes(code));
      const hssDeficit = Math.max(0, domainMin - local.filter(code => code.startsWith('NHS')).length);
      const stDeficit = Math.max(0, domainMin - local.filter(code => code.startsWith('NST')).length);
      const priority = [
        ...exchange.filter(code => code.startsWith('NFB')).slice(0, hssDeficit),
        ...exchange.filter(code => code.startsWith('NFC')).slice(0, stDeficit),
        ...exchange,
      ];
      const accepted = new Set<string>();
      const perSemester = new Map<string, number>();
      for (const code of priority) {
        if (accepted.has(code)) continue;
        const semester = semesters.find(s => s.modules.some(m => m.code === code));
        const key = semester ? `${semester.year}:${semester.sem}` : 'transferred';
        if (isPww ? accepted.size >= 1 : (perSemester.get(key) ?? 0) >= 2) continue;
        accepted.add(code);
        perSemester.set(key, (perSemester.get(key) ?? 0) + 1);
      }
      matchingCodes = [...local, ...accepted];
    }
    const applicable = !req.whenCourse || allCodes.includes(req.whenCourse);
    const need = req.minUnits ?? req.count ?? 1;
    let matchCount = 0;
    const seenEquivalents = new Set<number>();
    for (const code of matchingCodes) {
      if (req.allocationGroup && matchCount >= need) break;
      const group = (req.equivalentGroups ?? []).findIndex(codes => codes.some(other => sameCourse(other, code)));
      if (group >= 0 && seenEquivalents.has(group)) continue;
      if (group >= 0) seenEquivalents.add(group);
      matchCount += req.minUnits !== undefined ? Math.min(modulesByCode.get(code)?.mcs ?? 0, req.unitCaps?.[code] ?? Infinity) : 1;
      if (req.allocationGroup) used.add(code);
    }
    if (req.allocationGroup) allocated.set(req.allocationGroup, used);
    const codeSet = new Set(rowCodes.filter(code => !used.has(code) || matchingCodes.includes(code)));
    const altGroupSatisfied = (req.altGroups ?? []).some((group) => group.every((code) =>
      codeSet.has(code) && !(req.excludedCodes ?? []).some(pattern => matchesFulfiller(code, pattern))));
    const have = matchCount;
    const isGlobalPathwayReq = req.name.toLowerCase().includes('global pathway');
    const globalPathwaySatisfied = isGlobalPathwayReq && specialProgrammes.length > 0;
    let fulfilled = isGlobalPathwayReq ? globalPathwaySatisfied : !applicable || have >= need || altGroupSatisfied;
    let info: string | undefined = undefined;

    if (!fulfilled && req.hint) info = req.hint;
    if (isGlobalPathwayReq && !fulfilled) {
      info = 'No global pathway chosen';
    }

    if (req.name === 'Making Connections') {
      const hssCount = matchingCodes.filter(code => code.startsWith('NHS') || code.startsWith('NFB')).length;
      const stCount = matchingCodes.filter(code => code.startsWith('NST') || code.startsWith('NFC')).length;
      const isNocWaiver = nocDuration === '6-month' || nocDuration === '1-year' || !!req.pwwWaivers;
      const minDomain = isNocWaiver ? 1 : 2;
      const taughtHss = matchingCodes.some(code => code.startsWith('NHS'));
      const taughtSt = matchingCodes.some(code => code.startsWith('NST'));
      const needsTaught = isNocWaiver && (nocDuration === '1-year' ? !taughtHss && !taughtSt : !taughtHss || !taughtSt);
      if (hssCount < minDomain || stCount < minDomain) {
        fulfilled = false;
        info = `${minDomain} HSS and ${minDomain} ST modules (${hssCount} HSS, ${stCount} ST)`;
      } else if (needsTaught) {
        fulfilled = false;
        info = nocDuration === '1-year' ? 'One NHS or NST module' : 'One NHS and one NST module';
      }
    }

    let warning: string | undefined;
    if (req.culturesConnections) {
      const nhs = allCodes.filter(code => code.startsWith('NHS'));
      if (nhs.length && !nhs.some(code => req.culturesConnections!.some(listed => sameCourse(listed, code)))) {
        warning = `${nhs.join(', ')} won't clear GE: Cultures & Connections. Only ${req.culturesConnections.join(', ')} do; otherwise read a GEC module.`;
      }
    }

    return {
      name: req.name,
      ...(warning ? { warning } : {}),
      fulfilled,
      categoryId: req.categoryId,
      have: isGlobalPathwayReq ? (globalPathwaySatisfied ? need : 0) : (!applicable || altGroupSatisfied) ? need : have,
      need,
      info,
    };
  });
};

/** Applies NOC (NUS Overseas Colleges) Programme-With-Waivers adjustments to a
 * major: reduces the "Making Connections" requirement's `count` by the waived
 * amount, and moves the freed AU from `nus-college` to `unrestricted-electives`
 * so `totalMcTarget` stays fixed. NOC waives NUSC requirements ONLY — SoC/
 * Faculty common curriculum (`soc-common`) is untouched, per the official NUSC
 * FAQ: "the waiver ... is for NUSC requirements only." A major with no
 * `nus-college` category or no "Making Connections" row (i.e. not modeled with
 * the NUSC block at all) is returned unchanged. Returns `major` unchanged
 * when `duration` is nullish. Three-month NOC grants no MCE waivers.
 * Faculty targets and Industry Experience are checked against actual courses. */
/** Double degrees (like DSE and other PWWs) waive 3 of NUS College's 6 Making Connections
 * courses. The 12 AU freed move to unrestricted electives so the degree total is unchanged;
 * at least one taught HSS (NHS) and one taught ST (NST) course are still required. */
export const applyPwwWaiver = (major: Major, waivers = 3): Major => {
  const college = major.collegeId;
  const index = major.requirements.findIndex((r) => r.categoryId === college && r.name === 'Making Connections');
  if (index < 0 || major.requirements[index].pwwWaivers) return major;
  const rule = major.requirements[index];
  const count = Math.max(0, (rule.count ?? 6) - waivers);
  const freed = ((rule.count ?? 6) - count) * 4;
  return {
    ...major,
    categories: major.categories.map((c) =>
      c.id === college && c.mcTarget !== undefined ? { ...c, mcTarget: c.mcTarget - freed }
        : c.id === 'unrestricted-electives' && c.mcTarget !== undefined ? { ...c, mcTarget: c.mcTarget + freed } : c),
    requirements: major.requirements.map((r, i) => (i === index ? {
      ...r, count, pwwWaivers: waivers,
      hint: `${waivers} of ${count + waivers} waived`,
    } : r)),
  };
};

export const applyNocAdjustment = (major: Major, duration?: NocDuration | null): Major => {
  if (!duration) return major;
  const mceIndex = major.requirements.findIndex(
    (r) => r.categoryId === major.collegeId && r.name.startsWith('Making Connections'),
  );
  if (mceIndex === -1 || !major.categories.some((c) => c.id === major.collegeId)) return major;

  const mceReq = major.requirements[mceIndex];
  // A PWW already waives some MCEs; the larger of the two waivers applies, never their sum.
  const pww = mceReq.pwwWaivers ?? 0;
  const waiverCount = getMceWaiverCount([`noc-${duration}` as SpecialProgramme], pww) - pww;
  const rule = { wavered: waiverCount, freedMc: waiverCount * 4 };
  if (waiverCount <= 0) return major;
  const newCount = Math.max(0, (mceReq.count ?? 1) - rule.wavered);

  let categories = major.categories.map(cat =>
    cat.id === major.collegeId && cat.mcTarget !== undefined
      ? { ...cat, mcTarget: Math.max(0, cat.mcTarget - rule.freedMc) }
      : cat,
  );

  // Balance remaining AUs against unrestricted-electives to keep totalMcTarget fixed at 160.
  const hasUe = categories.some((c) => c.id === 'unrestricted-electives');
  if (hasUe) {
    const nonUeSum = categories
      .filter((c) => c.id !== 'unrestricted-electives')
      .reduce((s, c) => s + (c.mcTarget ?? 0), 0);
    categories = categories.map((cat) =>
      cat.id === 'unrestricted-electives'
        ? { ...cat, mcTarget: Math.max(0, major.totalMcTarget - nonUeSum) }
        : cat,
    );
  }

  return {
    ...major,
    categories,
    requirements: major.requirements.map((r, i) => (i === mceIndex ? { ...r, count: newCount } : r)),
  };
};

/** Derives the NUS course level from a code, e.g. "CS4231" -> 4000, "CS2103T" -> 2000. */
export const courseLevel = (code: string): number => {
  const digits = code.toUpperCase().replace(/^[A-Z]+/, '').match(/^\d+/)?.[0];
  return digits ? Math.floor(parseInt(digits, 10) / 1000) * 1000 : 0;
};

export interface ConstraintStatus {
  id: string;
  /** Full descriptive label (used for tooltips/accessibility). */
  label: string;
  /** Compact label for chip display, e.g. "L4000+". */
  short: string;
  /** Short progress/context string, e.g. "8/12u". */
  detail?: string;
  fulfilled: boolean;
  /** True when the constraint is actively violated (e.g. a cap exceeded). */
  warn?: boolean;
}

export interface BreadthDepthStatus {
  totalUnits: number;
  targetUnits: number;
  constraints: ConstraintStatus[];
  /** Codes tagged to Breadth & Depth that break the coding restriction. */
  codingViolations: string[];
}

/** Evaluates the full multi-constraint Breadth & Depth requirement. Constraints
 * are checked over courses tagged with the configured category; the focus-area
 * constraint reuses {@link computeFocusAreas}, which scans the whole plan so a
 * foundation course in an area's primaries still counts. */
export const computeBreadthDepth = (
  major: Major,
  semesters: StudentSemester[],
  waivedModules: WaivedModule[] = [],
): BreadthDepthStatus | null => {
  const cfg = major.breadthDepth;
  if (!cfg) return null;

  const tagged = [...semesters.flatMap((s) => s.modules), ...waivedModules].filter(
    (m) => m.categoryId === cfg.categoryId,
  );
  const byCode = new Map<string, PlacedModule>();
  for (const m of tagged) if (!byCode.has(m.code)) byCode.set(m.code, m);
  const all = [...byCode.values()];

  const ieCodes = new Set(cfg.industryExperience.courses);
  const sum = (list: PlacedModule[]) => list.reduce((n, m) => n + m.mcs, 0);
  const ie = all.filter((m) => ieCodes.has(m.code));
  const nonIe = all.filter((m) => !ieCodes.has(m.code));

  const totalUnits = sum(all);
  const level4000Units = sum(all.filter((m) => courseLevel(m.code) >= 4000));
  const ieUnits = sum(ie);
  const cpUnits = sum(nonIe.filter((m) => m.code.startsWith(cfg.cpPrefix)));
  const codingViolations = nonIe
    .filter((m) => !cfg.allowedPrefixes.some((p) => m.code.startsWith(p)))
    .map((m) => m.code);

  const dissCode = cfg.industryExperience.dissertationAlternative;
  const hasDissertation = dissCode ? all.some((m) => m.code === dissCode) : false;
  const { minUnits, maxUnits } = cfg.industryExperience;

  const constraints: ConstraintStatus[] = [];

  // A major uses exactly one of these two mechanisms to gate its "pick technical
  // depth" constraint: named Focus Areas (CS) or a flat technical-electives list (AI).
  if (major.focusAreas?.length) {
    const planned = [...semesters.flatMap((s) => s.modules), ...waivedModules].map((m) => m.code);
    const focusDone = specialisationStatuses(fromFocusAreas(major.focusAreas), planned).some((st) => st.complete);
    constraints.push({
      id: 'focus-area',
      label: 'Complete a CS Focus Area',
      short: 'Focus area',
      fulfilled: focusDone,
    });
  } else if (cfg.technicalElectives) {
    const teCodes = new Set(cfg.technicalElectives.courses);
    const teUnits = sum(all.filter((m) => teCodes.has(m.code)));
    constraints.push({
      id: 'technical-electives',
      label: `≥ ${cfg.technicalElectives.minUnits} AU from the Technical Electives list`,
      short: 'Tech electives',
      detail: `${teUnits}/${cfg.technicalElectives.minUnits} AU`,
      fulfilled: teUnits >= cfg.technicalElectives.minUnits,
    });
  }

  constraints.push(
    {
      id: 'level-4000',
      label: `≥ ${cfg.minLevel4000Units} AU at level 4000 or above`,
      short: 'L4000+',
      detail: `${level4000Units}/${cfg.minLevel4000Units} AU`,
      fulfilled: level4000Units >= cfg.minLevel4000Units,
    },
    {
      id: 'industry-experience',
      label: 'Industry Experience (6–12 AU, or CP4101 dissertation)',
      short: 'Industry exp',
      detail: major.categories.some((c) => c.id === 'noc')
        ? 'via NOC'
        : (hasDissertation ? `via ${dissCode}` : `${ieUnits}/${minUnits}–${maxUnits} AU`),
      fulfilled: major.categories.some((c) => c.id === 'noc') || hasDissertation || (ieUnits >= minUnits && ieUnits <= maxUnits),
      warn: !major.categories.some((c) => c.id === 'noc') && !hasDissertation && ieUnits > maxUnits,
    },
    {
      id: 'coding',
      label: `Non-IE modules must be ${cfg.allowedPrefixes.join('/')}-coded`,
      short: `${cfg.allowedPrefixes.join('/')} only`,
      detail: codingViolations.length > 0 ? `${codingViolations.join(', ')} ✕` : undefined,
      fulfilled: codingViolations.length === 0,
      warn: codingViolations.length > 0,
    },
    {
      id: 'cp-cap',
      label: `≤ ${cfg.maxCpUnits} AU ${cfg.cpPrefix}-coded (excl. Industry Experience)`,
      short: `${cfg.cpPrefix} ≤ ${cfg.maxCpUnits} AU`,
      detail: `${cpUnits}/${cfg.maxCpUnits} AU`,
      fulfilled: cpUnits <= cfg.maxCpUnits,
      warn: cpUnits > cfg.maxCpUnits,
    },
    {
      id: 'total',
      label: `${cfg.totalUnits} AU total`,
      short: 'Total',
      detail: `${totalUnits}/${cfg.totalUnits} AU`,
      fulfilled: totalUnits >= cfg.totalUnits,
    },
  );

  return { totalUnits, targetUnits: cfg.totalUnits, constraints, codingViolations };
};

export interface ElectiveCategoryStatus {
  id: string;
  label: string;
  matched: string[];
}

export interface ProgrammeElectivesStatus {
  totalUnits: number;
  targetUnits: number;
  /** Distinct codes tagged to the electives category that match a named category. */
  matchedCourses: string[];
  minCourses: number;
  constraints: ConstraintStatus[];
  categories: ElectiveCategoryStatus[];
}

/** Evaluates the named-elective-category Programme Electives requirement
 * (e.g. NUS Business Analytics, Business AI Systems). Distinct from
 * {@link computeBreadthDepth}: courses are pooled across named `categories`
 * rather than checked against a Focus Area / Industry Experience split, and
 * its specialisation tracks are shown with the others (specialisations.ts), not checked here. */
export const computeProgrammeElectives = (
  major: Major,
  semesters: StudentSemester[],
  waivedModules: WaivedModule[] = [],
): ProgrammeElectivesStatus | null => {
  const cfg = major.programmeElectives;
  if (!cfg) return null;

  const tagged = [...semesters.flatMap((s) => s.modules), ...waivedModules].filter(
    (m) => m.categoryId === cfg.categoryId,
  );
  const byCode = new Map<string, PlacedModule>();
  for (const m of tagged) if (!byCode.has(m.code)) byCode.set(m.code, m);
  const all = [...byCode.values()];

  const namedCodes = new Set(cfg.categories.flatMap((cat) => cat.courses));
  const matched = all.filter((m) => namedCodes.has(m.code));
  const matchedCourses = matched.map((m) => m.code);
  const totalUnits = all.reduce((n, m) => n + m.mcs, 0);
  const level4000Count = matched.filter((m) => courseLevel(m.code) >= 4000).length;

  const constraints: ConstraintStatus[] = [
    {
      id: 'course-count',
      label: `${cfg.minCourses} distinct elective modules`,
      short: 'Modules',
      detail: `${matched.length}/${cfg.minCourses}`,
      fulfilled: matched.length >= cfg.minCourses,
    },
  ];

  if (cfg.minLevel4000Courses) {
    constraints.push({
      id: 'level-4000',
      label: `≥ ${cfg.minLevel4000Courses} modules at level-4000+`,
      short: 'L4000+',
      detail: `${level4000Count}/${cfg.minLevel4000Courses}`,
      fulfilled: level4000Count >= cfg.minLevel4000Courses,
    });
  }

  for (const rule of cfg.minPrefixCourses ?? []) {
    const count = matched.filter((m) => m.code.startsWith(rule.prefix)).length;
    constraints.push({
      id: `prefix-${rule.prefix}`,
      label: `≥ ${rule.minCourses} ${rule.prefix}-coded modules`,
      short: `${rule.prefix} ≥${rule.minCourses}`,
      detail: `${count}/${rule.minCourses}`,
      fulfilled: count >= rule.minCourses,
    });
  }

  constraints.push({
    id: 'total',
    label: `${cfg.totalUnits} AU total`,
    short: 'Total',
    detail: `${totalUnits}/${cfg.totalUnits} AU`,
    fulfilled: totalUnits >= cfg.totalUnits,
  });

  const categories: ElectiveCategoryStatus[] = cfg.categories.map((cat) => ({
    id: cat.id,
    label: cat.label,
    matched: cat.courses.filter((code) => byCode.has(code)),
  }));

  return { totalUnits, targetUnits: cfg.totalUnits, matchedCourses, minCourses: cfg.minCourses, constraints, categories };
};

export interface Stats {
  totalMc: number;
  byCategory: Record<string, number>;
}

export const computeStats = (
  major: Major,
  semesters: StudentSemester[],
  _waivedModules: WaivedModule[] = [],
): Stats => {
  const byCategory: Record<string, number> = {};
  let totalMc = 0;
  for (const sem of semesters) {
    for (const mod of sem.modules) {
      totalMc += mod.mcs;
      byCategory[mod.categoryId] = (byCategory[mod.categoryId] ?? 0) + mod.mcs;
    }
  }
  return { totalMc, byCategory };
};

export const getCompletedCodesUpTo = (semesters: StudentSemester[], year: number, sem: number): string[] =>
  semesters
    .filter((s) => termRank(s.year, s.sem) < termRank(year, sem))
    .flatMap((s) => s.modules.map((m) => m.code));

/** Waived courses that count for requirement rows: a bridging course waived as a prerequisite
 * (MA1301, LSM1301, ES1000) only stands for the A-level subject and fills no row. */
export const rowWaivers = <T extends { autoSource?: string }>(waived: T[]) => waived.filter((w) => w.autoSource !== 'prerequisite');
