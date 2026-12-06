/** What Home lists, built from the planner's data files (legacy build.py made the same object at
 * build time): every degree the planner has plus the few it doesn't, the official double-degree
 * pairs, second majors, minors, colleges and the ids older saved profiles may hold. */
import officialDdps from '@shared/data/rules/double-degree-programmes.json';
import halls from '../../../shared/data/halls/halls.json';
import homeOnly from '@shared/data/rules/home-only-degrees.json';
import legacyIds from '@shared/data/rules/legacy-ids.json';
import university from '@shared/data/rules/university.json';

const values = <T>(files: Record<string, unknown>) => Object.values(files).map((m) => (m as { default: T }).default);
const byLabel = <T>(key: (x: T) => string) => (a: T, b: T) => (key(a).toLowerCase() < key(b).toLowerCase() ? -1 : key(a).toLowerCase() > key(b).toLowerCase() ? 1 : 0);

interface DegreeFile { id: string; label: string; degree: string; school: string; reviewedOn?: string; batches?: string[] }
interface ProgrammeFile { id: string; label: string; excludedDegrees?: string[]; notes?: string }
interface CollegeFile { id: string; label: string }
interface PairFile { id: string; degrees: [string, string] }

/** A degree on Home's list: label, degree name, school, and the planner's id when it has one. */
/** A degree: label, degree name, school, the planner's degree id (p), and from its file the date its
 * requirements were last checked (r) and the cohorts they apply to (b, e.g. "AY2026/2027"). */
export interface HomeDegree { l: string; d: string; s: string; p?: string; r?: string; b?: string[] }
/** A second major or minor: the degrees it can't be taken with (x), and notes naming its start term. */
export interface HomeProgramme { id: string; label: string; x?: string[]; notes?: string }

const degreeFiles = values<DegreeFile>(import.meta.glob('../../../shared/data/degrees/*.json', { eager: true }));
const pairFiles = values<PairFile>(import.meta.glob('../../../shared/data/double-degrees/*.json', { eager: true }));
const collegeFiles = values<CollegeFile>(import.meta.glob('../../../shared/data/colleges/*.json', { eager: true })).sort(byLabel((c) => c.label));
const progs = (files: Record<string, unknown>): HomeProgramme[] => values<ProgrammeFile>(files)
  .map((d) => ({ id: d.id, label: d.label, ...(d.excludedDegrees?.length ? { x: d.excludedDegrees } : {}), ...(d.notes ? { notes: d.notes } : {}) }))
  .sort(byLabel((x) => x.label));

const degrees: HomeDegree[] = [
  ...degreeFiles.map((g) => ({ l: g.label, d: g.degree, s: g.school, p: g.id, ...(g.reviewedOn ? { r: g.reviewedOn } : {}), ...(g.batches ? { b: g.batches } : {}) })),
  ...homeOnly.degrees.map((d) => ({ l: d.label, d: d.degree, s: d.school })),
].sort(byLabel((d) => d.l));

// second-degree suggestions: every pair inside an official double degree programme, by Home label
const labelOf = new Map(degreeFiles.map((m) => [m.id, m.label]));
const pairs = new Map<string, Map<string, string>>();
for (const p of officialDdps.programmes) {
  for (const a of p.sides[0]) for (const b of p.sides[1]) {
    if (a === b) continue;
    for (const [x, y] of [[a, b], [b, a]]) {
      const lx = labelOf.get(x), ly = labelOf.get(y);
      if (!lx || !ly) continue;
      if (!pairs.has(lx)) pairs.set(lx, new Map());
      if (!pairs.get(lx)!.has(ly)) pairs.get(lx)!.set(ly, p.id);
    }
  }
}

export const HOME_DATA = {
  degrees,
  /** first degree's label → [second degree's label, official programme id][] */
  ddPairs: Object.fromEntries([...pairs].map(([k, v]) => [k, [...v]])) as Record<string, [string, string][]>,
  secondMajors: progs(import.meta.glob('../../../shared/data/second-majors/*.json', { eager: true })),
  minors: progs(import.meta.glob('../../../shared/data/minors/*.json', { eager: true })),
  colleges: collegeFiles.map((c) => c.label),
  /** Halls of Residence, A to Z (no academic effect) */
  halls: [...halls.halls].sort(byLabel((h) => h.label)),
  /** the newer residential Houses, A to Z (no academic effect; saved like a hall) */
  houses: [...halls.houses].sort(byLabel((h) => h.label)),
  maxMinors: university.maxMinors as number,
  // ids older saved profiles may hold (the planner reads the same files)
  legacy: {
    majors: legacyIds.majors as Record<string, string>,
    college: collegeFiles.find((c) => c.id === legacyIds.college)?.label ?? legacyIds.college,
    doubleDegrees: Object.fromEntries(pairFiles.map((p) => [p.id, p.degrees[1]])) as Record<string, string>,
  },
  /** the degree files themselves, for the data freshness note */
  degreeFiles,
};
export type HomeData = typeof HOME_DATA;
