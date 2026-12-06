/**
 * Prerequisites from NUSMods, as compact expressions in courses.json ("pre"): course codes joined
 * by | (one of) and & (all of), with brackets; U is something a plan doesn't hold (an A-level
 * subject, the student's programme or year).
 *
 * A plan respects a prerequisite when every course it needs that the plan holds is read in an
 * earlier semester (or waived). What the plan doesn't hold at all is left to the student: a
 * prerequisite that only names courses outside the plan doesn't block it.
 */
import { COURSES } from './courses';
import { courseBase } from './studyPlan';

type Node = { op: '&' | '|'; kids: Node[] } | { code: string } | { outside: true };
const PRE = COURSES;

const parse = (expr: string): Node => {
  let i = 0;
  const atom = (): Node => {
    if (expr[i] === '(') { i++; const n = or(); i++; return n; }
    const m = /^[A-Z0-9]+/.exec(expr.slice(i));
    i += m ? m[0].length : 1;
    return !m || m[0] === 'U' ? { outside: true } : { code: m[0] };
  };
  const and = (): Node => { const kids = [atom()]; while (expr[i] === '&') { i++; kids.push(atom()); } return kids.length > 1 ? { op: '&', kids } : kids[0]; };
  const or = (): Node => { const kids = [and()]; while (expr[i] === '|') { i++; kids.push(and()); } return kids.length > 1 ? { op: '|', kids } : kids[0]; };
  return or();
};

const cache = new Map<string, Node | null>();
const treeOf = (code: string): Node | null => {
  if (!cache.has(code)) {
    const pre = PRE[code]?.pre ?? PRE[courseBase(code)]?.pre;
    cache.set(code, pre ? parse(pre) : null);
  }
  return cache.get(code)!;
};

/** Every course a course's prerequisites name. */
const codesMemo = new Map<string, string[]>();
export const prereqCodes = (code: string): string[] => {
  if (codesMemo.has(code)) return codesMemo.get(code)!;
  const out: string[] = [];
  codesMemo.set(code, out);
  const walk = (n: Node) => { if ('code' in n) out.push(n.code); else if ('kids' in n) n.kids.forEach(walk); };
  const t = treeOf(code);
  if (t) walk(t);
  return out;
};

// met, not yet met (the plan reads it later or not at all among the options it holds), or outside the plan
type State = 'met' | 'pending' | 'outside';
const evaluate = (n: Node, before: Set<string>, planned: Set<string>, self = ''): State => {
  if ('outside' in n) return 'outside';
  if ('code' in n) {
    const b = courseBase(n.code);
    // another part of the same course (LL4203A needs LL4203) is read with it
    if (b.slice(0, 6) === self.slice(0, 6) && /^[A-Z]+\d{4}/.test(self) && b.replace(/[A-Z]*$/, '') === self.replace(/[A-Z]*$/, '')) return 'outside';
    return before.has(b) ? 'met' : planned.has(b) ? 'pending' : 'outside';
  }
  const states = n.kids.map((k) => evaluate(k, before, planned, self));
  if (n.op === '|') return states.includes('met') ? 'met' : states.every((s) => s === 'outside') ? 'outside' : 'pending';
  return states.includes('pending') ? 'pending' : states.includes('met') ? 'met' : 'outside';
};

/** Whether `code` may be read after `before` (bases of the courses read earlier or waived), given
 * what the whole plan holds. */
export const prereqsMet = (code: string, before: Set<string>, planned: Set<string>) => {
  const t = treeOf(code);
  return !t || evaluate(t, before, planned, courseBase(code)) !== 'pending';
};

/** The plan's courses this course waits for: those it names that the plan reads. */
const basesMemo = new Map<string, string[]>();
export const plannedPrereqs = (code: string, planned: Set<string>) => {
  if (!basesMemo.has(code)) basesMemo.set(code, prereqBases(code));
  return basesMemo.get(code)!.filter((c) => planned.has(c));
};

/** Courses read before what they need: [course, its semester], for checking a plan. */
export const prereqViolations = (plan: { moduleCode: string; year: number; sem: number }[], waived: string[] = []) => {
  const termOf = (e: { year: number; sem: number }) => (e.year - 1) * 2 + (e.sem - 1) + (e.sem > 2 ? -0.5 : 0);
  const planned = new Set(plan.map((e) => courseBase(e.moduleCode)));
  // semester by semester, with what was read before it
  const before = new Set(waived.map(courseBase));
  const out: (readonly [string, string])[] = [];
  const byTerm = [...plan].sort((a, b) => termOf(a) - termOf(b));
  for (let i = 0; i < byTerm.length;) {
    let j = i;
    while (j < byTerm.length && termOf(byTerm[j]) === termOf(byTerm[i])) j++;
    for (const e of byTerm.slice(i, j)) {
      if (treeOf(e.moduleCode) && !prereqsMet(e.moduleCode, before, planned)) out.push([e.moduleCode, `Y${e.year}S${e.sem}`] as const);
    }
    for (const e of byTerm.slice(i, j)) before.add(courseBase(e.moduleCode));
    i = j;
  }
  return out;
};

/** Bridging courses (courses.json "b": NUSMods precludes them for holders of the entry
 * qualification they stand in for, MA1301 for A-level maths). A course whose prerequisite reads
 * "the A-level subject OR the bridging course" is planned on the qualification: the bridging
 * course is listed as waived. Rule, for each course in the plan and each such choice in its
 * prerequisites: IF none of the choice's other courses is in the plan and no bridging course of it
 * is already held, THEN waive one bridging course of it (offered, base code first), ELSE nothing.
 * Returns each bridging course with the first planned course that needs it. */
const INFO = COURSES;
export const isBridging = (code: string) => !!INFO[code]?.b;
const codesUnder = (n: Node): string[] => ('code' in n ? [n.code] : 'kids' in n ? n.kids.flatMap(codesUnder) : []);
export const bridgingNeeds = (planned: string[], held: Iterable<string>): { code: string; neededBy: string }[] => {
  const have = new Set([...planned, ...held].map(courseBase));
  const out = new Map<string, string>();
  const pick = (opts: string[]) => [...opts].sort((a, b) => (INFO[a]?.x ?? 0) - (INFO[b]?.x ?? 0) || a.length - b.length || a.localeCompare(b))[0];
  for (const code of planned) {
    const visit = (n: Node) => {
      if (!('kids' in n)) return;
      if (n.op === '|') {
        const kids = n.kids.map((k) => codesUnder(k));
        const outside = kids.some((c) => c.length === 0);
        const bridging = kids.filter((c) => c.length && c.every(isBridging)).flat();
        const others = kids.filter((c) => c.length && !c.every(isBridging)).flat();
        if (outside && bridging.length) {
          if (!others.some((c) => have.has(courseBase(c))) && !bridging.some((c) => have.has(courseBase(c)) || out.has(c))) {
            const b = pick(bridging);
            if (!out.has(b)) out.set(b, code);
          }
          return;
        }
      }
      n.kids.forEach(visit);
    };
    const t = treeOf(code);
    if (t) visit(t);
  }
  return [...out].map(([code, neededBy]) => ({ code, neededBy }));
};
export const bridgingInfo = (code: string) => ({ name: INFO[code]?.name ?? code, mcs: INFO[code]?.mcs ?? 4 });

/** What a course still needs before it, as NUSMods would phrase it ("CS2040S", "(MA1521 or
 * MA1511)"), or null when nothing is missing. One rule for every check in the planner (the course
 * card's warning, the course details, the sample plan's own check): a course counts once it is
 * read in an earlier semester or waived; a choice an outside qualification can meet (an A-level
 * subject, "U") is never reported missing. */
export const missingPrereqs = (code: string, before: Iterable<string>): string | null => {
  const t = treeOf(code);
  if (!t) return null;
  const have = new Set([...before].map(courseBase));
  const self = courseBase(code);
  const gap = (n: Node): string | null => {
    if ('outside' in n) return null;
    if ('code' in n) {
      const b = courseBase(n.code);
      return have.has(b) || (b.replace(/[A-Z]*$/, '') === self.replace(/[A-Z]*$/, '') && b !== self) ? null : n.code;
    }
    const parts = n.kids.map(gap);
    if (n.op === '|') {
      if (parts.some((p) => p === null)) return null;
      return parts.length === 1 ? parts[0] : `(${parts.join(' or ')})`;
    }
    const left = parts.filter((p): p is string => p !== null);
    return left.length ? left.join(' and ') : null;
  };
  return gap(t);
};

/** Courses `code` names in its prerequisites (bases), whether or not they are planned. */
export const prereqBases = (code: string): string[] => [...new Set(prereqCodes(code).map(courseBase))].filter((c) => c !== courseBase(code));
