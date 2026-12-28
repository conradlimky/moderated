import { createCipheriv, createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { documentKey, merge, parseReport, streams, textLines } from './update-demand';

// Rows as NUS's Round 1 report draws them (AY2026/2027 Semester 1), a long title wrapping, a full class.
const at = (x: number, y: number, t: string) => `1 0 0 1 ${x} ${y} Tm\r\n/F2\r\n 8 Tf\r\n(${t.replace(/([()\\])/g, '\\$1')})Tj\r\n`;
const row = (y: number, code: string, title: string, cls: string, figs: (number | string)[]) =>
  at(104, y, 'Architecture') + at(196, y, code) + at(253, y, title) + at(404, y, cls)
  + figs.map((f, i) => at([441, 486, 525, 566, 612, 662, 711, 754][i], y, String(f))).join('');
const CONTENT = `BT\r\n${at(532.5, 558.2, 'Course Class Demand and Allocation Report')}${at(504.5, 547.5, 'Undergraduate Courses, Select Courses (Round 1) ')}`
  + `${at(612.9, 535.2, 'Semester 1, AY2026/2027')}${at(431, 500, 'Vacancy')}${at(474, 500, 'Demand')}`
  + row(480, 'AR2228', 'History & Theory of Architecture II', 'L1', [150, 159, 150, 0, 9, 0, 0, 0])
  + at(253, 462, 'Architectural Tectonics and Structural') + row(456, 'AR2328A', '', 'L1', [180, 162, 162, 0, 0, 0, 0, 0]).replace('(History', '(')
  + at(196, 430, 'UTOA2002C') + at(253, 430, 'Undergraduate Teaching') + at(404, 424, 'T1')
  + [441, 486, 525, 566, 612, 662, 711, 754].map((x, i) => at(x, 424, String([30, 12, 12, 0, 0, 0, 0, 0][i]))).join('')
  + row(400, 'BN4101', 'B.Eng. Dissertation', 'L1', ['-', 67, 67, 0, 0, 0, 0, 0]) + 'ET\r\n';

/** A PDF encrypted as NUS's are: AES-128 (V4, R4), empty user password, each stream deflated. */
const encryptedPdf = (content: string) => {
  const id = '1aff83539a25d2ebc09088a6f211b642';
  const O = Buffer.alloc(32, 7); // any owner entry: the key depends on it, not on its meaning
  const head = `%PDF-1.6\n1 0 obj\n<< /Filter /Standard\r\n/O (${[...O].map((b) => `\\${b.toString(8).padStart(3, '0')}`).join('')})\r\n/P -1340\r\n/R 4\r\n/V 4\r\n/Length 128\r\n/CF<</StdCF<</Length 16/AuthEvent/DocOpen/CFM/AESV2>>>>/StmF/StdCF/StrF/StdCF >>\nendobj\n`;
  const trailer = `trailer\n<< /Encrypt 1 0 R /ID [<${id}><${id}>] >>\n%%EOF\n`;
  const key = documentKey(head + trailer)!;
  const objKey = createHash('md5').update(key).update(Uint8Array.from([7, 0, 0, 0, 0])).update('sAlT').digest();
  const iv = Buffer.alloc(16, 3);
  const c = createCipheriv('aes-128-cbc', objKey, iv);
  const data = Buffer.concat([iv, c.update(deflateSync(Buffer.from(content, 'latin1'))), c.final()]);
  return Buffer.concat([Buffer.from(`${head}7 0 obj\n<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), data, Buffer.from(`\nendstream\nendobj\n${trailer}`, 'latin1')]);
};

describe('update-demand', () => {
  it('reads an encrypted report: term, round and every class row', () => {
    const pdf = encryptedPdf(CONTENT);
    expect(streams(pdf)).toEqual([CONTENT]);
    const r = parseReport(streams(pdf).flatMap(textLines));
    expect(r.term).toBe('2026-1');
    expect(r.round).toBe('1');
    expect(r.rows).toEqual({
      AR2228: { L1: [150, 159, 150, 9] },
      AR2328A: { L1: [180, 162, 162, 0] },
      UTOA2002C: { T1: [30, 12, 12, 0] }, // figures on the line under the code
      BN4101: { L1: [null, 67, 67, 0] }, // "-": full
    });
  });
  it('reads a report that is not encrypted', () => {
    const plain = Buffer.from(`%PDF-1.4\n4 0 obj\n<< /Length ${CONTENT.length} >>\nstream\n${CONTENT}\nendstream\nendobj\n`, 'latin1');
    expect(Object.keys(parseReport(streams(plain).flatMap(textLines)).rows)).toHaveLength(4);
  });
  it('a report replaces its own term and round only', () => {
    const was = { '2025-2': { 1: { CS1010: { L1: [1, 2, 1, 1] as [number, number, number, number] } } }, '2026-1': { 1: {}, 2: { X: {} } } };
    expect(merge(was, [{ term: '2026-1', round: '1', rows: { CS2040S: { L1: [10, 20, 10, 10] } } }])).toEqual({
      '2025-2': was['2025-2'], '2026-1': { 1: { CS2040S: { L1: [10, 20, 10, 10] } }, 2: { X: {} } },
    });
  });
});
