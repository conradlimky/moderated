import { describe, expect, it } from 'vitest';
import data from '@shared/data/reviews.json';
import { reviewIn, type ModuleReview } from './reviews';

const ALL = data as unknown as Record<string, ModuleReview>;
const GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D+', 'D', 'F'];

describe('module reviews', () => {
  it('every summary links where it was read, keeps its scales out of 5 and gives a letter grade or none', () => {
    for (const [code, r] of Object.entries(ALL)) {
      expect(code, code).toMatch(/^[A-Z]{2,4}\d{4}[A-Z]{0,2}$/);
      expect(r.sources.length, code).toBeGreaterThan(0);
      for (const s of r.sources) expect(s.url, code).toMatch(/^https:\/\//);
      for (const s of [r.teaching, r.workload, r.difficulty]) if (s) expect(s.score >= 0 && s.score <= 5, code).toBe(true);
      if (r.grade) expect(GRADES, code).toContain(r.grade);
    }
  });

  it('a section has its module\'s reviews; a module of its own does not borrow them', () => {
    const all = { NGN2001: { sources: [{ label: 'x', url: 'https://x' }] } } as Record<string, ModuleReview>;
    expect(reviewIn(all, 'NGN2001')).toBe(all.NGN2001);
    expect(reviewIn(all, 'ngn2001a')).toBe(all.NGN2001);
    expect(reviewIn({ CS1010: all.NGN2001 }, 'CS1010S')).toBeNull();
    expect(reviewIn({ ACC1701: all.NGN2001 }, 'ACC1701A', 'ACC1701')).toBe(all.NGN2001);
  });

  it('a section\'s own reviews go over its module\'s', () => {
    const all = { NGN2001: { grade: 'A-', tips: 'module', sources: [] }, NGN2001A: { tips: 'section', sources: [] } } as Record<string, ModuleReview>;
    expect(reviewIn(all, 'NGN2001A', 'NGN2001')).toEqual({ grade: 'A-', tips: 'section', sources: [] });
  });
});
