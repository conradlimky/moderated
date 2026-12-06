/** Test-only: runs functions from the legacy plain-JS files, so a port can be checked against the
 * original on the same inputs. Used by the *.parity.test.ts files, which go with legacy/ in the
 * final cleanup. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const legacyFile = (path: string) => readFileSync(resolve(__dirname, '../../../legacy', path), 'utf8');

/** The text of the inline <script> blocks of an HTML file. */
export const scriptOf = (html: string) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');

/** The text between two markers (the start marker included). */
export const section = (src: string, from: string, to: string) => {
  const a = src.indexOf(from), b = src.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`legacy section not found: ${from}`);
  return src.slice(a, b);
};

/** The source of one top-level declaration (`function name(…){…}` or `const name=…;`). */
export const declaration = (src: string, name: string): string => {
  const fn = new RegExp(`(^|\\n)\\s*(async\\s+)?function\\s+${name}\\s*\\(`).exec(src);
  if (fn) {
    const start = fn.index + fn[1].length;
    let i = src.indexOf('{', src.indexOf(')', start));
    for (let depth = 0; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
    }
  }
  const cst = new RegExp(`(^|\\n|;)\\s*(const|let)\\s+${name}\\s*=`).exec(src);
  if (cst) {
    const start = cst.index + cst[1].length;
    // ends at the first `;` at depth 0 (outside brackets and strings)
    let depth = 0, q: string | null = null;
    for (let i = start; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') q = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if ((c === ';' || c === '\n') && depth === 0 && i > start + 8) {
        if (c === ';' || /^\s*(const|let|function|\/\*|\/\/)/.test(src.slice(i + 1, i + 40))) return src.slice(start, i + 1);
      }
    }
  }
  throw new Error(`legacy declaration not found: ${name}`);
};

/** Builds a sandbox with the given declarations and globals, and returns what `expose` names. */
export const load = <T>(src: string, names: string[], globals: Record<string, unknown>, expose: string[], prelude = ''): T => {
  const body = prelude + '\n' + names.map((n) => declaration(src, n)).join('\n');
  const keys = Object.keys(globals);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const make = new Function(...keys, `${body}\nreturn {${expose.join(',')}};`);
  return make(...keys.map((k) => globals[k])) as T;
};
