/** Home's rules against legacy/shell.html, run on the same inputs. Goes with legacy/ in the final
 * cleanup; profile.test.ts keeps the fixed cases. */
import { describe, expect, it } from 'vitest';
import { ayShort, hash } from '@shared/common';
import { legacyFile, load, scriptOf } from '../testing/legacy';
import { HOME_DATA } from './data';
import { barcodeBars, blocked, degreeMatches, initials, nameSize, secondMatches, secondSub, setDegree, setSecond, type Profile } from './profile';

const SRC = scriptOf(legacyFile('shell.html'));
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** The legacy functions, bound to a profile P. */
const legacy = (P: Profile) => {
  const now = new Date().getMonth() + 1 >= 8 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  return load<Record<string, (...a: unknown[]) => unknown>>(SRC,
    ['findDegree', 'partners', 'setDegree', 'setSecond', 'secondSub', 'blocked', 'degreeMatches', 'secondMatches', 'nameSize', 'initials', 'barcode'],
    { DATA: HOME_DATA, P, now, ayShort, hash, esc },
    ['setDegree', 'setSecond', 'secondSub', 'blocked', 'degreeMatches', 'secondMatches', 'nameSize', 'initials', 'barcode']);
};
const base = (extra: Partial<Profile> = {}): Profile => ({ matric: '2025-2026', minorIds: [], pathways: [], ...extra });

const DEGREE_INPUTS = ['', 'Computer Science', 'computer science ', 'comp', 'business', 'Medicine', 'Nothing Like It', 'eng', 'data science', 'Accountancy'];

describe('Home rules match legacy/shell.html', () => {
  it.each(DEGREE_INPUTS)('setDegree, setSecond and secondSub for %j', (label) => {
    for (const second of ['', 'Mathematics', 'Business Administration', 'Not a degree', label]) {
      const mine = setSecond(setDegree(base({ secondDegree: second }), label), second);
      const P = base({ secondDegree: second });
      const L = legacy(P);
      L.setDegree(label); L.setSecond(second);
      expect({ degree: mine.degree, majorId: mine.majorId, secondDegree: mine.secondDegree, doubleDegreeId: mine.doubleDegreeId })
        .toEqual({ degree: P.degree, majorId: P.majorId, secondDegree: P.secondDegree, doubleDegreeId: P.doubleDegreeId ?? null });
      const sub = secondSub(mine);
      const html = sub ? (sub.bad ? `<b class="bad">${sub.text}</b>` : esc(sub.text)) : '';
      expect(html).toBe(legacy(mine).secondSub());
    }
  });

  it.each(DEGREE_INPUTS)('degree and second-degree suggestions for %j', (q) => {
    expect(degreeMatches(q).map((d) => d.l)).toEqual((legacy(base()).degreeMatches(q) as { l: string }[]).map((d) => d.l));
    for (const degree of ['Computer Science', 'Business Administration', 'Economics', '']) {
      const P = base({ degree });
      expect(secondMatches(P, q).map((d) => d.l)).toEqual((legacy(P).secondMatches(q) as { d: { l: string } }[]).map((x) => x.d.l));
    }
  });

  it('why a second major or minor is blocked, for every programme and degree', () => {
    const majors = [null, 'computer-science', 'economics', 'chemistry', 'anthropology', 'mathematics'];
    for (const majorId of majors) {
      const P = base({ majorId, secondMajorId: 'economics', minorIds: ['statistics'] });
      const L = legacy(P);
      for (const m of HOME_DATA.minors) expect(blocked(P, m, 'minor')).toBe(L.blocked(m, 'minor'));
      for (const m of HOME_DATA.secondMajors) expect(blocked(P, m, 'second-major')).toBe(L.blocked(m, 'second-major'));
    }
  });

  it('name size, initials and barcode', () => {
    for (const n of ['', 'Al', 'Tan Wei Ming', 'Siti Nurhaliza binti Abdullah', '  ada   lovelace ', 'x'.repeat(17)]) {
      const L = legacy(base());
      expect(nameSize(n)).toBe(L.nameSize(n));
      const P = base({ name: n });
      expect(initials(n)).toBe(legacy(P).initials());
    }
    for (const t of [undefined, 'A0123456X', 'a1', '']) {
      const { bars, width } = barcodeBars(t);
      const svg = `<svg width="${Math.round(width * 1.9)}" height="58" viewBox="0 0 ${width} 34" preserveAspectRatio="none" aria-hidden="true">${bars.map((b) => `<rect x="${b.x}" y="0" width="${b.w}" height="34" fill="#10131d"/>`).join('')}</svg>`;
      expect(svg).toBe(legacy(base()).barcode(t));
    }
  });
});
