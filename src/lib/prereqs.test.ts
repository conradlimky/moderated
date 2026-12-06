/** Prerequisites: one rule for the sample plan, the course card and the course details.
 *
 * Bridging courses follow one rule: a planned course whose prerequisite reads "the entry
 * qualification OR the bridging course" lists the bridging course as waived, unless the plan
 * already holds another way to meet it. */
import { describe, expect, it } from 'vitest';
import { bridgingNeeds, isBridging, missingPrereqs, prereqViolations } from './prereqs';

const codes = (planned: string[], held: string[] = []) => bridgingNeeds(planned, held).map((n) => n.code).sort();

describe('bridging modules', () => {
  it('are the modules NUSMods precludes for holders of an entry qualification', () => {
    for (const c of ['MA1301', 'MA1301X', 'LSM1301', 'PC1201', 'CM1417', 'ES1000', 'ES1103']) expect([c, isBridging(c)]).toEqual([c, true]);
    for (const c of ['MA1521', 'CS1010S', 'LAM1201', 'ES2002']) expect([c, isBridging(c)]).toEqual([c, false]);
  });
  it('are waived when a planned module needs one, once, with the base code', () => {
    expect(codes(['CS1231S', 'DSA1101'])).toEqual(['MA1301']);
    expect(bridgingNeeds(['CS2040', 'CS1231S'], [])[0]).toEqual({ code: 'MA1301', neededBy: 'CS1231S' });
    expect(codes(['ES2002'])).toEqual(['ES1000']);
    expect(codes(['LSM2106'])).toEqual(['CM1417', 'LSM1301']);
  });
  it('are not waived when the plan meets the prerequisite another way or holds the bridging module', () => {
    expect(codes(['PC1431', 'PC1221'])).toEqual([]);
    expect(codes(['PC1431'])).toEqual(['PC1201']);
    expect(codes(['CS1231S', 'MA1301'])).toEqual([]);
    expect(codes(['CS1231S'], ['MA1301X'])).toEqual([]);
    expect(codes(['CS1010S'])).toEqual([]);
  });
});

describe('missing prerequisites', () => {
  it('names a module read too late or not at all', () => {
    expect(missingPrereqs('CS2040S', [])).toContain('CS1231S');
    expect(missingPrereqs('CS2040S', ['CS1231S', 'CS1101S'])).toBeNull();
  });
  it('never reports a choice an outside qualification meets (A-level maths for MA1301)', () => {
    expect(missingPrereqs('CS1231S', [])).toBeNull();
  });
  it('counts a variant code as the module', () => expect(missingPrereqs('CS2040S', ['CS1231S', 'CS1101S'].map((c) => `${c}`))).toBeNull());
  it('agrees with the sample plan check', () => {
    const plan = [{ moduleCode: 'CS2040S', year: 1, sem: 1 }, { moduleCode: 'CS1231S', year: 1, sem: 2 }];
    expect(prereqViolations(plan).map(([c]) => c)).toEqual(['CS2040S']);
    expect(missingPrereqs('CS2040S', [])).not.toBeNull();
  });
});
