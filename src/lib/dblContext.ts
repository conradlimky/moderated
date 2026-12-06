import { createContext, useContext } from 'react';
import { courseBase } from './studyPlan';

/** Codes that can count towards both degrees of the declared double degree. */
export const DblContext = createContext<string[]>([]);
export const useIsDbl = () => {
  const codes = useContext(DblContext);
  const set = new Set(codes.map(courseBase));
  return (code: string) => set.has(courseBase(code));
};
