/**
 * `npm run update-demand -- <report.pdf> …` writes shared/data/coursereg/demand.json from NUS's
 * Course Class Demand and Allocation Reports (undergraduate, one per Select Courses round), as saved
 * from nus.edu.sg/coursereg/resources.html. NUS's site turns scripts away, so the script reads the
 * PDFs a browser saved.
 *
 * A report is an AES-encrypted PDF (no password to open it): each content stream is decrypted with
 * the document's key (PDF standard security handler, revision 4), inflated, and its text read from
 * where each string is drawn. A row is a course code (column x 180–250), its class (x 390–430), then
 * eight figures: vacancy ("-" when full), demand, allocated from the main list and from the reserve
 * list, then bids that failed because the quota was exceeded, timetable clashes, workload exceeded
 * and others. A long title can push the figures onto the line below.
 *
 * Saved per term ("2026-1": AY2026/2027 Semester 1) and round: code → class →
 * [vacancy (null when full), demand, allocated, quota exceeded]. A report replaces that term's round;
 * other terms and rounds stay.
 */
import { createDecipheriv, createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';

export type Row = [vacancy: number | null, demand: number, allocated: number, quota: number];
export type Demand = Record<string, Record<string, Record<string, Record<string, Row>>>>;

const md5 = (...parts: Uint8Array[]) => { const h = createHash('md5'); for (const p of parts) h.update(p); return new Uint8Array(h.digest()); };
const PAD = Uint8Array.from([0x28, 0xBF, 0x4E, 0x5E, 0x4E, 0x75, 0x8A, 0x41, 0x64, 0x00, 0x4E, 0x56, 0xFF, 0xFA, 0x01, 0x08,
  0x2E, 0x2E, 0x00, 0xB6, 0xD0, 0x68, 0x3E, 0x80, 0x2F, 0x0C, 0xA9, 0xFE, 0x64, 0x53, 0x69, 0x7A]);

/** A PDF literal string's bytes, from just after its "(". */
const literal = (s: string, from: number) => {
  const out: number[] = []; const esc: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };
  for (let i = from, depth = 1; i < s.length;) {
    const c = s[i++];
    if (c === '\\') {
      const d = s[i++];
      if (d in esc) out.push(esc[d]);
      else if (/[0-7]/.test(d)) { let o = d; while (o.length < 3 && /[0-7]/.test(s[i])) o += s[i++]; out.push(parseInt(o, 8) & 255); }
      else if (d === '\r') { if (s[i] === '\n') i++; }
      else if (d !== '\n') out.push(d.charCodeAt(0));
    } else if (c === '(') { depth++; out.push(40); }
    else if (c === ')') { if (--depth === 0) break; out.push(41); }
    else out.push(c.charCodeAt(0));
  }
  return Uint8Array.from(out);
};

/** The document key for the empty user password (algorithm 2, revision 3 and up), or null when the
 * PDF isn't encrypted. */
export const documentKey = (raw: string): Uint8Array | null => {
  const ref = raw.match(/\/Encrypt (\d+) 0 R/)?.[1];
  if (!ref) return null;
  const start = raw.search(new RegExp(`(^|[\\r\\n])${ref} 0 obj`));
  const obj = raw.slice(start, raw.indexOf('endobj', start));
  const o = literal(obj, obj.indexOf('/O (') + 4).slice(0, 32);
  const p = new Uint8Array(4); new DataView(p.buffer).setInt32(0, Number(obj.match(/\/P (-?\d+)/)![1]), true);
  const id = Uint8Array.from(raw.match(/\/ID\s*\[\s*<([0-9a-fA-F]+)>/)![1].match(/../g)!.map((h) => parseInt(h, 16)));
  const n = Number(obj.match(/\/Length (\d+)/)?.[1] ?? 40) / 8;
  const meta = /\/EncryptMetadata\s+false/.test(obj) ? [Uint8Array.from([255, 255, 255, 255])] : [];
  let h = md5(PAD, o, p, id, ...meta);
  for (let i = 0; i < 50; i++) h = md5(h.slice(0, n));
  return h.slice(0, n);
};

/** Every content stream, decrypted (AES, each object's own key) and inflated. */
export const streams = (pdf: Buffer): string[] => {
  const raw = pdf.toString('latin1');
  const key = documentKey(raw);
  const out: string[] = [];
  for (const m of raw.matchAll(/(\d+) (\d+) obj\s*<<((?:(?!endobj)[\s\S])*?)>>\s*stream\r?\n/g)) {
    const len = m[3].match(/\/Length (\d+)( \d+ R)?/);
    if (!len || len[2]) continue;
    const start = m.index! + m[0].length;
    let data: Uint8Array = pdf.subarray(start, start + Number(len[1]));
    try {
      if (key) {
        const num = Number(m[1]), gen = Number(m[2]);
        const k = md5(key, Uint8Array.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, gen & 255, (gen >> 8) & 255]), Buffer.from('sAlT'));
        const d = createDecipheriv(`aes-${k.length * 8}-cbc`, k, data.subarray(0, 16));
        data = Buffer.concat([d.update(data.subarray(16)), d.final()]);
      }
      if (/FlateDecode/.test(m[3])) data = inflateSync(data);
      out.push(Buffer.from(data).toString('latin1'));
    } catch { /* not a stream we can read (an image, a font) */ }
  }
  return out;
};

export interface Item { x: number; y: number; t: string }
/** The strings drawn in a content stream, each where it is drawn, grouped into lines from the top. */
export const textLines = (stream: string): Item[][] => {
  const items: Item[] = [];
  for (const m of stream.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm[\s\S]*?\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    items.push({ x: Number(m[1]), y: Number(m[2]), t: m[3].replace(/\\([()\\])/g, '$1').trim() });
  }
  const byY = new Map<number, Item[]>();
  for (const it of items) { const y = Math.round(it.y); (byY.get(y) ?? byY.set(y, []).get(y)!).push(it); }
  return [...byY].sort((a, b) => b[0] - a[0]).map(([, line]) => line.sort((a, b) => a.x - b.x));
};

const CODE = /^[A-Z]{2,4}\d{4}[A-Z]{0,4}$/;

/** A report's term ("2026-1"), round ("1"…) and rows. */
export const parseReport = (lines: Item[][]) => {
  const all = lines.map((l) => l.map((i) => i.t).join(' '));
  const round = all.join('\n').match(/Select Courses \(Round (\d)\)/)?.[1];
  const sem = all.join('\n').match(/Semester (\d), AY(\d{4})\/\d{4}/);
  const special = all.join('\n').match(/Special Term \(Part (\d)\), AY(\d{4})\/\d{4}/);
  const term = sem ? `${sem[2]}-${sem[1]}` : special ? `${special[2]}-${Number(special[1]) + 2}` : undefined;
  const rows: Record<string, Record<string, Row>> = {};
  let open: { code: string; cls?: string; figures: string[] } | null = null;
  const close = () => {
    if (open?.cls && open.figures.length >= 6) {
      const [v, d, main, reserve, quota] = open.figures;
      (rows[open.code] ??= {})[open.cls] = [v === '-' ? null : Number(v), Number(d), Number(main) + Number(reserve), Number(quota)];
    }
    open = null;
  };
  for (const line of lines) {
    const code = line.find((i) => i.x >= 180 && i.x < 250 && CODE.test(i.t));
    if (code) { close(); open = { code: code.t, figures: [] }; }
    if (!open) continue;
    const cls = line.find((i) => i.x >= 390 && i.x < 430 && i.t);
    if (cls && !open.cls) open.cls = cls.t;
    open.figures.push(...line.filter((i) => i.x >= 430 && /^(\d+|-)$/.test(i.t)).map((i) => i.t));
    if (open.figures.length >= 8) close();
  }
  close();
  return { term, round, rows };
};

/** Reads saved reports into the demand file: each replaces its term's round. */
export const merge = (demand: Demand, reports: ReturnType<typeof parseReport>[]): Demand => {
  const out: Demand = structuredClone(demand);
  for (const r of reports) if (r.term && r.round) (out[r.term] ??= {})[r.round] = r.rows;
  return out;
};

const OUT = join(import.meta.dirname, '..', 'shared', 'data', 'coursereg', 'demand.json');
if (process.argv[1]?.endsWith('update-demand.ts')) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('Usage: npm run update-demand -- <DemandAllocationRptUG_R1.pdf> …'); process.exit(1); }
  const reports = files.map((f) => { const r = parseReport(streams(readFileSync(f)).flatMap(textLines)); console.log(`${f}: ${r.term ?? '?'} Round ${r.round ?? '?'}, ${Object.keys(r.rows).length} modules`); return r; });
  const was: Demand = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(merge(was, reports))}\n`);
  console.log(`Wrote ${OUT}`);
}
