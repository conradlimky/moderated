import { createContext, useContext } from 'react';
import type { RequirementRule } from '@shared/types';

/** What any course block on the progress panels needs to read the same way everywhere:
 * the course's name and units (planned or not) and the rule behind a requirement row. */
export interface CourseInfoApi {
  nameOf: (code: string) => string | undefined;
  unitsOf: (code: string) => number;
  ruleOf: (name: string) => RequirementRule | undefined;
}
export const CourseInfoContext = createContext<CourseInfoApi>({ nameOf: () => undefined, unitsOf: () => 4, ruleOf: () => undefined });
export const useCourseInfo = () => useContext(CourseInfoContext);
