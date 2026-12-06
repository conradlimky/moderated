/**
 * Finds app code nothing uses: files no other app file imports, and exports no other app file
 * names. Tests don't count as users (a file or export only tests use is listed, marked so).
 *
 *     npm run check-unused
 *
 * Fails on dead code: a file nothing imports, or an export used nowhere (not in its own file, not
 * in a test). An export used only in its own file or by tests is listed as a note. A port of the
 * old legacy/tools/unused.py, which listed both.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const walk = (dir: string, deep: boolean): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) return deep ? walk(p, deep) : [];
  return /\.tsx?$/.test(f) && !f.endsWith('.d.ts') ? [p] : [];
});
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isTest = (f: string) => f.includes('.test.');

export const findUnused = (src: Record<string, string>, entries = ['main']) => {
  const prod = Object.entries(src).filter(([f]) => !isTest(f));
  const files: { file: string; testsOnly: boolean }[] = [];
  for (const [f] of prod) {
    const m = basename(f, extname(f));
    if (entries.includes(m)) continue;
    // a folder's index file is imported by the folder's name
    const name = m === 'index' ? basename(dirname(f)) : m;
    const pat = new RegExp(`from ['"][^'"]*/${escape(name)}(?:/index)?['"]`);
    if (!prod.some(([g, s]) => g !== f && pat.test(s)))
      files.push({ file: f, testsOnly: Object.entries(src).some(([g, s]) => g !== f && pat.test(s)) });
  }
  const exports: { file: string; name: string; inFile: number; tests: number }[] = [];
  for (const [f, s] of prod) {
    for (const m of s.matchAll(/^export (?:const|function|interface|type|class|enum) (\w+)/gm)) {
      const word = new RegExp(`\\b${m[1]}\\b`, 'g'), count = (t: string) => (t.match(word) ?? []).length;
      if (prod.every(([g, t]) => g === f || count(t) === 0)) {
        exports.push({ file: f, name: m[1], inFile: count(s) - 1, tests: Object.entries(src).filter(([g]) => g !== f && isTest(g)).reduce((n, [, t]) => n + count(t), 0) });
      }
    }
  }
  return { files, exports };
};

const main = () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const list = [...walk(join(root, 'src'), true), ...walk(join(root, 'shared'), false)];
  const src = Object.fromEntries(list.map((f) => [f, readFileSync(f, 'utf8')]));
  const { files, exports } = findUnused(src);
  const rel = (f: string) => relative(root, f);
  console.log('== files not imported by app code');
  for (const f of files) console.log('  ', rel(f.file), f.testsOnly ? '(tests only)' : '');
  console.log('== exports unused outside their file (app code)');
  for (const e of exports) console.log(`   ${rel(e.file)}: ${e.name}  (used in own file ${e.inFile}x, tests ${e.tests}x)`);
  const dead = [...files.filter((f) => !f.testsOnly).map((f) => rel(f.file)),
    ...exports.filter((e) => e.inFile === 0 && e.tests === 0).map((e) => `${rel(e.file)}: ${e.name}`)];
  if (dead.length) { console.log(`\nUnused anywhere (remove it):\n   ${dead.join('\n   ')}`); process.exit(1); }
  console.log(`\nNo dead code. (${files.length + exports.length} notes above: used only by tests or inside their own file.)`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
