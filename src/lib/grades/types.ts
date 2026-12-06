import type { Num } from './util';

/** One assessment of a mod: weight %, score out of max, the class mean and SD (blank: estimated). */
export interface Assessment {
  id: string; name: string; w: Num; s: Num; max: Num; mean: Num; sd: Num; _m?: number;
  /** when it is due ("2027-02-12"), if the student set it */
  due?: string;
}
/** What NUSMods says about one semester of a mod: its class size and whether it has an exam. */
export interface SemInfo { sem: number; n: number | null; exam: boolean }

export interface GradeMod {
  id: string; code: string; title: string; units: number; faculty: string;
  ay: string; sem: number; semInfo: SemInfo[];
  mode: 'letter' | 'cscu';
  suEligible: boolean | null; su: boolean;
  cohort: Num; sd: number; target: string; actual: string; showSD: boolean;
  assess: Assessment[];
  /** arrived from the Module Planner; its NUSMods details are still being fetched */
  pending?: boolean;
}

/** Everything the Grade Predictor saves under `moderated.v1`. */
export interface GradesState {
  prior: { gpa: Num; units: Num };
  mods: GradeMod[];
  /** 'home' (the term board) or a mod's id */
  view: string;
  disp: 'raw' | 'weighted';
  preSU: boolean;
  rho: number;
  term: { ay: string; sem: number };
  matric: string;
  suPlan: Record<string, Num>;
}
