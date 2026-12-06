import type { RequirementRule } from '@shared/types';
import { courseBase, matchesFulfiller } from './studyPlan';

export interface Suggestion { code: string; name: string }

/** Courses that could still fill a requirement row: its named courses first, then any course
 * on NUSMods matching its patterns (ACC3*, NHS*, …), minus what the plan already has. */
export const suggestCourses = (
  rule: RequirementRule,
  taken: Iterable<string>,
  list: { moduleCode: string; title: string }[],
  catalog: Record<string, { name: string } | undefined> = {},
): Suggestion[] => {
  const have = new Set([...taken].map(courseBase));
  const titles = new Map(list.map((m) => [m.moduleCode, m.title]));
  const exact = [...rule.fulfilledBy.filter((f) => !f.endsWith('*')), ...(rule.altGroups ?? []).flat()];
  const patterns = rule.fulfilledBy.filter((f) => f.endsWith('*'));
  const excluded = (code: string) => (rule.excludedCodes ?? []).some((p) => matchesFulfiller(code, p));
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  // alternatives of a course already taken (XFB4001 once XFC4101 is planned) aren't offered
  const covered = (code: string) => (rule.equivalentGroups ?? []).some((g) => g.includes(code) && g.some((c) => have.has(courseBase(c))));
  const push = (code: string, name: string) => {
    const base = courseBase(code);
    if (seen.has(base) || have.has(base) || excluded(code) || covered(code)) return;
    seen.add(base);
    out.push({ code, name });
  };
  for (const code of exact) push(code, catalog[code]?.name ?? titles.get(code) ?? '');
  if (patterns.length) {
    for (const m of [...list].sort((a, b) => a.moduleCode.localeCompare(b.moduleCode))) {
      if (patterns.some((p) => matchesFulfiller(m.moduleCode, p))) push(m.moduleCode, m.title);
    }
  }
  // NHS courses that also clear GE: Cultures & Connections come first
  const cc = rule.culturesConnections;
  if (cc) out.sort((a, b) => Number(cc.includes(courseBase(b.code))) - Number(cc.includes(courseBase(a.code))));
  return out;
};
