/**
 * Explore's module tags. A module is tagged with:
 * - every degree programme whose own requirements name it, by its code (or a section's code) or by a
 *   pattern (EC3* names every EC3 module), less the rule's excluded codes;
 * - "Common curriculum" when a faculty's common curriculum (a category whose id ends in -common, such as
 *   chs-common) names it that way instead: those rows are the same in dozens of degrees;
 * - "Bridging" when NUSMods marks it a bridging module (courses.json "b");
 * - "Sections" when it is taught in lettered sections (ACC1701A–E).
 */
import type { RequirementRule } from '@shared/types';
import { COURSES } from './courses';

export const BRIDGING = 'Bridging';
export const SECTIONS = 'Sections';
export const COMMON = 'Common curriculum';
export const KIND_TAGS = [BRIDGING, SECTIONS, COMMON];

export interface TaggingProgramme { label: string; kind?: 'major' | 'second-major' | 'minor' | 'double-degree'; requirements: RequirementRule[] }

/** The tag a programme gives its modules: a major by its name, others with their kind (Anthropology minor). */
export const programmeTag = (p: TaggingProgramme) =>
  !p.kind || p.kind === 'major' ? p.label : `${p.label} ${p.kind === 'second-major' ? 'second major' : p.kind === 'minor' ? 'minor' : 'double degree'}`;

const isCommon = (r: RequirementRule) => !!r.categoryId?.endsWith('-common');

export interface TagIndex { exact: Map<string, Set<string>>; patterns: { prefix: string; tag: string; except: Set<string> }[] }

/** Which codes and code patterns tag modules with which programme (or with the common curriculum). */
export const tagIndex = (programmes: TaggingProgramme[]): TagIndex => {
  const exact = new Map<string, Set<string>>();
  const patterns: TagIndex['patterns'] = [];
  const seen = new Set<string>();
  for (const p of programmes) {
    const own = programmeTag(p);
    for (const r of p.requirements) {
      const tag = isCommon(r) ? COMMON : own;
      for (const code of r.fulfilledBy) {
        if (!code.endsWith('*')) { (exact.get(code) ?? exact.set(code, new Set()).get(code)!).add(tag); continue; }
        const prefix = code.slice(0, -1);
        // a bare * (any module) names nothing in particular
        if (!prefix || seen.has(`${tag}|${code}`)) continue;
        seen.add(`${tag}|${code}`);
        patterns.push({ prefix, tag, except: new Set(r.excludedCodes ?? []) });
      }
    }
  }
  return { exact, patterns };
};

// primary majors, then second majors, minors and double degrees
const rank = (tag: string) => [' second major', ' minor', ' double degree'].findIndex((k) => tag.endsWith(k)) + 1;

/** A module's tags: its kinds (Bridging, Sections, Common curriculum) first, then its primary majors,
 * second majors and minors, each A to Z. */
export const tagsOfModule = (index: TagIndex, code: string, sections: string[] = []): string[] => {
  const codes = [code, ...sections];
  const found = new Set<string>();
  for (const c of codes) for (const t of index.exact.get(c) ?? []) found.add(t);
  for (const { prefix, tag, except } of index.patterns) if (!found.has(tag) && codes.some((c) => c.startsWith(prefix) && !except.has(c))) found.add(tag);
  const kinds = [
    ...(codes.some((c) => COURSES[c]?.b) ? [BRIDGING] : []),
    ...(sections.length ? [SECTIONS] : []),
    ...(found.has(COMMON) ? [COMMON] : []),
  ];
  return [...kinds, ...[...found].filter((t) => t !== COMMON).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))];
};
