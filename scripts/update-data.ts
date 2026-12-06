/**
 * Builds shared/data/courses.json from an NUSMods moduleInfo dump and checks the data against it.
 *
 *     npm run update-data                       # downloads this academic year's dump from NUSMods
 *     npm run update-data -- 2025-2026          # a given academic year's dump
 *     npm run update-data -- path/to/moduleInfo.json
 *
 * Every code the data names, and every undergraduate code a row's pattern (MA3*, GEC*) matches ("x"
 * when it isn't offered this year), gets its NUSMods title and units ("mcs" only when not 4) and,
 * when NUSMods lists it for one regular semester only, that semester ("sem"). Codes the data names
 * that NUSMods doesn't have are reported, so retired or mistyped codes are caught.
 *
 * A line-for-line port of the old scripts/courses.py: given the same dump it writes the same file,
 * byte for byte (see scripts/update-data.test.ts).
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Module {
  moduleCode: string; title: string; moduleCredit?: string; prerequisite?: string; preclusion?: string;
  semesterData?: { semester: number }[];
}
export interface Course { name: string; mcs?: number; sem?: number; x?: 1; b?: 1; pre?: string }

const LIST_KEYS = new Set(['fulfilledBy', 'recommended', 'excludedCodes', 'primaries', 'electives', 'courses', 'doubleCountCodes', 'exempt',
  'waives', 'bizElectiveCodes', 'csElectiveCodes', 'csElectiveExtra', 'add', 'ifAny']);
const MAP_KEYS = new Set(['terms', 'moduleCatalog', 'unitCaps']);

/** Codes and patterns (ending in *) the data files name. */
export const namedIn = (docs: unknown[]) => {
  const codes = new Set<string>(), patterns = new Set<string>();
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== 'object') return;
    for (const [k, v] of Object.entries(x)) {
      if (LIST_KEYS.has(k) && Array.isArray(v)) {
        for (const c of v) if (typeof c === 'string') (c.endsWith('*') ? patterns : codes).add(c);
      } else if (MAP_KEYS.has(k) && v && typeof v === 'object' && !Array.isArray(v)) {
        for (const c of Object.keys(v)) codes.add(c);
      } else walk(v);
    }
  };
  docs.forEach(walk);
  return { codes: new Set([...codes].filter((c) => /^[A-Z]{2,4}\d{4}[A-Z]{0,2}$/.test(c))), patterns };
};

const CODE = /\b[A-Z]{2,4}\d{4}[A-Z]{0,3}\b/g;
const CLAUSE = /must\b[\s\S]*?(?=\s*(?:AND|OR)\s*(?:must|\()|\s*\)\s*(?:AND|OR|\)|$)|\s*\)\s*$|$)/gi;
const codesIn = (s: string) => s.match(CODE) ?? [];

/** NUSMods' prerequisite sentence as a compact expression: codes joined by | (one of) and & (all
 * of), with brackets; U stands for something outside a plan (an A-level subject, a programme). */
export const prereq = (text: string | undefined | null): string | null => {
  if (!text) return null;
  const m = /THEN([\s\S]*)/i.exec(text);
  let body = (m ? m[1] : text).split(/\bELSE\b/i)[0];
  // brackets inside a programme's name ((Hons), (2nd Major)) aren't grouping
  body = body.replace(/\(([^()]*)\)/g, (all, inner: string) => (/must/i.test(inner) ? all : inner));
  const leaves: string[] = [];
  body = body.replace(CLAUSE, (clause) => {
    const codes = codesIn(clause).filter((c) => !/^\d/.test(c));
    if (!codes.length || !/^must have completed/i.test(clause)) leaves.push('U');
    else if (/\ball of\b/i.test(clause) && codes.length > 1) leaves.push('(' + codes.join('&') + ')');
    else leaves.push(codes.length > 1 ? '(' + codes.join('|') + ')' : codes[0]);
    return ` \x00${leaves.length - 1}\x00 `;
  });
  const out: string[] = [];
  for (const tok of body.match(/\x00\d+\x00|\(|\)|AND|OR/gi) ?? []) { // eslint-disable-line no-control-regex
    if (tok.startsWith('\x00')) out.push(leaves[+tok.replace(/\x00/g, '')]); // eslint-disable-line no-control-regex
    else out.push(({ AND: '&', OR: '|' } as Record<string, string>)[tok.toUpperCase()] ?? tok);
  }
  let expr = out.join('');
  // clauses this parser doesn't read (unit counts, year of study) leave empty operands: drop them
  for (let i = 0; i < 10; i++) {
    expr = expr.replace(/([|&])\)/g, ')').replace(/\(([|&])/g, '(').replace(/([|&])[|&]+/g, '$1').replace(/\(\)/g, 'U');
  }
  expr = expr.replace(/^[|&]+|[|&]+$/g, '');
  let depth = 0;
  for (const ch of expr) {
    depth += Number(ch === '(') - Number(ch === ')');
    if (depth < 0) return null;
  }
  if (depth) return null;
  return /\b[A-Z]{2,4}\d{4}[A-Z]{0,3}\b/.test(expr) ? expr : null;
};

const levelOf = (c: string) => { const d = /\d/.exec(c); return d ? +d[0] : 0; };
// placeholders (exchange credit, UROPS, attachments) are never a plan's pick for a pattern
const SKIP = /exchange|urops?\b|undergraduate research opportunit|professional experience|independent stud|internship|attachment/i;
// Bridging courses: NUSMods precludes them for students who hold the entry qualification they
// stand in for (an A-level maths or science subject, or a pass in the English proficiency test).
// A student with it is exempt, so a plan reading a course that needs one lists it as waived.
const ENTRY = /\b\d{2,5} (?:FURTHER )?(?:MATHEMATICS|PHYSICS|CHEMISTRY|BIOLOGY)\b|PROFICIENCY TEST/i;

/** Python's float() of a module credit, as courses.py read it: 4 when it isn't a number. */
const unitsOf = (s: string | undefined) => {
  const t = (s ?? '').trim();
  const n = t === '' ? NaN : Number(t);
  return Number.isFinite(n) ? n : 4;
};

export const buildCourses = (dumpList: Module[], docs: unknown[], old: Record<string, Course>) => {
  const dump = new Map(dumpList.map((m) => [m.moduleCode, m]));
  const { codes, patterns } = namedIn(docs);
  const offered = (c: string) => (dump.get(c)!.semesterData ?? []).some((s) => [1, 2, 3, 4].includes(s.semester));
  const pats = [...patterns].filter((p) => p.length > 2).map((p) => p.slice(0, -1));
  const matched = new Set([...dump.keys()].filter((c) => levelOf(c) <= 4 && !/\d{4}R$/.test(c) && !SKIP.test(dump.get(c)!.title)
    && pats.some((p) => c.startsWith(p))));
  const bridging = new Set([...dump].filter(([c, m]) => /^[A-Z]+1\d{3}/.test(c) && !c.startsWith('YS')
    && ENTRY.test(m.preclusion || '') && !m.title.toLowerCase().includes('economics')).map(([c]) => c));
  for (const c of bridging) codes.add(c);

  const out: Record<string, Course> = {}, missing: string[] = [];
  for (const c of [...new Set([...codes, ...matched])].sort()) {
    const m = dump.get(c);
    if (!m) {
      if (c in old) out[c] = old[c];
      if (!c.startsWith('UE')) missing.push(c);
      continue;
    }
    const units = unitsOf(m.moduleCredit);
    const sems = [...new Set((m.semesterData ?? []).map((s) => s.semester).filter((s) => s === 1 || s === 2))].sort((a, b) => a - b);
    const pre = prereq(m.prerequisite);
    out[c] = {
      name: m.title, ...(units !== 4 ? { mcs: units } : {}), ...(sems.length === 1 ? { sem: sems[0] } : {}),
      ...(offered(c) ? {} : { x: 1 as const }), ...(bridging.has(c) ? { b: 1 as const } : {}), ...(pre ? { pre } : {}),
    };
  }
  return { out, missing, bridging: [...bridging].sort(), named: codes.size, matched: matched.size };
};

/** JSON laid out as Python's json.dump(indent=0, separators=(',', ':'), ensure_ascii=False). */
export const pythonJSON = (v: unknown): string => {
  if (Array.isArray(v)) return v.length ? '[\n' + v.map(pythonJSON).join(',\n') + '\n]' : '[]';
  if (v && typeof v === 'object') {
    const e = Object.entries(v);
    return e.length ? '{\n' + e.map(([k, x]) => JSON.stringify(k) + ':' + pythonJSON(x)).join(',\n') + '\n}' : '{}';
  }
  return JSON.stringify(v);
};

const jsonFiles = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? jsonFiles(p) : f.endsWith('.json') ? [p] : [];
});

/** This academic year (August to July), as NUSMods names it. */
const thisYear = (d = new Date()) => { const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${y + 1}`; };

const main = async () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'shared', 'data');
  const arg = process.argv[2] ?? thisYear();
  let dumpList: Module[];
  if (existsSync(arg)) dumpList = JSON.parse(readFileSync(arg, 'utf8'));
  else {
    if (!/^\d{4}-\d{4}$/.test(arg)) throw new Error(`Give a moduleInfo.json path or an academic year like 2025-2026, not "${arg}".`);
    const url = `https://api.nusmods.com/v2/${arg}/moduleInfo.json`;
    console.log(`Downloading ${url}`);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`NUSMods answered ${r.status} for ${arg}: its data may not be published yet. Try the previous year.`);
    dumpList = await r.json() as Module[];
  }
  const target = join(DATA, 'courses.json');
  const docs = jsonFiles(DATA).filter((f) => !f.endsWith('courses.json')).map((f) => JSON.parse(readFileSync(f, 'utf8')));
  const old = JSON.parse(readFileSync(target, 'utf8')) as Record<string, Course>;
  const r = buildCourses(dumpList, docs, old);
  writeFileSync(target, pythonJSON(r.out));
  console.log('bridging:', r.bridging.join(' '));
  console.log(`${Object.keys(r.out).length} courses (${r.named} named, ${r.matched} by pattern)`);
  if (r.missing.length) console.log('not in NUSMods:', r.missing.join(' '));
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e: Error) => { console.error(e.message); process.exit(1); });
}
