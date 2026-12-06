/**
 * Specialisations: named tracks a student may pick within one card (a CS focus area, a BBA
 * major, a Business Analytics elective track). Every kind is read into one model and checked by one rule, so every degree that has
 * them shows them the same way.
 *
 * A specialisation is complete when the plan holds every compulsory course (or a course that
 * stands in for it) and, for each group, at least `count` of its courses, of which at least
 * `senior.count` are at `senior.level` or above. A course counts once: a compulsory course
 * doesn't also count in a group, and a course used by one group isn't used by the next.
 * Course variants count as the course (BSN3702A for BSN3702). Electives are shown, not counted.
 */
import type { ElectiveTrack, FocusArea } from '@shared/types';
import bba from '@shared/data/bba-majors.json';
import { courseBase, courseLevel } from './studyPlan';

export interface SpecialisationGroup {
  label: string;
  count: number;
  courses: string[];
  senior?: { count: number; level: number };
}
export interface Specialisation {
  id: string;
  label: string;
  compulsory: string[];
  /** Codes that stand in for a compulsory course (TR3002N for BSN3702). */
  alternatives?: Record<string, string[]>;
  groups: SpecialisationGroup[];
  electives?: string[];
}
export interface SpecialisationStatus {
  spec: Specialisation;
  compulsoryDone: string[];
  groups: { done: string[]; seniorDone: string[] }[];
  /** Courses counted toward it (not those every specialisation of the set shares). */
  progress: number;
  started: boolean;
  complete: boolean;
}

/** CS focus areas: N primaries, at least M at level 4000; electives listed only. */
export const fromFocusAreas = (areas: FocusArea[] = []): Specialisation[] => areas.map((a) => ({
  id: a.id, label: a.label, compulsory: [],
  groups: [{ label: 'Primaries', count: a.minCourses ?? 3, courses: a.primaries, senior: { count: a.minSeniorCourses ?? 1, level: 4000 } }],
  ...(a.electives?.length ? { electives: a.electives } : {}),
}));

/** Programme elective tracks (Business Analytics' Financial Analytics): N of a list. */
export const fromElectiveTracks = (tracks: ElectiveTrack[] = []): Specialisation[] => tracks.map((t) => ({
  id: t.id, label: t.label, compulsory: [],
  groups: [{ label: 'Modules', count: t.minCourses ?? t.courses.length, courses: t.courses }],
}));

interface BbaMajor { id: string; label: string; compulsory: string[]; alternatives?: Record<string, string[]>; groups: { level: number; count: number; courses: string[] }[] }
const BBA = (bba as { majors: BbaMajor[] }).majors;
/** BBA majors (bba-majors.json) a programme allows, in the order it lists them. */
export const fromBusinessMajors = (ids: string[] = []): Specialisation[] => ids.flatMap((id) => BBA.filter((m) => m.id === id)).map((m) => ({
  id: m.id, label: m.label, compulsory: m.compulsory,
  ...(m.alternatives ? { alternatives: m.alternatives } : {}),
  groups: m.groups.map((g) => ({ label: `Level ${g.level}`, count: g.count, courses: g.courses })),
}));

export const specialisationStatuses = (specs: Specialisation[], planned: Iterable<string>): SpecialisationStatus[] => {
  const have = new Set([...planned].map(courseBase));
  const has = (code: string) => have.has(courseBase(code));
  // a compulsory course every specialisation of the set lists (MNO2705) doesn't start any one of them
  const shared = new Set(specs.length > 1 ? specs[0].compulsory.filter((c) => specs.every((s) => s.compulsory.includes(c))) : []);
  const statuses = specs.map((spec): SpecialisationStatus => {
    const compulsoryDone = spec.compulsory.filter((c) => has(c) || (spec.alternatives?.[c] ?? []).some(has));
    const used = new Set(compulsoryDone.map(courseBase));
    const groups = spec.groups.map((g) => {
      const done = [...new Set(g.courses.filter(has).map(courseBase))].filter((c) => !used.has(c));
      done.forEach((c) => used.add(c));
      return { done, seniorDone: g.senior ? done.filter((c) => courseLevel(c) >= g.senior!.level) : done };
    });
    const progress = compulsoryDone.filter((c) => !shared.has(c)).length + groups.reduce((n, g, i) => n + Math.min(g.done.length, spec.groups[i].count), 0);
    return {
      spec, compulsoryDone, groups, progress, started: progress > 0,
      complete: compulsoryDone.length === spec.compulsory.length
        && groups.every((g, i) => g.done.length >= spec.groups[i].count && g.seniorDone.length >= (spec.groups[i].senior?.count ?? 0)),
    };
  });
  // complete first, then furthest along, then the data's order
  return statuses.map((s, i) => [s, i] as const)
    .sort(([a, i], [b, j]) => Number(b.complete) - Number(a.complete) || b.progress - a.progress || i - j).map(([s]) => s);
};

/** "2/3 compulsory · 1/2 Level 3000", "2/3 Primaries"; empty before any progress. */
export const progressNote = (s: SpecialisationStatus) => s.complete ? 'complete' : !s.started ? '' : [
  ...(s.spec.compulsory.length ? [`${s.compulsoryDone.length}/${s.spec.compulsory.length} compulsory`] : []),
  ...s.groups.map((g, i) => `${Math.min(g.done.length, s.spec.groups[i].count)}/${s.spec.groups[i].count}${s.spec.groups.length > 1 ? ` ${s.spec.groups[i].label.replace(/^Level (\d+)/, 'L$1')}` : ''}`),
].join(' · ');

/** What's picked before the student picks: a complete one, else the furthest along. */
export const defaultPick = (statuses: SpecialisationStatus[]) => statuses[0]?.started || statuses[0]?.complete ? statuses[0].spec.id : undefined;
