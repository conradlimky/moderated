/** The university-wide rules (shared/data/rules/university.json): degree units, GE pillars, double
 * degree framework, second major and minor sizes, the minor limit and semester loads. */
import university from '@shared/data/rules/university.json';
import type { UniversityRules } from '@shared/types';

export const RULES = university as UniversityRules;
