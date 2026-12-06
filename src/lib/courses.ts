/**
 * The course list (courses.json, built from NUSMods by `npm run update-data`), read one way
 * everywhere: name, units (4 unless listed), single semester, not offered this year (`x`),
 * prerequisites (`pre`, see prereqs.ts) and bridging course (`b`).
 */
import data from '@shared/data/courses.json';

export interface CourseRecord { name: string; mcs?: number; sem?: number; x?: number; b?: number; pre?: string }
export const COURSES = data as Record<string, CourseRecord>;
/** Units of a listed course (4 when it doesn't say), or undefined for a course not in the list. */
export const listedUnits = (code: string): number | undefined => (COURSES[code] ? COURSES[code].mcs ?? 4 : undefined);
