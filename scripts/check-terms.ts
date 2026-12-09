/**
 * `npm run check-terms`: fails if the app's own text says "course", "mod", "MC" or "CAP" (CLAUDE.md's
 * glossary: module, AU, GPA), or an old tab name ("Grade Predictor", "Module Planner"). Part of
 * `npm run build`. `npm run check-terms -- --fix` rewrites the words it can (course / mod →
 * module, the tab names) in the flagged strings only, with `inGlossaryWords`.
 *
 * What counts as the app's own text:
 * - in src/ and shared/ code (not tests): JSX text, every string among an element's children or
 *   in an attribute that isn't a name (id, className, key…), and any other string that reads like words for people: it has a space in it or
 *   starts with a capital. A lone lowercase word ('courses') is a name in code, not text.
 * - index.html.
 * - the string values (not the keys) of shared/data's JSON files.
 *
 * What doesn't: comments, names in code, saved-data keys, and text that comes from NUSMods (mod
 * titles and descriptions, which live in courses.json and in NUSMods' answers at run time).
 * A line that must quote NUSMods' wording ends with the comment `check-terms: NUSMods`.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { inGlossaryWords } from '../shared/glossary';

/** The words the app never shows: "course(s)" and "mod(s)" as whole words in any case ("Moderated"
 * and "NUSMods" are other words); "MC"/"MCs" and "CAP" in capitals; "Modular Credits" in any case;
 * the old tab names. */
const BANNED: [RegExp, string][] = [
  [/\bcourses?\b/i, 'say "module" / "modules"'],
  [/\bmods?\b/i, 'say "module" / "modules"'],
  [/\bMCs?\b/, 'say "AU"'],
  [/\bmodular credits?\b/i, 'say "AU"'],
  [/\bCAP\b/, 'say "GPA"'],
  [/\bGrade Predictor\b/, 'say "Calculator"'],
  [/\bModule Planner\b/, 'say "Planner"'],
];

/** NUSMods' own wording, allowed on a line marked with this comment. */
const NUSMODS = /check-terms:\s*NUSMods/;

/** `at`: where the flagged text is in the file ([start, end] of each string token), for --fix. */
export interface Hit { file: string; line: number; text: string; why: string; at?: [number, number][] }

/** Web addresses are names, not wording (nusmods.com/courses/…). */
const banned = (text: string): string | null => {
  const words = text.replace(/https?:\/\/\S*/g, ' ');
  return BANNED.find(([re]) => re.test(words))?.[1] ?? null;
};

/** Strings in code that read like words for people. */
const isProse = (s: string) => /\s/.test(s.trim()) || /^[A-Z]/.test(s.trim());

/** JSX attributes that hold names in code, never shown (ids, classes, keys, types). */
const NAME_ATTRS = new Set(['id', 'className', 'key', 'htmlFor', 'type', 'role', 'href', 'src', 'name', 'ref', 'style', 'kind', 'look', 'variant', 'icon', 'tone', 'inputMode', 'autoComplete']);

/** Whether JSX shows a string: yes among an element's children, and in an attribute that isn't a
 * name; null outside JSX, where the string decides for itself. */
const shownByJsx = (node: ts.Node): boolean | null => {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxAttribute(p)) { const n = p.name.getText(); return !NAME_ATTRS.has(n) && !/^(data-|on[A-Z])/.test(n); }
    if (ts.isJsxExpression(p) && !ts.isJsxAttribute(p.parent)) return true;
    if (ts.isSourceFile(p) || ts.isFunctionLike(p)) return null;
  }
  return null;
};

/** A string that is a name in code, never shown: an import path, an object key, a type. */
const isName = (node: ts.Node): boolean => {
  const p = node.parent;
  return ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)
    || ts.isLiteralTypeNode(p)
    || ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p)) && p.name === node)
    || (ts.isElementAccessExpression(p) && p.argumentExpression === node);
};

/** Every banned word in one TypeScript or TSX file. */
export const checkCode = (file: string, source: string): Hit[] => {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split('\n'), hits: Hit[] = [];
  const add = (node: ts.Node, text: string, at: [number, number][] = [[node.getStart(sf), node.end]]) => {
    const why = banned(text);
    if (!why) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    if (NUSMODS.test(lines[line]) || NUSMODS.test(lines[line - 1] ?? '')) return;
    hits.push({ file, line: line + 1, text: text.trim().replace(/\s+/g, ' ').slice(0, 120), why, at });
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) add(node, node.text);
    else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !isName(node)) {
      if (shownByJsx(node) ?? isProse(node.text)) add(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
      const tokens = [node.head, ...node.templateSpans.map((t) => t.literal)];
      if (shownByJsx(node) ?? isProse(parts.join('…'))) add(node, parts.join(' … '), tokens.map((t) => [t.getStart(sf), t.end]));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
};

/** Every banned word in the string values of a JSON file (keys are names, not text). */
export const checkJson = (file: string, source: string): Hit[] => {
  const hits: Hit[] = [], lines = source.split('\n');
  const values = (v: unknown, path: string) => {
    if (typeof v === 'string') {
      const why = isProse(v) ? banned(v) : null;
      if (!why) return;
      const at = lines.findIndex((l) => l.includes(JSON.stringify(v).slice(1, -1)));
      hits.push({ file, line: at + 1, text: `${path}: ${v.slice(0, 100)}`, why });
    } else if (Array.isArray(v)) v.forEach((x, i) => values(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) values(x, path ? `${path}.${k}` : k);
  };
  values(JSON.parse(source), '');
  return hits;
};

/** index.html's visible text: everything outside tags, plus title, alt, aria-label and placeholder values. */
export const checkHtml = (file: string, source: string): Hit[] => {
  const hits: Hit[] = [];
  source.split('\n').forEach((l, i) => {
    const text = [l.replace(/<[^>]*>/g, ' '), ...[...l.matchAll(/\b(?:title|alt|aria-label|placeholder|content)="([^"]*)"/g)].map((m) => m[1])].join(' ');
    const why = banned(text);
    if (why) hits.push({ file, line: i + 1, text: l.trim().slice(0, 120), why });
  });
  return hits;
};

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const isTest = (f: string) => /\.test\.|[\\/]testing[\\/]/.test(f);

export const checkAll = (root: string): Hit[] => {
  const code = [...walk(join(root, 'src')), ...walk(join(root, 'shared')).filter((f) => !f.includes(`${join('shared', 'data')}`))]
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts') && !isTest(f));
  // courses.json and modules.json are NUSMods' own lists (titles as NUS wrote them)
  const data = walk(join(root, 'shared', 'data')).filter((f) => f.endsWith('.json') && !/(courses|modules)\.json$/.test(f));
  return [
    ...code.flatMap((f) => checkCode(relative(root, f), readFileSync(f, 'utf8'))),
    ...data.flatMap((f) => checkJson(relative(root, f), readFileSync(f, 'utf8'))),
    ...checkHtml('index.html', readFileSync(join(root, 'index.html'), 'utf8')),
  ];
};

/** The source with the glossary's rewrite applied to the flagged string tokens. Quotes, `${` and
 * the like hold no words, so rewriting a whole token touches only its text. */
export const fixCode = (source: string, hits: Hit[]) => {
  const spans = hits.flatMap((h) => h.at ?? []).sort((a, b) => b[0] - a[0]);
  let out = source, last = Infinity;
  for (const [a, b] of spans) {
    if (b > last) continue; // nested or repeated: done already
    out = out.slice(0, a) + inGlossaryWords(out.slice(a, b)) + out.slice(b);
    last = a;
  }
  return out;
};
/** A JSON file with the rewrite applied to every string that reads like words (keys too: a row's
 * name is also its key). The file's layout is kept. */
export const fixJson = (source: string) => source.replace(/"(?:[^"\\]|\\.)*"/g, (tok) => {
  const v = JSON.parse(tok) as string;
  return isProse(v) && banned(v) ? JSON.stringify(inGlossaryWords(v)) : tok;
});

const main = () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  if (process.argv.includes('--fix')) {
    const byFile = new Map<string, Hit[]>();
    for (const h of checkAll(root)) byFile.set(h.file, [...(byFile.get(h.file) ?? []), h]);
    for (const [file, hs] of byFile) {
      const path = join(root, file), src = readFileSync(path, 'utf8');
      if (file.endsWith('.json')) writeFileSync(path, fixJson(src));
      else if (/\.tsx?$/.test(file)) writeFileSync(path, fixCode(src, hs));
    }
  }
  const hits = checkAll(root);
  for (const h of hits) console.log(`${h.file}:${h.line}  ${h.why}  ${h.text}`);
  if (hits.length) {
    console.log(`\n${hits.length} place${hits.length === 1 ? '' : 's'} use a word the glossary rules out (CLAUDE.md). NUSMods' own wording may stay on a line marked \`check-terms: NUSMods\`.`);
    process.exit(1);
  }
  console.log('Wording follows the glossary.');
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
