import { normalizeAllocationPreferences } from '@shared/allocationPreferences';
import { normalizeSpecialProgrammes, getNocDuration, toggleSpecialProgramme } from '@shared/pathways';
import { collegeIdFromHome, composeDoubleDegree, getCollege, composeMajor, composeOutline, getDegree, listDegrees, listProgrammes, partOfRule, partsOf, planContext, withPlan } from '../lib/compose';
import { readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { inGlossaryWords } from '@shared/glossary';
import { LEGACY_COLLEGE, LEGACY_MAJOR_IDS, migrateDoubleDegreeId, migrateMajorId } from '../lib/migrate';
import yourDegree from '../../shared/data/your-degree.json';
import { doubleCountCap, mayDoubleCount } from '../lib/requirementAllocation';
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { bridgingInfo, bridgingNeeds, isBridging } from '../lib/prereqs';
import { RULES } from '../lib/rules';
import { goalsOf, PLAN_GOALS_KEY } from '../lib/generate';
import type {
  Major,
  StudentPlan,
  StudentSemester,
  PlacedModule,
  WaivedModule,
  SecondaryProgramme,
  NocDuration,
  SpecialProgramme,
} from '@shared/types';
import type { SyncChanges } from '@shared/moduleSync';
import type { SharePlan } from '@shared/share';
import {
  createEmptySemesters,
  defaultPlanToSemesters,
  upsertModule,
  removeModule,
  renameModule,
  moveLinkedModules,
  computeRequirements,
  computeStats,
  getCompletedCodesUpTo,
  autoCategoryId,
  compareTerms,
  placeSpanning,
  spanOf,
  termUnits,
  applyNocAdjustment,
  applyPwwWaiver,
  courseBase,
  matchesFulfiller,
  recategorizeModule,
  recategorizeWaivedModule,
  type PlanTemplate,
  rowWaivers,
} from '../lib/studyPlan';


/** Major selected on first load, before the user picks one. */
const DEFAULT_MAJOR_ID = 'computer-science';

/** How long a deleted module stays undoable before the toast dismisses itself. */
const UNDO_DELETE_MS = 6000;

/** Plain degrees (no college), for pickers and lists. */
export const loadMajors = (): Major[] => [
  // outlines only: a degree's sample plan is generated when it's opened
  ...listDegrees().flatMap((d) => composeOutline(d.id) ?? []),
  yourDegree as unknown as Major,
];

/** A degree as this student reads it: with their college's modifier, if the college has one. */
export const composeFor = (majorId: string, collegeId: string | null): Major =>
  composeMajor(majorId, collegeId) ?? composeMajor(DEFAULT_MAJOR_ID, collegeId) ?? (yourDegree as unknown as Major);
const resolveMajor = (majorId: string, collegeId: string | null): Major =>
  majorId === 'your-degree' ? yourDegree as unknown as Major : composeFor(majorId, collegeId);

const planKey = (majorId: string) => `studyplan:${majorId}`;
const hasSavedPlan = (majorId: string) => storage.read(planKey(majorId)) !== null;

/** The college a saved plan was last composed with (so its courses keep their buckets on load). */
export const savedCollegeId = (majorId: string): string | null => {
  try {
    const plan = storage.readJSON<{ collegeId?: unknown } | null>(planKey(majorId), null);
    return typeof plan?.collegeId === 'string' ? plan.collegeId : null;
  } catch { return null; }
};

/** Any degree with a profile can be a second degree; old saves stored the pairing's id. */
export const normalizeDoubleDegreeId = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const id = migrateDoubleDegreeId(value);
  return id && getDegree(id) ? id : null;
};

export const loadSecondMajors = (): SecondaryProgramme[] => listProgrammes('second-major');
export const loadMinors = (): SecondaryProgramme[] => listProgrammes('minor');

/** The second degree of the student's double degree, composed from both degree profiles. */
export const findDoubleDegreeProgramme = (doubleDegreeId: string | null | undefined, majorId: string, collegeId: string | null = null): SecondaryProgramme | null =>
  doubleDegreeId ? composeDoubleDegree(majorId, normalizeDoubleDegreeId(doubleDegreeId) ?? '', collegeId) : null;

/** NUS caps a student at 1 declared second major and 3 declared minors. */
const MAX_MINORS = RULES.maxMinors;
const Y1S1_MAX = RULES.semesterLoad.firstSemesterMax;


export interface SavedPlanState {
  collegeId?: string | null;
  doubleDegreeId: string | null;
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  secondMajorId: string | null;
  minorIds: string[];
  requirementMappings: Record<string, string[]>;
  nocDuration: NocDuration | null;
  specialProgrammes: SpecialProgramme[];
  polytechnicApcUnits?: number;
}

const normalizeNocDuration = (value: unknown): NocDuration | null =>
  value === '3-month' || value === '6-month' || value === '1-year' ? value as NocDuration : null;

/** Mappings are keyed by row name; a name saved before the rows were reworded to the glossary
 * ("… courses" → "… mods") is read under its new name, so the student's choice still applies. */
export const normalizeRequirementMappings = (value: unknown): Record<string, string[]> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [saved, codes] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(codes)) continue;
    const name = inGlossaryWords(saved);
    const cleaned = [...new Set([...(result[name] ?? []), ...codes.filter((code): code is string => typeof code === 'string')])];
    if (cleaned.length > 0) result[name] = cleaned;
  }
  return result;
};

type PlanMode = 'personal' | 'review';

/** Rebuild the same category list for a saved/imported plan as for the editor. */
/** The bucket a double degree course files under: its part (Business Function, …) when the
 * programme has parts, otherwise the programme itself. */
/** The part (card) of an add-on programme a course files under: the part whose rows name it. */
export const ddpCategoryOf = (programme: SecondaryProgramme, code: string): string =>
  partOfRule(programme, programme.requirements.find(r => r.fulfilledBy.some(f => matchesFulfiller(code, f))) ?? programme.requirements[0] ?? { name: '', fulfilledBy: [] });

export const buildPlanMajor = (
  rawMajor: Major,
  secondMajorId: string | null,
  minorIds: string[],
  nocDuration: NocDuration | null,
  secondMajors = loadSecondMajors(),
  minors = loadMinors(),
  doubleDegreeId: string | null = null,
  /** Units the student lets count towards both degrees; defaults to the full allowance. */
  ddpSharedUnits?: number,
  /** AU of waived courses per category: a waived course lowers its bucket's target
   * (the units move to unrestricted electives, so the degree total is unchanged). */
  waivedUnits: Record<string, number> = {},
  /** Second-degree courses double-counted as first-degree electives (DBA3701 for a CS elective). */
  electivesFromSecond?: { codes: string[]; units: number },
): Major => {
  const ddp = findDoubleDegreeProgramme(doubleDegreeId, rawMajor.id, rawMajor.collegeId ?? null);
  // a double degree is a programme with waiver at a college that has one (NUS College: 3 courses)
  const pww = getCollege(rawMajor.collegeId ?? null)?.pww;
  const pwwMajor = ddp && pww?.appliesTo.includes('double-degree') ? applyPwwWaiver(rawMajor, pww.waivers) : rawMajor;
  const nocAdjusted = applyNocAdjustment(pwwMajor, nocDuration);
  const targetOf = (m: Major, id: string) => m.categories.find(c => c.id === id)?.mcTarget ?? 0;
  // a programme with waiver drops Making Connections courses (DSE has it built into its data)
  const mce = rawMajor.requirements.find(r => r.name === 'Making Connections');
  // the college's card (NUS College) is where a waiver or NOC takes courses off
  const collegeCard = rawMajor.collegeId ?? '';
  const pwwUnits = targetOf(rawMajor, collegeCard) - targetOf(pwwMajor, collegeCard) || (mce?.pwwWaivers ?? 0) * RULES.unitsPerCourse;
  const nocUnits = targetOf(pwwMajor, collegeCard) - targetOf(nocAdjusted, collegeCard);
  // A double degree lets its common courses stand in for primary-major courses (MA1100 for CS1231S, …).
  const subs = ddp?.primarySubstitutes ?? {};
  const categoryOf = (code: string) => nocAdjusted.defaultPlan.find(e => e.moduleCode === code)?.categoryId
    ?? nocAdjusted.requirements.find(r => r.categoryId && r.fulfilledBy.includes(code))?.categoryId;
  const second = secondMajors.find(programme => programme.id === secondMajorId);
  const selectedMinors = minorIds.flatMap(id => {
    const programme = minors.find(item => item.id === id);
    return programme ? [programme] : [];
  });
  const programmes = [...(ddp ? [ddp] : []), ...(second ? [second] : []), ...selectedMinors];
  // the courses an add-on programme names file under its part (ACC1701 → Business Function, MA2108 →
  // the Mathematics second major), unless the first degree already claims the course
  const hints = Object.fromEntries(programmes.flatMap(programme => programme.requirements.flatMap(rule => rule.fulfilledBy)
    .filter(code => !code.endsWith('*') && !categoryOf(code) && !(programme.bizElectiveCodes ?? []).includes(code))
    .map(code => [code, ddpCategoryOf(programme, code)])).reverse());
  const patterns = programmes.flatMap(programme => programme.requirements.flatMap(rule => rule.fulfilledBy.filter(f => f.endsWith('*'))
    .map(f => [f, ddpCategoryOf(programme, f.slice(0, -1) + '0000')] as [string, string])));
  const adjusted: Major = {
    ...nocAdjusted,
    requirements: !ddp ? nocAdjusted.requirements : nocAdjusted.requirements.map(rule => {
      const extra = rule.fulfilledBy.flatMap(code => subs[code] ?? []);
      return extra.length ? { ...rule, fulfilledBy: [...new Set([...rule.fulfilledBy, ...extra])] } : rule;
    }),
    categoryHints: {
      ...Object.fromEntries(Object.entries(subs).flatMap(([orig, alts]) => {
        const cat = categoryOf(orig);
        return cat ? alts.map(alt => [alt, cat]) : [];
      })),
      ...hints,
    },
    moduleCatalog: Object.assign({}, ...programmes.map(p => p.moduleCatalog), nocAdjusted.moduleCatalog),
    categoryPatterns: patterns,
  };
  const cap = ddp ? doubleCountCap(ddp) : 0;
  return {
    ...adjusted,
    // the headline target stays at the degree's own total (160); buckets carry the double degree
    totalMcTarget: adjusted.totalMcTarget,
    ...(ddp ? { sharedUnits: Math.min(cap, ddpSharedUnits ?? cap) } : {}),
    targetCuts: (() => {
      const cuts: Record<string, { label: string; units: number }[]> = {};
      const add = (id: string | undefined, label: string, units: number) => {
        if (id && units > 0) (cuts[id] ??= []).push({ label, units });
      };
      for (const [id, units] of Object.entries(waivedUnits)) if (id !== 'unrestricted-electives' && !id.startsWith('free:')) add(id, 'Waived', units);
      add(collegeCard, 'PWW', pwwUnits);
      add(collegeCard, 'NOC', nocUnits);
      add(adjusted.breadthDepth?.categoryId, 'DBL', electivesFromSecond?.units ?? 0);
      return cuts;
    })(),
    ...(electivesFromSecond?.units && adjusted.breadthDepth ? {
      electivesFromSecond,
      breadthDepth: { ...adjusted.breadthDepth, totalUnits: Math.max(0, adjusted.breadthDepth.totalUnits - electivesFromSecond.units) },
    } : {}),
    categories: (() => {
      // every add-on programme shows one card per part (BIZ Common Curriculum, Business Function and
      // Business Major for a BBA double degree; one card for a second major or minor)
      const partCats = programmes.flatMap(partsOf).map(part => ({ id: part.id, label: part.label, color: part.color,
        mcTarget: Math.max(0, part.units - (waivedUnits[part.id] ?? 0) + (waivedUnits[`free:${part.id}`] ?? 0)) }));
      const bdId = adjusted.breadthDepth?.categoryId;
      // the data assumes the default waivers (MA1301); the bucket's base includes them, and only
      // courses actually waived come off it. A prerequisite waived for a course on the card ("free:",
      // MA1301 before MA1521) shows as Waived without lowering the target either
      const defaultWaived = (id: string) => (adjusted.defaultWaivedModules ?? []).filter(w => w.categoryId === id && w.autoSource !== 'prerequisite').reduce((n, w) => n + w.mcs, 0);
      const own = adjusted.categories.map(c => {
        let cut = c.id !== 'unrestricted-electives' ? (waivedUnits[c.id] ?? 0) - defaultWaived(c.id) - (waivedUnits[`free:${c.id}`] ?? 0) : 0;
        if (c.id === bdId) cut += electivesFromSecond?.units ?? 0;
        return cut && c.mcTarget !== undefined ? { ...c, mcTarget: Math.max(0, c.mcTarget - cut) } : c;
      });
      // card order: faculty common curriculum, maths & sciences, the major's own buckets, the second
      // degree, second major, minors, NUS College, unrestricted electives
      const rank = (id: string) => id.startsWith('double-degree-') ? 3 : /-common$/.test(id) ? 0 : id === 'math-sciences' ? 1 : id.startsWith('second-major-') ? 4 : id.startsWith('minor-') ? 5
        : id === (rawMajor.collegeId ?? 'nus-college') ? 6 : id === 'unrestricted-electives' ? 7 : 2;
      return [...own, ...partCats].map((c, i) => ({ c, i })).sort((x, y) => rank(x.c.id) - rank(y.c.id) || x.i - y.i).map(x => x.c);
    })(),
  };
};

const inferCategoryId = (major: Major, moduleCode: string, categoryId?: string): string => {
  if (categoryId && major.categories.some(cat => cat.id === categoryId)) return categoryId;
  return autoCategoryId(major, moduleCode);
};

const normalizeModule = (major: Major, module: Partial<PlacedModule>): PlacedModule | null => {
  const code = module.code?.trim().toUpperCase();
  if (!code) return null;

  const catalogModule = major.moduleCatalog[code];
  return {
    code,
    name: module.name?.trim() || catalogModule?.name || code,
    mcs: Number.isInteger(module.mcs) && (module.mcs as number) >= 0 ? module.mcs as number : catalogModule?.mcs ?? 0,
    categoryId: inferCategoryId(major, code, module.categoryId),
    allocationPreferences: normalizeAllocationPreferences(module.allocationPreferences),
    ...(module.noDoubleCount ? { noDoubleCount: true } : {}),
    ...(module.autoSource ? { autoSource: module.autoSource } : {}),
    excludedProgrammeIds: Array.isArray(module.excludedProgrammeIds)
      ? module.excludedProgrammeIds.filter((id): id is string => typeof id === 'string')
      : undefined,
  };
};

const normalizeSemesters = (major: Major, semesters: StudentSemester[]): StudentSemester[] => {
  const normalized = createEmptySemesters();
  for (const semester of semesters) {
    let target = normalized.find((item) => item.year === semester.year && item.sem === semester.sem);
    if (!target) {
      // special terms and semesters past Y4 exist only once the student adds them
      if (semester.sem === 3 || semester.sem === 4 || semester.year > 4) {
        target = { year: semester.year, sem: semester.sem, modules: [] };
        normalized.push(target);
      } else {
        continue;
      }
    }
    target.modules = (semester.modules ?? [])
      .map((module) => normalizeModule(major, module))
      .filter((module): module is PlacedModule => Boolean(module))
      // a module read over several semesters has its units split across them (NEP3002: 2 AU in each)
      .map((module) => (spanOf(module.code) > 1 ? { ...module, mcs: termUnits(module.code, module.mcs) } : module));
  }
  return normalized.sort((a, b) => {
    return compareTerms(a, b);
  });
};

const normalizeWaivedModules = (major: Major, modules: WaivedModule[] = []): WaivedModule[] =>
  modules
    // a course the degree waives by default (MA1301) keeps its own bucket (Math & Sciences)
    .map((module) => ({ ...module, categoryId: major.defaultWaivedModules?.find(d => d.code === module.code)?.categoryId ?? module.categoryId }))
    .map((module) => normalizeModule(major, module))
    .filter((module): module is WaivedModule => Boolean(module));

export const loadSavedPlan = (major: Major): SavedPlanState | null => {
  try {
    const raw = storage.read(planKey(major.id));
    if (!raw) return null;
    const plan = JSON.parse(raw) as StudentPlan;
    if (!Array.isArray(plan.semesters)) return null;
    const secondMajorId = typeof plan.secondMajorId === 'string' ? plan.secondMajorId : null;
    const minorIds = Array.isArray(plan.minorIds) ? plan.minorIds.slice(0, MAX_MINORS) : [];
    const specialProgrammes = normalizeSpecialProgrammes(plan.specialProgrammes, plan.specialProgramme, plan.nocDuration);
    const restoredMajor = buildPlanMajor(major, secondMajorId, minorIds, getNocDuration(specialProgrammes), undefined, undefined, normalizeDoubleDegreeId(plan.doubleDegreeId));
    return {
      collegeId: typeof plan.collegeId === 'string' ? plan.collegeId : null,
      doubleDegreeId: normalizeDoubleDegreeId(plan.doubleDegreeId),
      semesters: normalizeSemesters(restoredMajor, plan.semesters),
      waivedModules: normalizeWaivedModules(restoredMajor, plan.waivedModules),
      secondMajorId, minorIds, specialProgrammes,
      requirementMappings: normalizeRequirementMappings(plan.requirementMappings),
      nocDuration: normalizeNocDuration(plan.nocDuration),
      polytechnicApcUnits: typeof plan.polytechnicApcUnits === 'number' && plan.polytechnicApcUnits > 0 ? plan.polytechnicApcUnits : 0,
    };
  } catch {
    return null;
  }
};

const jsonDefaultPlan = (major: Major): SavedPlanState => ({
  collegeId: major.collegeId ?? null,
  doubleDegreeId: null,
  // a new plan starts empty; Home's "Generate sample plan" fills it
  semesters: createEmptySemesters(),
  waivedModules: normalizeWaivedModules(major, [...(major.defaultWaivedModules ?? []), ...autoWaivedOf(major)]),
  secondMajorId: null,
  minorIds: [],
  requirementMappings: {},
  nocDuration: null,
  specialProgrammes: [],
  polytechnicApcUnits: 0,
});

const loadPlanForMajor = (major: Major): SavedPlanState => {
  const savedPlan = loadSavedPlan(major);
  const defaultPlan = jsonDefaultPlan(major);
  return {
    doubleDegreeId: savedPlan?.doubleDegreeId ?? null,
    semesters: savedPlan?.semesters ?? defaultPlan.semesters,
    waivedModules: savedPlan?.waivedModules ?? defaultPlan.waivedModules,
    secondMajorId: savedPlan?.secondMajorId ?? defaultPlan.secondMajorId,
    minorIds: savedPlan?.minorIds ?? defaultPlan.minorIds,
    requirementMappings: savedPlan?.requirementMappings ?? defaultPlan.requirementMappings,
    nocDuration: savedPlan?.nocDuration ?? defaultPlan.nocDuration,
    specialProgrammes: savedPlan?.specialProgrammes ?? defaultPlan.specialProgrammes,
    polytechnicApcUnits: savedPlan?.polytechnicApcUnits ?? defaultPlan.polytechnicApcUnits,
  };
};

/** Saves the plan; false when storage refused it (the last saved copy is then kept as it was). */
export const writeSavedPlan = (majorId: string, state: SavedPlanState): boolean => {
  const plan: StudentPlan = {
    majorId,
    collegeId: state.collegeId ?? null,
    doubleDegreeId: state.doubleDegreeId,
    semesters: state.semesters,
    waivedModules: state.waivedModules,
    secondMajorId: state.secondMajorId ?? undefined,
    minorIds: state.minorIds,
    requirementMappings: state.requirementMappings,

    specialProgrammes: state.specialProgrammes,
    polytechnicApcUnits: state.polytechnicApcUnits && state.polytechnicApcUnits > 0 ? state.polytechnicApcUnits : undefined,
    lastUpdated: new Date().toISOString(),
  };
  return storage.writeJSON(planKey(majorId), plan);
};

/** Second-degree courses counted as first-degree electives: up to the pairing's limit from its list
 * (DBA3701 …), plus its extra courses (DAO2703). */
export const electivesFromSecondOf = (ddp: SecondaryProgramme | null | undefined, placed: { code: string; mcs: number }[]) => {
  const list = ddp?.csElectiveCodes ?? [];
  const extra = ddp?.csElectiveExtra ?? [];
  const seen = [...new Map(placed.map(m => [m.code, m])).values()];
  const hits = [
    ...seen.filter(m => list.some(c => courseBase(c) === courseBase(m.code))).slice(0, ddp?.maxCsElectives ?? Infinity),
    ...seen.filter(m => extra.some(c => courseBase(c) === courseBase(m.code))),
  ];
  return { codes: hits.map(m => m.code), units: hits.reduce((n, m) => n + Math.min(m.mcs, 4), 0) };
};

const LAST_MAJOR_KEY = 'studyplan:lastMajorId';

const getInitialMajorId = (majors: Major[], fallback: string): string => {
  const stored = migrateMajorId(storage.read(LAST_MAJOR_KEY));
  return stored && majors.some((m) => m.id === stored) ? stored : fallback;
};

/** Courses a college or double-degree rule waives, tagged so they leave again if the rule stops applying. */
const autoWaivedOf = (major: Major): WaivedModule[] =>
  (major.autoWaivedModules ?? []).map(({ reason: _r, ...w }) => ({ ...w, autoSource: `college:${major.collegeId}` }));

export const useStudyPlan = () => {
  const majors = useMemo(loadMajors, []);
  const secondMajors = useMemo(loadSecondMajors, []);
  const minors = useMemo(loadMinors, []);
  const defaultMajor = majors.find((m) => m.id === DEFAULT_MAJOR_ID) ?? majors[0];
  const [initialMajorId] = useState(() => getInitialMajorId(majors, defaultMajor?.id ?? ''));
  const [majorId, setMajorId] = useState<string>(initialMajorId);
  const [personalMajorId, setPersonalMajorId] = useState<string>(initialMajorId);
  const [mode, setMode] = useState<PlanMode>('personal');
  // a saved plan keeps the college it was composed with; a new plan starts from Home's college
  const [collegeId, setCollegeIdState] = useState<string | null>(() =>
    hasSavedPlan(initialMajorId) ? savedCollegeId(initialMajorId) : collegeIdFromHome(readHomeProfile()?.college));
  const rawMajor = useMemo(() => resolveMajor(majorId, collegeId), [majorId, collegeId]);

  const [initialPlan] = useState(() => rawMajor ? loadPlanForMajor(rawMajor) : null);
  const [semesters, setSemesters] = useState<StudentSemester[]>(() => {
    if (!rawMajor) return [];
    return initialPlan?.semesters ?? [];
  });
  const [waivedModules, setWaivedModules] = useState<WaivedModule[]>(() =>
    initialPlan?.waivedModules ?? [],
  );
  const [secondMajorId, setSecondMajorIdState] = useState<string | null>(
    () => initialPlan?.secondMajorId ?? null,
  );
  const [doubleDegreeId, setDoubleDegreeId] = useState<string | null>(() => initialPlan?.doubleDegreeId ?? null);
  const [minorIds, setMinorIds] = useState<string[]>(() => initialPlan?.minorIds ?? []);
  const [requirementMappings, setRequirementMappings] = useState<Record<string, string[]>>(
    () => initialPlan?.requirementMappings ?? {},
  );
  const [specialProgrammes, setSpecialProgrammesState] = useState<SpecialProgramme[]>(() => initialPlan?.specialProgrammes ?? []);
  const [polytechnicApcUnits, setPolytechnicApcUnitsState] = useState<number>(
    () => initialPlan?.polytechnicApcUnits ?? 0,
  );

  const nocDuration = useMemo(() => getNocDuration(specialProgrammes), [specialProgrammes]);

  const doubleDegreeProgramme = useMemo(() => findDoubleDegreeProgramme(doubleDegreeId, rawMajor.id, collegeId), [doubleDegreeId, rawMajor.id, collegeId]);
  // Courses a rule waives: the college's (NTW clears IS2101) and the double degree's (DAO1704,
  // a GE pillar already read in the first degree). Each is added once per degree, so removing
  // one sticks; when the rule stops applying (college or second degree changed) it leaves again.
  const autoWaived = useMemo(() => {
    const ddp = doubleDegreeProgramme;
    return [
      ...autoWaivedOf(rawMajor),
      ...(ddp?.waivedModules ?? []).map(({ reason: _r, ...w }): WaivedModule => ({ ...w, categoryId: ddpCategoryOf(ddp!, w.code), autoSource: `ddp:${ddp!.id}` })),
    ];
  }, [rawMajor, doubleDegreeProgramme]);
  const autoWaivedKey = JSON.stringify(autoWaived);
  useEffect(() => {
    if (mode !== 'personal') return;
    const want = new Map(autoWaived.map(w => [w.code, w]));
    const prefix = `moderated.autoWaived:${rawMajor.id}:`;
    const flagged = (code: string) => storage.read(prefix + code) !== null;
    const setFlag = (code: string) => { storage.write(prefix + code, '1'); };
    // a rule that no longer applies forgets that its course was removed
    storage.removeWhere(prefix, (code) => want.has(code));
    const placed = new Set(semesters.flatMap(s => s.modules.map(m => m.code)));
    const removedByStudent = new Set([...want.keys()].filter(flagged));
    for (const code of want.keys()) setFlag(code);
    // works on the latest list, so it and the bridging rule below never undo each other; it
    // touches only the waivers it adds (college and double degree), never bridging ones
    setWaivedModules((cur) => {
      let changed = false;
      const next: WaivedModule[] = [];
      for (const m of cur) {
        const w = want.get(m.code);
        if (m.autoSource && m.autoSource !== 'prerequisite' && !w) { changed = true; continue; }
        if (w && (m.categoryId !== w.categoryId || m.autoSource !== w.autoSource)) { next.push({ ...m, categoryId: w.categoryId, autoSource: w.autoSource }); changed = true; continue; }
        next.push(m);
      }
      for (const w of want.values()) {
        const present = next.some(m => m.code === w.code) || placed.has(w.code);
        if (!present && !removedByStudent.has(w.code)) { next.push(w); changed = true; }
      }
      return changed ? next : cur;
    });
  }, [autoWaivedKey, rawMajor.id, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bridging courses follow the plan (see bridgingNeeds): IF a planned course needs one, THEN it is
  // listed as waived on that course's card; ELSE (nothing needs it any more) it leaves. A bridging
  // course the student removed stays removed while a course still needs it.
  const plannedKey = semesters.flatMap((s) => s.modules.map((m) => `${m.code}:${m.categoryId}`)).join(',');
  useEffect(() => {
    if (mode !== 'personal') return;
    const prefix = `moderated.bridgeRemoved:${rawMajor.id}:`;
    const placed = semesters.flatMap((s) => s.modules);
    const held = waivedModules.filter((w) => w.autoSource !== 'prerequisite').map((w) => w.code);
    const need = new Map(bridgingNeeds(placed.map((m) => m.code), held).map((n) => [n.code, n.neededBy]));
    const removed = (code: string) => storage.read(prefix + code) !== null;
    storage.removeWhere(prefix, (code) => need.has(code));
    const cardOf = new Map(placed.map((m) => [m.code, m.categoryId]));
    setWaivedModules((cur) => {
      const keep = cur.filter((w) => w.autoSource !== 'prerequisite' || need.has(w.code));
      const add = [...need].filter(([code]) => !keep.some((w) => w.code === code) && !removed(code))
        .map(([code, by]): WaivedModule => ({ code, ...bridgingInfo(code), categoryId: cardOf.get(by) ?? 'unrestricted-electives', autoSource: 'prerequisite' }));
      return add.length || keep.length !== cur.length ? [...keep, ...add] : cur;
    });
  }, [plannedKey, rawMajor.id, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each double-counted course lowers the combined AU both degrees need, up to the allowance.
  // e.g. DBA3701 (DBL on) standing in for a CS elective: at most 3 such courses
  const electivesFromSecond = useMemo(() => electivesFromSecondOf(doubleDegreeProgramme,
    [...new Map(semesters.flatMap(s => s.modules).map(m => [m.code, m])).values()].filter(m => !m.noDoubleCount)),
  [doubleDegreeProgramme, semesters]);
  const electivesKey = JSON.stringify(electivesFromSecond);
  const ddpSharedUnits = useMemo(() => {
    const ddp = doubleDegreeProgramme;
    if (!ddp?.doubleCountCodes) return undefined;
    const placed = new Map(semesters.flatMap(s => s.modules).map(m => [m.code, m]));
    // courses that fill a first-degree elective lower that bucket instead (see electivesFromSecond)
    const asElective = new Set(electivesFromSecond.codes);
    return [...placed.values()].reduce((n, m) => n + (!m.noDoubleCount && !asElective.has(m.code) && mayDoubleCount(ddp, m.code) ? Math.min(m.mcs, ddp.unitCaps?.[m.code] ?? Infinity) : 0), 0);
  }, [doubleDegreeProgramme, semesters, electivesFromSecond]);
  // waived requirement courses lower their bucket's target; bridging courses the sample plan
  // already waives (MA1301) were never part of it
  const waivedKey = useMemo(() => {
    const by: Record<string, number> = {};
    for (const m of waivedModules) {
      by[m.categoryId] = (by[m.categoryId] ?? 0) + m.mcs;
      // a waived prerequisite the degree's data doesn't already assume
      if (m.autoSource === 'prerequisite' && !rawMajor.defaultWaivedModules?.some((d) => d.code === m.code && d.autoSource !== 'prerequisite'))
        by[`free:${m.categoryId}`] = (by[`free:${m.categoryId}`] ?? 0) + m.mcs;
    }
    return JSON.stringify(by);
  }, [rawMajor, waivedModules]);
  const major = useMemo(() => buildPlanMajor(rawMajor, secondMajorId, minorIds, nocDuration, secondMajors, minors, doubleDegreeId, ddpSharedUnits, JSON.parse(waivedKey), JSON.parse(electivesKey)),
    [rawMajor, nocDuration, secondMajorId, minorIds, secondMajors, minors, doubleDegreeId, ddpSharedUnits, waivedKey, electivesKey]);

  // A bucket that no longer exists (college or second degree changed) hands its courses back to
  // auto-filing; college courses filed as electives move into the college's bucket when it appears.
  const categoryKey = major.categories.map(c => c.id).join('|');
  useEffect(() => {
    const ids = new Set(major.categories.map(c => c.id));
    const college = major.collegeId ? major.categories.find(c => c.id === major.collegeId)?.id : undefined;
    const fix = <T extends PlacedModule>(m: T): T => {
      if (!ids.has(m.categoryId)) return { ...m, categoryId: autoCategoryId(major, m.code) };
      if (college && m.categoryId === 'unrestricted-electives' && autoCategoryId(major, m.code) === college) return { ...m, categoryId: college };
      return m;
    };
    setSemesters(prev => {
      let changed = false;
      const next = prev.map(sem => ({ ...sem, modules: sem.modules.map(m => { const f = fix(m); if (f !== m) changed = true; return f; }) }));
      return changed ? next : prev;
    });
    setWaivedModules(prev => {
      let changed = false;
      const next = prev.map(m => { const f = fix(m); if (f !== m) changed = true; return f; });
      return changed ? next : prev;
    });
  }, [categoryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const setCollegeId = useCallback((id: string | null) => setCollegeIdState(id), []);
  const majorsWithCollege = useMemo(() => majors.map(m => (m.id === 'your-degree' ? m : composeOutline(m.id, collegeId) ?? m)), [majors, collegeId]);

  /** The double-count switch: whether a course may count towards both degrees / majors. */
  const toggleDoubleCount = useCallback((code: string) => {
    const flip = (m: PlacedModule): PlacedModule => {
      if (m.code !== code) return m;
      const { noDoubleCount, ...rest } = m;
      return noDoubleCount ? rest : { ...rest, noDoubleCount: true };
    };
    setSemesters(prev => prev.map(s => ({ ...s, modules: s.modules.map(flip) })));
    setWaivedModules(prev => prev.map(flip));
  }, []);

  // Another tab (or an older copy of the site) saved this plan: take its version, so a stale
  // copy in memory can't write back courses that were removed elsewhere.
  useEffect(() => {
    if (mode !== 'personal') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== planKey(rawMajor.id) || !e.newValue) return;
      const saved = loadSavedPlan(rawMajor);
      if (!saved) return;
      setSemesters(saved.semesters);
      setWaivedModules(saved.waivedModules);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [rawMajor, mode]);

  // every change is saved as it is made (before the page repaints)
  useLayoutEffect(() => {
    if (!major || mode !== 'personal') return;
    writeSavedPlan(major.id, {
      collegeId, semesters, waivedModules, doubleDegreeId, secondMajorId, minorIds,
      requirementMappings, nocDuration, specialProgrammes, polytechnicApcUnits,
    });
  }, [collegeId, semesters, waivedModules, doubleDegreeId, secondMajorId, minorIds, requirementMappings, nocDuration, specialProgrammes, polytechnicApcUnits, major, mode]);

  const setPolytechnicApcUnits = useCallback((units: number) => {
    setPolytechnicApcUnitsState(units);
  }, []);

  const setSecondMajorId = useCallback((id: string | null) => {
    setSecondMajorIdState(id);
  }, []);

  const togglePathway = useCallback((programme: SpecialProgramme) => {
    setSpecialProgrammesState(current => toggleSpecialProgramme(current, programme));
  }, []);

  const rememberMajorId = (id: string) => {
    storage.write(LAST_MAJOR_KEY, id);
    setPersonalMajorId(id);
  };

  const toggleMinorId = useCallback((id: string) => {
    setMinorIds((prev) => {
      if (prev.includes(id)) return prev.filter((existing) => existing !== id);
      if (prev.length >= MAX_MINORS) return prev;
      return [...prev, id];
    });
  }, []);

  const addRequirementMapping = useCallback((requirementName: string, moduleCode: string) => {
    setRequirementMappings((prev) => {
      const existing = prev[requirementName] ?? [];
      if (existing.includes(moduleCode)) return prev;
      return { ...prev, [requirementName]: [...existing, moduleCode] };
    });
    // A manually mapped module should visibly move into the requirement's own
    // category (e.g. SoC Common Curriculum), not stay wherever autoCategoryId
    // first guessed (typically Unrestricted Electives, since a manually mapped
    // code by definition didn't match any RequirementRule.fulfilledBy) — otherwise
    // its AU counts toward the wrong category's target even though the
    // requirement checklist shows it fulfilled.
    const categoryId = major?.requirements.find((r) => r.name === requirementName)?.categoryId;
    if (categoryId) {
      setSemesters((prev) => recategorizeModule(prev, moduleCode, categoryId));
      setWaivedModules((prev) => recategorizeWaivedModule(prev, moduleCode, categoryId));
    }
  }, [major]);

  const removeRequirementMapping = useCallback((requirementName: string, moduleCode: string) => {
    setRequirementMappings((prev) => {
      const existing = prev[requirementName] ?? [];
      if (!existing.includes(moduleCode)) return prev;
      const remaining = existing.filter((code) => code !== moduleCode);
      const next = { ...prev };
      if (remaining.length === 0) delete next[requirementName];
      else next[requirementName] = remaining;
      return next;
    });
    // Symmetric with addRequirementMapping: once unmapped, the module no longer
    // has a specific reason to sit in the requirement's category, so recompute
    // a sensible category the same way a freshly-added module would get one.
    if (major) {
      const fallbackCategoryId = autoCategoryId(major, moduleCode);
      setSemesters((prev) => recategorizeModule(prev, moduleCode, fallbackCategoryId));
      setWaivedModules((prev) => recategorizeWaivedModule(prev, moduleCode, fallbackCategoryId));
    }
  }, [major]);

  const switchMajor = useCallback(
    (newMajorId: string) => {
      if (!majors.some((m) => m.id === newMajorId)) return;
      const newMajor = resolveMajor(newMajorId, collegeId);
      const nextPlan = mode === 'personal' ? loadPlanForMajor(newMajor) : jsonDefaultPlan(newMajor);
      setSemesters(nextPlan.semesters);
      setWaivedModules(nextPlan.waivedModules);
      setSecondMajorIdState(nextPlan.secondMajorId);
      setDoubleDegreeId(nextPlan.doubleDegreeId);
      setMinorIds(nextPlan.minorIds);
      setRequirementMappings(nextPlan.requirementMappings);
      setSpecialProgrammesState(nextPlan.specialProgrammes);
      setMajorId(newMajorId);
      if (mode === 'personal') rememberMajorId(newMajorId);
    },
    [majors, mode],
  );

  /** A sample plan for the student's whole combination (degree, college, second degree, second
   * major, minors, pathways), generated from the requirements with the fewest units. */
  // every generated plan can be undone, back to the plan before the first one (kept for this visit)
  const [planHistory, setPlanHistory] = useState<{ majorId: string; semesters: StudentSemester[]; waivedModules: WaivedModule[]; requirementMappings: Record<string, string[]> }[]>([]);
  const latest = useRef({ semesters, waivedModules, requirementMappings });
  latest.current = { semesters, waivedModules, requirementMappings };
  const undoGenerate = useCallback(() => {
    const last = planHistory[planHistory.length - 1];
    if (!last || last.majorId !== rawMajor.id) return;
    setPlanHistory((h) => h.slice(0, -1));
    setSemesters(last.semesters);
    setWaivedModules(last.waivedModules);
    setRequirementMappings(last.requirementMappings);
  }, [planHistory, rawMajor.id]);
  const canUndoGenerate = planHistory.length > 0 && planHistory[planHistory.length - 1].majorId === rawMajor.id;

  const generateSamplePlan = useCallback((template: PlanTemplate = 'standard') => {
    const before = latest.current;
    const goals = goalsOf(storage.readJSON(PLAN_GOALS_KEY, {}));
    const ddp = doubleDegreeProgramme;
    const ddpWaived = (ddp?.waivedModules ?? []).map(({ reason: _r, ...w }) => ({ ...w, categoryId: ddpCategoryOf(ddp!, w.code), autoSource: `ddp:${ddp!.id}` }));
    const waived = [...(rawMajor.defaultWaivedModules ?? []), ...autoWaivedOf(rawMajor), ...ddpWaived];
    const units: Record<string, number> = {};
    for (const w of waived) {
      units[w.categoryId] = (units[w.categoryId] ?? 0) + w.mcs;
      if (w.autoSource === 'prerequisite') units[`free:${w.categoryId}`] = (units[`free:${w.categoryId}`] ?? 0) + w.mcs;
    }
    const secondaries = [...(ddp ? [ddp] : []), ...secondMajors.filter((p) => p.id === secondMajorId), ...minors.filter((p) => minorIds.includes(p.id))];
    const extra: WaivedModule[] = [];
    const generate = (fromSecond?: { codes: string[]; units: number }) => {
      extra.length = 0;
      const built = buildPlanMajor(rawMajor, secondMajorId, minorIds, nocDuration, secondMajors, minors, doubleDegreeId, undefined, units, fromSecond);
      const onWaive = (code: string, categoryId: string) => extra.push({ code, name: built.moduleCatalog[code]?.name ?? code, mcs: built.moduleCatalog[code]?.mcs ?? 4, categoryId });
      return withPlan(built, planContext(built, { secondaries, secondId: ddp?.id ?? null, waived: rowWaivers(waived).map((w) => w.code), credited: polytechnicApcUnits, onWaive, ...goals, ...(ddp && RULES.doubleDegree.dropsSecondUnrestrictedElectives ? { ueUnits: 0 } : {}) }));
    };
    // second-degree courses the plan uses as first-degree electives (DAO2703 for CS) lower that
    // bucket, so the plan is built again with the lower target
    let planned = generate();
    const used = planned.defaultPlan.map((e) => ({ code: e.moduleCode, mcs: planned.moduleCatalog[e.moduleCode]?.mcs ?? 4 }));
    const fromSecond = electivesFromSecondOf(ddp, used);
    if (fromSecond.units) planned = generate(fromSecond);
    // a new plan starts over: bridging courses removed from the old one may be listed again
    storage.removeWhere(`moderated.bridgeRemoved:${rawMajor.id}:`);
    const next = defaultPlanToSemesters(planned, { template });
    // a plan the same as the one shown is no step to undo
    if (JSON.stringify(next) !== JSON.stringify(before.semesters)) setPlanHistory((h) => [...h.filter((x) => x.majorId === rawMajor.id), { majorId: rawMajor.id, ...before }]);
    setSemesters(next);
    // waivers the finished plan calls for (MA1301 before an added second major's MA1521)
    const planWaived = (planned.defaultWaivedModules ?? []).filter((w) => ![...waived, ...extra].some((x) => x.code === w.code));
    setWaivedModules(normalizeWaivedModules(planned, [...waived, ...extra, ...planWaived]));
    setRequirementMappings({});
  }, [rawMajor, doubleDegreeProgramme, secondMajorId, minorIds, nocDuration, secondMajors, minors, doubleDegreeId, polytechnicApcUnits, specialProgrammes]);

  const addOrMoveModule = useCallback((year: number, sem: number, module: PlacedModule, insertBeforeCode?: string) => {
    setSemesters((prev) => (major ? moveLinkedModules(major, prev, year, sem, module, insertBeforeCode) : upsertModule(prev, year, sem, module, insertBeforeCode)));
    setWaivedModules((prev) => prev.filter((m) => m.code !== module.code));
  }, [major]);

  /** Apply module changes made in the Grade Predictor (see shared/moduleSync). */
  const applyExternalModules = useCallback((changes: SyncChanges) => {
    if (!major) return;
    // a module the student added in another tab goes in the plan even if it was waived here: the
    // later action is the one that counts
    const unwaive = new Set(changes.add.map((e) => e.code).filter((code) => waivedModules.some((w) => w.code === code)));
    if (unwaive.size) setWaivedModules((prev) => prev.filter((w) => !unwaive.has(w.code)));
    setSemesters((prev) => {
      let next = prev;
      const ensure = (year: number, sem: number) => {
        if (next.some((s) => s.year === year && s.sem === sem)) return;
        next = [...next, { year, sem, modules: [] }].sort(compareTerms);
      };
      for (const code of changes.remove) next = removeModule(next, code);
      for (const e of changes.move) {
        const was = next.flatMap((s) => s.modules).find((m) => m.code === e.code);
        if (!was) continue;
        const found = Number.isInteger(e.units) && e.units >= 0 ? { ...was, mcs: termUnits(e.code, e.units) } : was;
        ensure(e.year, e.sem);
        next = spanOf(e.code) > 1 ? placeSpanning(next, e.year, e.sem, found) : upsertModule(next, e.year, e.sem, found);
      }
      for (const e of changes.add) {
        if (next.some((s) => s.modules.some((m) => m.code === e.code))) continue;
        ensure(e.year, e.sem);
        const added = { code: e.code, name: e.title || e.code, mcs: Number.isInteger(e.units) && e.units >= 0 ? e.units : 4, categoryId: autoCategoryId(major, e.code) };
        next = spanOf(e.code) > 1 ? placeSpanning(next, e.year, e.sem, added) : upsertModule(next, e.year, e.sem, added);
      }
      return next;
    });
  }, [major, waivedModules]);

  const addSpecialTerm = useCallback((year: number, sem: number) => {
    setSemesters((prev) => {
      if (prev.some((s) => s.year === year && s.sem === sem)) return prev;
      const next = [...prev, { year, sem, modules: [] }];
      return next.sort(compareTerms);
    });
  }, []);

  const deleteSpecialTerm = useCallback((year: number, sem: number) => {
    setSemesters((prev) => prev.filter((s) => !(s.year === year && s.sem === sem)));
  }, []);

  const [lastRemovedModule, setLastRemovedModule] = useState<{
    module: PlacedModule;
    year: number;
    sem: number;
    insertBeforeCode?: string;
  } | null>(null);
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [previousPlanSnapshot, setPreviousPlanSnapshot] = useState<SavedPlanState | null>(null);
  const undoAiTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    if (undoAiTimeoutRef.current) clearTimeout(undoAiTimeoutRef.current);
  }, []);

  const deleteModule = useCallback((moduleCode: string, year?: number, sem?: number) => {
    const target = year && sem ? { year, sem } : undefined;
    const semester = target ? semesters.find((s) => s.year === target.year && s.sem === target.sem) : undefined;
    const index = semester?.modules.findIndex((m) => m.code === moduleCode) ?? -1;

    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    if (semester && index >= 0) {
      setLastRemovedModule({
        module: semester.modules[index],
        year: semester.year,
        sem: semester.sem,
        insertBeforeCode: semester.modules[index + 1]?.code,
      });
      undoTimeoutRef.current = setTimeout(() => setLastRemovedModule(null), UNDO_DELETE_MS);
    } else {
      setLastRemovedModule(null);
    }

    setSemesters((prev) => removeModule(prev, moduleCode, spanOf(moduleCode) > 1 ? undefined : target));
  }, [semesters]);

  const undoDelete = useCallback(() => {
    if (!lastRemovedModule) return;
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
    setSemesters((prev) => (spanOf(lastRemovedModule.module.code) > 1 ? placeSpanning : upsertModule)(
      prev, lastRemovedModule.year, lastRemovedModule.sem, lastRemovedModule.module, lastRemovedModule.insertBeforeCode,
    ));
    setLastRemovedModule(null);
  }, [lastRemovedModule]);

  const updateModule = useCallback(
    (
      oldCode: string,
      updates: PlacedModule,
      destination?: { year: number; sem: number },
    ): { ok: true } | { ok: false; error: string } => {
      const code = updates.code.trim().toUpperCase();
      if (!code) return { ok: false, error: 'Module code is required.' };
      const existing = [...semesters.flatMap((s) => s.modules), ...waivedModules].find((m) => m.code === oldCode);
      const name = updates.name.trim() || code;
      // whole units only; 0 is allowed (STR1000, STR2000)
      if (!Number.isInteger(updates.mcs) || updates.mcs < 0) return { ok: false, error: 'Units must be a whole number, 0 or more.' };
      const mcs = updates.mcs;

      if (code !== oldCode) {
        const codeTaken =
          semesters.some((s) => s.modules.some((m) => m.code === code)) ||
          waivedModules.some((m) => m.code === code);
        if (codeTaken) return { ok: false, error: 'Module already in your plan.' };
      }

      if (destination) {
        const target = semesters.find(s => s.year === destination.year && s.sem === destination.sem);
        if (!target) return { ok: false, error: 'Choose an existing semester.' };
        const linked = major.sameSemesterGroups?.find(codes => codes.includes(oldCode)) ?? [oldCode];
        const others = target.modules.filter(m => !linked.includes(m.code)).reduce((sum, m) => sum + m.mcs, 0);
        const linkedMc = semesters.flatMap(s => s.modules).filter(m => linked.includes(m.code) && m.code !== oldCode).reduce((sum, m) => sum + m.mcs, 0);
        if (target.year === 1 && target.sem === 1 && others + mcs + linkedMc > Y1S1_MAX) return { ok: false, error: `Y1S1 max is ${Y1S1_MAX} AU.` };
      }
      const currentSemester = semesters.find(s => s.modules.some(m => m.code === oldCode));
      if (!destination && currentSemester?.year === 1 && currentSemester.sem === 1 && mcs > (existing?.mcs ?? 0) && currentSemester.modules.reduce((sum, m) => sum + (m.code === oldCode ? mcs : m.mcs), 0) > Y1S1_MAX) {
        return { ok: false, error: `Y1S1 max is ${Y1S1_MAX} AU.` };
      }
      const next: PlacedModule = {
        code, name, mcs, categoryId: updates.categoryId,
        ...(updates.allocationPreferences !== undefined
          ? { allocationPreferences: normalizeAllocationPreferences(updates.allocationPreferences) ?? {} } : {}),
        ...(updates.excludedProgrammeIds !== undefined ? { excludedProgrammeIds: updates.excludedProgrammeIds } : {}),
        ...(existing?.noDoubleCount && code === oldCode ? { noDoubleCount: true } : {}),
      };
      setSemesters((prev) => {
        const moved = destination && existing ? moveLinkedModules(major, prev, destination.year, destination.sem, existing) : prev;
        return renameModule(moved, oldCode, next);
      });
      setWaivedModules(prev => prev.map(m => m.code === oldCode ? { ...m, ...next } : m));
      return { ok: true };
    },
    [major, semesters, waivedModules],
  );

  const addWaivedModule = useCallback((module: WaivedModule) => {
    setWaivedModules((prev) => [...prev.filter((m) => m.code !== module.code), module]);
    setSemesters((prev) => removeModule(prev, module.code));
  }, [major]);

  const deleteWaivedModule = useCallback((moduleCode: string) => {
    // a removal is final: a rule that would add the course back (a college or double-degree
    // waiver, a bridging course a planned course needs) leaves it out from now on
    const w = waivedModules.find((m) => m.code === moduleCode);
    // (a bridging course is held back however it was listed: by the rule, or by the degree's data)
    if (w?.autoSource === 'prerequisite' || isBridging(moduleCode)) storage.write(`moderated.bridgeRemoved:${rawMajor.id}:${moduleCode}`, '1');
    else if (w?.autoSource) storage.write(`moderated.autoWaived:${rawMajor.id}:${moduleCode}`, '1');
    setWaivedModules((prev) => prev.filter((m) => m.code !== moduleCode));
  }, [waivedModules, rawMajor.id]);

  /** "Load sample plan" in the planner: the generated plan for the current choices (an empty one for 'scratch'). */
  const resetPlan = useCallback(
    (template: PlanTemplate | 'scratch' = 'standard') => {
      if (template === 'scratch') {
        setSemesters(createEmptySemesters());
        setWaivedModules(normalizeWaivedModules(rawMajor, rawMajor.defaultWaivedModules));
        setRequirementMappings({});
        return;
      }
      generateSamplePlan(template);
      if (template === 'poly-accelerated' || template === 'poly-balanced') setPolytechnicApcUnitsState(20);
    },
    [rawMajor, generateSamplePlan],
  );

  /** Open a plan from a link: as the student's own plan ('personal', saved) or to look over
   * without touching theirs ('review'). */
  const loadSharedPlan = useCallback((shared: SharePlan, as: PlanMode) => {
    // links made before plain degrees name the NUS College-bound degree
    const importedCollege = LEGACY_MAJOR_IDS[shared.majorId] ? LEGACY_COLLEGE : shared.collegeId !== undefined ? shared.collegeId : collegeId;
    const newMajorId = migrateMajorId(shared.majorId) ?? shared.majorId;
    if (!majors.some((m) => m.id === newMajorId)) return false;
    const newMajor = resolveMajor(newMajorId, importedCollege);
    const secondId = shared.secondMajorId && secondMajors.some((m) => m.id === shared.secondMajorId) ? shared.secondMajorId : null;
    const minorList = (shared.minorIds ?? []).filter((id) => minors.some((m) => m.id === id)).slice(0, MAX_MINORS);
    const linked = shared.specialProgrammes ?? shared.specialProgramme ?? null;
    const pathways = normalizeSpecialProgrammes(linked, linked, shared.nocDuration ?? null);
    const importedMajor = buildPlanMajor(newMajor, secondId, minorList, getNocDuration(pathways), secondMajors, minors);
    setCollegeIdState(importedCollege);
    setMode(as);
    setDoubleDegreeId(normalizeDoubleDegreeId(shared.doubleDegreeId ?? null));
    setSemesters(normalizeSemesters(importedMajor, shared.semesters));
    setWaivedModules(normalizeWaivedModules(importedMajor, shared.waivedModules));
    setSecondMajorIdState(secondId);
    setMinorIds(minorList);
    setRequirementMappings(normalizeRequirementMappings(shared.requirementMappings ?? {}));
    setSpecialProgrammesState(pathways);
    setPolytechnicApcUnitsState(shared.polytechnicApcUnits ?? 0);
    setMajorId(newMajorId);
    if (as === 'personal') rememberMajorId(newMajorId);
    return true;
  }, [majors, secondMajors, minors, collegeId]);

  const exitReviewMode = useCallback(() => {
    const personalId = majors.some((m) => m.id === personalMajorId) ? personalMajorId : defaultMajor.id;
    const personalCollege = savedCollegeId(personalId);
    setCollegeIdState(personalCollege);
    const personalMajor = resolveMajor(personalId, personalCollege);
    if (!personalMajor) return;
    const personalPlan = loadPlanForMajor(personalMajor);
    setMode('personal');
    setSemesters(personalPlan.semesters);
    setWaivedModules(personalPlan.waivedModules);
    setSecondMajorIdState(personalPlan.secondMajorId);
    setDoubleDegreeId(personalPlan.doubleDegreeId);
    setMinorIds(personalPlan.minorIds);
    setRequirementMappings(personalPlan.requirementMappings);
    setSpecialProgrammesState(personalPlan.specialProgrammes);
    setPolytechnicApcUnitsState(personalPlan.polytechnicApcUnits ?? 0);
    setMajorId(personalMajor.id);
  }, [majors, personalMajorId, defaultMajor]);

  const applyAiPlan = useCallback(
    (
      newSemesters: StudentSemester[],
      recommendedMinorId?: string | null,
      recommendedSpecialProgramme?: SpecialProgramme | null,
    ) => {
      if (!major) return;
      if (undoAiTimeoutRef.current) clearTimeout(undoAiTimeoutRef.current);
      setPreviousPlanSnapshot({
        semesters,
        waivedModules,
        doubleDegreeId,
        secondMajorId,
        minorIds,
        requirementMappings,
        nocDuration,
        specialProgrammes,
        polytechnicApcUnits,
      });
      undoAiTimeoutRef.current = setTimeout(() => setPreviousPlanSnapshot(null), 15000);

      setSemesters(newSemesters);
      if (recommendedMinorId && !minorIds.includes(recommendedMinorId)) {
        setMinorIds((prev) => [...prev, recommendedMinorId].slice(0, MAX_MINORS));
      }
      if (recommendedSpecialProgramme) {
        setSpecialProgrammesState(current => normalizeSpecialProgrammes([...current, recommendedSpecialProgramme]));
      }
    },
    [major, semesters, waivedModules, doubleDegreeId, secondMajorId, minorIds, requirementMappings, nocDuration, specialProgrammes, polytechnicApcUnits],
  );

  const undoAiPlan = useCallback(() => {
    if (!previousPlanSnapshot) return;
    if (undoAiTimeoutRef.current) clearTimeout(undoAiTimeoutRef.current);
    setSemesters(previousPlanSnapshot.semesters);
    setWaivedModules(previousPlanSnapshot.waivedModules);
    setSecondMajorIdState(previousPlanSnapshot.secondMajorId);
    setDoubleDegreeId(previousPlanSnapshot.doubleDegreeId);
    setMinorIds(previousPlanSnapshot.minorIds);
    setRequirementMappings(previousPlanSnapshot.requirementMappings);
    setSpecialProgrammesState(previousPlanSnapshot.specialProgrammes);
    setPolytechnicApcUnitsState(previousPlanSnapshot.polytechnicApcUnits ?? 0);
    setPreviousPlanSnapshot(null);
  }, [previousPlanSnapshot]);

  const dismissAiUndo = useCallback(() => {
    if (undoAiTimeoutRef.current) clearTimeout(undoAiTimeoutRef.current);
    setPreviousPlanSnapshot(null);
  }, []);

  const requirements = major
    ? computeRequirements(major, semesters, rowWaivers(waivedModules), requirementMappings, specialProgrammes)
    : [];
  const stats = major ? computeStats(major, semesters, waivedModules) : { totalMc: 0, byCategory: {} };

  return {
    applyExternalModules,
    doubleDegreeProgramme,
    toggleDoubleCount,
    doubleDegreeId,
    setDoubleDegreeId,
    collegeId,
    setCollegeId,
    generateSamplePlan,
    undoGenerate,
    canUndoGenerate,
    // degree pickers and Explore show each degree as this student would read it (with their college)
    majors: majorsWithCollege,
    major,
    majorId,
    secondMajors,
    minors,
    secondMajorId,
    minorIds,
    setSecondMajorId,
    toggleMinorId,
    nocDuration,
    specialProgrammes,
    togglePathway,
    polytechnicApcUnits,
    setPolytechnicApcUnits,
    requirementMappings,
    addRequirementMapping,
    removeRequirementMapping,
    semesters,
    waivedModules,
    stats,
    requirements,
    switchMajor,
    addOrMoveModule,
    deleteModule,
    lastRemovedModule,
    undoDelete,
    updateModule,
    addWaivedModule,
    deleteWaivedModule,
    addSpecialTerm,
    deleteSpecialTerm,
    resetPlan,
    loadSharedPlan,
    applyAiPlan,
    undoAiPlan,
    dismissAiUndo,
    hasAiUndo: previousPlanSnapshot !== null,
    exitReviewMode,
    isReviewMode: mode === 'review',
    getCompletedCodes: (year: number, sem: number) => getCompletedCodesUpTo(semesters, year, sem),
  };
};
