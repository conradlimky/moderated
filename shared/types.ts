export type Category = string;

export interface Module {
  code: string;
  name: string;
  mcs: number;
}

export interface MajorCategory {
  id: string;
  label: string;
  mcTarget?: number;
  color: string;
}

export interface RequirementRule {
  name: string;
  /** how the row reads before a course fills it: a stand-in code (NTW20XX) over the requirement's name */
  display?: { code: string; name: string; units?: number };
  /** don't list courses that could fill it (NSW, NGN, …: there is one course, the row already names it) */
  noSuggest?: boolean;
  /** Unit-based rules must use actual course units, not assume 4 units per course. */
  minUnits?: number;
  excludedCodes?: string[];
  /** Courses can be used once across rows sharing this group. */
  allocationGroup?: string;
  /** Only apply this row when the specified course is present. */
  whenCourse?: string;
  /** Alternative versions of a course count once within a unit/count rule. */
  equivalentGroups?: string[][];
  /** Module codes that satisfy this requirement. An entry ending in "*" matches by prefix
   * (e.g. "NTW*" matches any NTW-coded section); other entries match exactly. */
  fulfilledBy: string[];
  /** Number of distinct matching modules needed to satisfy this requirement. Defaults to 1. */
  count?: number;
  /** Making Connections only: MCEs the programme already waives as a PWW (programme with
   * waivers), e.g. 3 of 6 for Data Science and Economics. A PWW needs one HSS and one ST
   * course, and an NOC only waives more when its own waiver is larger. */
  pwwWaivers?: number;
  /** Shown under the row while it is not met: how to clear it. */
  hint?: string;
  /** Making Connections only: the NHS courses that also clear GE: Cultures & Connections. */
  culturesConnections?: string[];
  /** Shown together under one heading in a programme panel (e.g. 'business-major'). */
  group?: string;
  /** Units a course may contribute at most (the IHT counts 8 of its 12 units for the BBA). */
  unitCaps?: Record<string, number>;
  /** Groups this requirement under a MajorCategory (by id) in the requirements checklist.
   * Rows without one are rendered under a fallback "Other" group. */
  categoryId?: string;
  /** Alternative ways to satisfy this requirement instead of `fulfilledBy`/`count` — each
   * inner array must be placed/waived IN FULL (e.g. NUS Information Security's capstone:
   * IFS4205 alone, OR CS4238 together with IFS4103). Satisfied when the plain
   * `fulfilledBy`/`count` check passes OR any one altGroup's codes are all present. */
  altGroups?: string[][];
}

export interface FocusArea {
  id: string;
  label: string;
  /** Primary courses. Completing the focus area draws from this list. */
  primaries: string[];
  /** Related courses that indicate the area but do not count toward completion. */
  electives?: string[];
  /** Distinct primaries needed to complete the area. Defaults to 3. */
  minCourses?: number;
  /** Of those, how many must be at level-4000 or above. Defaults to 1. */
  minSeniorCourses?: number;
}

export interface IndustryExperienceRule {
  minUnits: number;
  maxUnits: number;
  /** Exact course codes that count as Industry Experience. */
  courses: string[];
  /** Dissertation course that may replace Industry Experience (GPA/Honours gated). */
  dissertationAlternative?: string;
}

export interface TechnicalElectivesRule {
  minUnits: number;
  /** Exact course codes that count toward this requirement. */
  courses: string[];
}

/** The multi-constraint Breadth & Depth requirement (e.g. NUS CS, AI). Checked
 * over courses the student has tagged with `categoryId`. A major satisfies its
 * "pick technical depth" constraint via exactly one of two mechanisms:
 * `major.focusAreas` (CS: complete 1 of N named areas) or `technicalElectives`
 * (AI: ≥N units from a flat list, no named areas) — whichever is present drives
 * that constraint; a major should not need both. */
export interface BreadthDepthConfig {
  categoryId: string;
  totalUnits: number;
  minLevel4000Units: number;
  industryExperience: IndustryExperienceRule;
  /** Internships and dissertations listed in the Breadth & Depth panel (CP3880, CP4101). */
  internships?: string[];
  technicalElectives?: TechnicalElectivesRule;
  /** Allowed code prefixes for every non-Industry-Experience course. */
  allowedPrefixes: string[];
  /** Max units of courses matching `cpPrefix`, excluding Industry Experience. */
  maxCpUnits: number;
  cpPrefix: string;
}

export interface ElectiveCategory {
  id: string;
  label: string;
  /** Module codes belonging to this named elective category. */
  courses: string[];
}

/** A named track of a programme's electives (Financial Analytics): `minCourses` of `courses`. */
export interface ElectiveTrack {
  id: string;
  label: string;
  /** Module codes recommended for this specialisation track. */
  courses: string[];
  /** Distinct courses needed to complete this specialisation. Defaults to `courses.length`. */
  minCourses?: number;
}

export interface PrefixCountRule {
  /** Course-code prefix, e.g. "BT". */
  prefix: string;
  /** Distinct matching courses needed. */
  minCourses: number;
}

/** The named-elective-category Programme Electives requirement (e.g. NUS
 * Business Analytics, Business AI Systems): pick `minCourses` distinct
 * courses drawn from `categories`' pooled course lists, subject to
 * cross-cutting minimums. Distinct from `BreadthDepthConfig` (CS/AI), which
 * centers on Focus Areas + Industry Experience rather than named elective
 * categories + optional specialisation tracks. */
export interface ProgrammeElectivesConfig {
  categoryId: string;
  totalUnits: number;
  minCourses: number;
  minLevel4000Courses?: number;
  minPrefixCourses?: PrefixCountRule[];
  categories: ElectiveCategory[];
  specialisations?: ElectiveTrack[];
}

export interface DefaultPlanEntry {
  year: number;
  sem: number;
  moduleCode: string;
  categoryId: string;
  locked?: boolean;
}

export interface PlacedModule extends Module {
  /** Secondary programmes explicitly not using this course. Omitted means automatic eligibility. */
  excludedProgrammeIds?: string[];
  /** Per-programme, per-requirement choices. Missing entries let the allocator choose. */
  allocationPreferences?: AllocationPreferences;
  categoryId: string;
  /** The student switched off counting this course towards both degrees / majors. */
  noDoubleCount?: boolean;
  /** waived by a rule (college or double degree), e.g. "college:nus-college"; leaves when the rule stops applying */
  autoSource?: string;
}

export type AllocationChoice = 'include' | 'exclude';
export type AllocationPreferences = Record<string, Record<string, AllocationChoice>>;

export type WaivedModule = PlacedModule;

export interface Major {
  /** plain degree this was composed from, and the college modifier applied (if any) */
  degreeId?: string;
  collegeId?: string | null;
  facultyId?: string;
  requirementStatus?: 'review-needed' | 'partial' | 'verified';
  /** courses a college or rule waives automatically (IS2101 cleared by NTW), with why */
  autoWaivedModules?: (WaivedModule & { reason?: string })[];
  businessMajors?: string[];
  businessInternships?: string[];
  /** Why a bucket's target is lower than its base: waived courses, PWW, NOC, double counting. */
  targetCuts?: Record<string, { label: string; units: number }[]>;
  /** Double degree only: course-code patterns (ACC3*) that file under one of its buckets. */
  categoryPatterns?: [string, string][];
  /** Double degree only: second-degree courses filling first-degree electives (lowers Breadth & Depth). */
  electivesFromSecond?: { codes: string[]; units: number };
  /** Double degree only: AU that count towards both degrees (placed once, counted twice). */
  sharedUnits?: number;
  id: string;
  label: string;
  school: string;
  specialisation?: string;
  /** Matriculation batches this major's data applies to, e.g. ["AY2025/2026"]
   * or ["AY2023/2024", "AY2024/2025", "AY2025/2026"] for a curriculum that
   * hasn't changed across multiple intakes. */
  batches: string[];
  totalMcTarget: number;
  categories: MajorCategory[];
  requirements: RequirementRule[];
  focusAreas?: FocusArea[];
  breadthDepth?: BreadthDepthConfig;
  programmeElectives?: ProgrammeElectivesConfig;
  /** Module groups that must share the same semester placement. */
  sameSemesterGroups?: string[][];
  moduleCatalog: Record<string, Module>;
  /** Category for courses the plan should file somewhere specific (double-degree substitutes). */
  categoryHints?: Record<string, string>;
  defaultPlan: DefaultPlanEntry[];
  defaultWaivedModules?: WaivedModule[];
}

/** A second major or minor a student can additionally declare alongside their
 * primary major. Deliberately lean compared to `Major`: no `school`,
 * `batches`, `defaultPlan`, `categories`, or `breadthDepth` — a secondary
 * programme never owns semester placement or a per-category AU bar, it is
 * only ever checked against whichever modules the student has already
 * placed for their primary major. */
export interface SecondaryProgramme {
  /** double degree composed from two degree profiles without an official pairing */
  unofficial?: boolean;
  officialPairId?: string;
  /** Integrated honours thesis by home faculty: the student's first degree decides which one. */
  homeTheses?: { computing?: string; business?: string };
  /** Business internships and dissertation shown under the business major. */
  businessInternships?: string[];
  /** Second-degree courses that can stand in for first-degree electives while double-counted
   * (DOS3712, DBA3701, DBA3711, DBA4811 for CS electives), up to `maxCsElectives`. */
  csElectiveCodes?: string[];
  maxCsElectives?: number;
  /** Further second-degree courses that lower Breadth & Depth outside that limit (DAO2703). */
  csElectiveExtra?: string[];
  /** First-degree courses that also count as business electives (CS4234, CS4246) while double-counted. */
  bizElectiveCodes?: string[];
  /** Separate progress cards for parts of the programme (BIZ Common Curriculum, Business Function,
   * Business Major); rules join one through their `group`. */
  groups?: { id: string; label: string; units: number; color?: string }[];
  /** BBA majors (ids in bba-majors.json) this double degree can take on its business side. */
  businessMajors?: string[];
  /** Units a course counts for this programme at most. */
  unitCaps?: Record<string, number>;
  /** Courses this programme waives when it is added (ES2002, cleared by NTW at NUS College). */
  waivedModules?: { code: string; name: string; mcs: number; reason?: string }[];
  id: string;
  label: string;
  kind: 'second-major' | 'minor' | 'double-degree';
  /** 40 AU for a second major, 20 AU for a minor at NUS's standard sizes.
   * Also drives the double-counting cap: `mcTarget * 0.4`. */
  mcTarget: number;
  requirements: RequirementRule[];
  moduleCatalog: Record<string, Module>;
  school?: string;
  admission?: 'open' | 'restricted';
  sourceUrl?: string;
  reviewedOn?: string;
  notes?: string;
  requirementStatus?: 'review-needed' | 'partial' | 'verified';
  excludedPrimaryIds?: string[];
  /** Double degrees: the primary majors this programme pairs with. */
  primaryIds?: string[];
  /** Units that may count towards both programmes; defaults to 40% of `mcTarget`. */
  doubleCountCap?: number;
  /** When set, only these courses may count towards both programmes. */
  doubleCountCodes?: string[];
  /** Double degrees: courses that stand in for a primary-major course (e.g. MA1100 for CS1231S). */
  primarySubstitutes?: Record<string, string[]>;
}

export interface StudentSemester {
  year: number;
  sem: number;
  modules: PlacedModule[];
}

/** NUS Overseas Colleges duration. A student on NOC is on a "Programme-With-
 * Waivers" (PWW) that waives some Making Connections Electives only — NUSC
 * requirements, never Faculty/SoC common curriculum. 3-month NOC waives
 * nothing; approved internship courses may contribute to Industry Experience. */
export type NocDuration = '3-month' | '6-month' | '1-year';

/** NUSC Global Pathways / special-programme choices carried in the plan.
 * Only NOC currently changes the planner's Making Connections AU targets; the
 * other options are tracked so the plan can represent the official pathways. */
export type SpecialProgramme =
  | 'noc-3-month'
  | 'noc-6-month'
  | 'noc-1-year'
  | 'sep'
  | 'gex'
  | 'regional-iex'
  | 'siip';

export interface StudentPlan {
  majorId: string;
  collegeId?: string | null;
  doubleDegreeId?: string | null;
  /** At most 1 declared second major. */
  secondMajorId?: string;
  /** At most 3 declared minors. */
  minorIds?: string[];
  /** Declared NOC Programme-With-Waivers duration, if any. See {@link NocDuration}. */
  nocDuration?: NocDuration | null;
  /** Selected Global Pathways; only one NOC duration may be present. */
  specialProgrammes?: SpecialProgramme[];
  /** @deprecated Read only when migrating older plans. */
  specialProgramme?: SpecialProgramme | null;
  /** Advanced Placement Credits (APCs) granted (e.g. 20 AU for Polytechnic diploma). */
  polytechnicApcUnits?: number;
  /** Manual links from a requirement (by its `RequirementRule.name`) to planner
   * module codes that should count toward it even though they don't match its
   * `fulfilledBy` list. A mapped code only counts while that module is actually
   * placed (or waived) in the plan. */
  requirementMappings?: Record<string, string[]>;
  semesters: StudentSemester[];
  waivedModules?: WaivedModule[];
  lastUpdated: string;
}

/* ---------------------------------------------------------------------------------------------
 * Layered programme data (shared/data). General rules come first, specifics layer on top:
 *   rules/university.json  → GE pillars, double-degree framework, unit totals
 *   faculties/<id>.json    → a faculty's common curriculum (pillar slots + faculty courses)
 *   degrees/<id>.json      → one plain profile per degree: programme buckets, pillar fillers
 *   colleges/<id>.json     → a college modifier (NUS College): replacements, waivers, PWW
 *   double-degrees/<id>.json → what an official pairing adds to the general DDP rules
 * src/lib/compose.ts turns them into the runtime Major / SecondaryProgramme.
 * ------------------------------------------------------------------------------------------- */

export interface PillarDef { id: string; label: string; fulfilledBy: string[] }

export interface UniversityRules {
  degreeUnits: number;
  unitsPerCourse: number;
  recommended?: string[];
  pillars: PillarDef[];
  doubleDegree: { minUnits: number; doubleCountShare: number; pillarsOnce: boolean; sameFacultyCommonOnce: boolean; dropsSecondUnrestrictedElectives: boolean; sourceUrl: string };
  /** a second major's and a minor's units, and how many of them may also count elsewhere */
  secondMajor: { units: number; doubleCountMaxUnits: number };
  minor: { units: number; doubleCountMaxUnits: number };
  /** most minors a student may declare */
  maxMinors: number;
  /** units a regular semester: flagged below underload or above normal; never above max (Y1S1: firstSemesterMax) */
  semesterLoad: { underload: number; normal: number; max: number; firstSemesterMax: number };
}

/** One row of a faculty common curriculum. A pillar slot takes its course from the degree. */
export interface CommonRowDef {
  slot: string;
  /** the GE pillar this row satisfies, when the slot id is not itself a pillar id */
  pillar?: string;
  name?: string;
  fulfilledBy?: string[];
  count?: number;
  units?: number;
  degreeCourse?: boolean;
}

export interface FacultyProfile {
  id: string;
  label: string;
  sourceUrl?: string;
  common: { id: string; label: string; color: string };
  rows: CommonRowDef[];
}

/** How a degree fills a common-curriculum slot (CS1101S for Digital Literacy). */
export interface SlotFill {
  name?: string;
  fulfilledBy: string[];
  /** a course the degree itself names (not any course from a GE list) */
  degreeCourse?: boolean;
  /** the course's units already sit in this programme bucket (DSE1101 in the DSE major) */
  countsIn?: string;
}

/** A second major or minor: buckets and rows written like a degree's (`degrees/*.json`). */
export interface ProgrammeProfile {
  id: string;
  label: string;
  kind: 'second-major' | 'minor';
  school?: string;
  admission?: 'open' | 'restricted';
  sourceUrl?: string;
  reviewedOn?: string;
  notes?: string;
  requirementStatus?: 'review-needed' | 'partial' | 'verified';
  /** degrees whose students can't take it (the Mathematics minor for Mathematics majors) */
  excludedDegrees?: string[];
  categories: MajorCategory[];
  requirements: RequirementRule[];
  recommended?: string[];
}

export interface DegreeProfile {
  id: string;
  label: string;
  degree: string;
  faculty: string;
  /** the faculty or school students know it by (Faculty of Science within CHS); shown on Home and in Explore */
  school: string;
  sourceUrl?: string;
  reviewedOn?: string;
  batches: string[];
  /** cross-disciplinary programme: a programme with waiver at NUS College */
  xdp?: boolean;
  /** a programme with waiver at NUS College for another reason (a 100-unit major, such as Architecture) */
  pww?: boolean;
  requirementStatus?: 'review-needed' | 'partial' | 'verified';
  pillars: Record<string, SlotFill>;
  categories: MajorCategory[];
  requirements: RequirementRule[];
  focusAreas?: FocusArea[];
  breadthDepth?: BreadthDepthConfig;
  programmeElectives?: ProgrammeElectivesConfig;
  sameSemesterGroups?: string[][];
  defaultWaivedModules?: WaivedModule[];
  businessMajors?: string[];
  businessInternships?: string[];
  /** courses the sample plan generator prefers when a requirement offers a choice, most preferred first */
  recommended?: string[];
  /** recommended year and semester for the degree's own courses */
  terms?: Record<string, [number, number]>;
}

export interface CollegeRowDef {
  id: string;
  name: string;
  excludedCodes?: string[];
  display?: { code: string; name: string; units?: number };
  noSuggest?: boolean;
  fulfilledBy: string[];
  count?: number;
  units?: number;
  /** a degree course in this slot clears the row (BT1101 for Reasoning with Data) */
  degreeSlot?: string;
  whenDegreeCourse?: 'accept' | 'drop';
}

export interface CollegeOverlay {
  id: string;
  label: string;
  /** how the Home tab names the college */
  homeNames: string[];
  sourceUrl?: string;
  category: { id: string; label: string; color: string };
  rows: CollegeRowDef[];
  faculties: Record<string, { replaces: string[]; waives?: string[]; culturesConnections?: string[] }>;
  waivedBy?: Record<string, string>;
  pww?: { waivers: number; appliesTo: ('double-degree' | 'xdp')[]; hint: string };
  recommended?: string[];
  /** recommended terms for the college's courses; one read over several terms lists each */
  terms?: Record<string, [number, number] | [number, number][]>;
  /** a degree course slot the college can also fill (Acacia's UTC2851 for CS1010) */
  slotExtras?: Record<string, { ifAny: string[]; add: string[] }>;
}

/** What an official double degree adds to the general DDP rules. */
export interface DoubleDegreePair {
  id: string;
  /** [home degree, second degree] */
  degrees: [string, string];
  sourceUrl?: string;
  reviewedOn?: string;
  notes?: string;
  doubleCountCap?: number;
  doubleCountCodes?: string[];
  primarySubstitutes?: Record<string, string[]>;
  unitCaps?: Record<string, number>;
  csElectiveCodes?: string[];
  maxCsElectives?: number;
  csElectiveExtra?: string[];
  bizElectiveCodes?: string[];
  homeTheses?: { computing?: string; business?: string };
  /** second-degree courses the guide exempts (DAO2702 for computing students) */
  exempt?: string[];
  /** only these parts of the second degree are read (the Mathematics major for CS + Math) */
  secondParts?: string[];
  excludeBusinessMajors?: string[];
  rowExtras?: Record<string, string[]>;
  rowRemovals?: Record<string, string[]>;
  rowEquivalents?: Record<string, string[][]>;
}
