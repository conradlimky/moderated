import { describe, expect, it } from 'vitest';
import type { Commitment } from '../commitments';
import { appliesTo, levelFor, score, type Scheme } from './engine';
import { entriesFor, inputsFor, normalizePoints, SCHEMES, semestersDone } from './inputs';

const LEVELS = [
  { id: 'member', label: 'Member', points: 1 },
  { id: 'committee', label: 'Committee', points: 3, roles: ['committee', 'secretary', 'treasurer'] },
  { id: 'leader', label: 'Leader', points: 5, roles: ['president', 'captain', 'head'] },
];
const WEIGHTED: Scheme = {
  id: 'w', label: 'Exchange', status: 'partial', appliesTo: { schools: ['NUS Business School'] }, total: 'weighted', sourceUrl: 'x', reviewedOn: '2026-12-07', about: '',
  parts: [
    { id: 'gpa', label: 'GPA', kind: 'gpa', outOf: 5, weight: 0.6 },
    { id: 'cca', label: 'CCA', kind: 'entries', weight: 0.4, from: ['cca', 'committee'], levels: LEVELS, perYear: 2, years: 2, cap: 10 },
  ],
};
const HALL: Scheme = {
  id: 'h', label: 'Hall', status: 'template', appliesTo: { halls: ['eusoff'] }, total: 'sum', sourceUrl: 'x', reviewedOn: '2026-12-07', about: '',
  parts: [
    { id: 'cca', label: 'Hall CCAs', kind: 'entries', from: ['cca'], levels: [{ id: 'member', label: 'Member', points: null }, { id: 'lead', label: 'Leader', points: null, roles: ['captain'] }], best: 2 },
    { id: 'events', label: 'Events', kind: 'count', each: 0.5, cap: 3 },
  ],
};
const cm = (id: string, type: Commitment['type'], role: string | undefined, terms: string[]): Commitment => ({ id, name: id, type, role, terms, entries: [] });

describe('points engine', () => {
  it('applies by hall or by school', () => {
    expect(appliesTo(HALL, { hall: 'eusoff' })).toBe(true);
    expect(appliesTo(HALL, { hall: 'raffles' })).toBe(false);
    expect(appliesTo(WEIGHTED, { school: 'NUS Business School' })).toBe(true);
    expect(appliesTo(WEIGHTED, { school: 'School of Computing' })).toBe(false);
  });
  it('suggests a level from the role words, highest first', () => {
    expect(levelFor('Vice President', LEVELS)).toBe('leader');
    expect(levelFor('Publicity committee', LEVELS)).toBe('committee');
    expect(levelFor(undefined, LEVELS)).toBe('member');
  });
  it('counts the latest years, at most N a year, capped, then weights GPA and CCAs', () => {
    const commitments = [
      cm('band', 'cca', 'President', ['2024-2025:1', '2025-2026:1', '2026-2027:1']),
      cm('ccl', 'cca', undefined, ['2026-2027:2']),
      cm('club', 'committee', 'Treasurer', ['2026-2027:1']),
      cm('job', 'work', 'Intern', ['2026-2027:1']),
    ];
    const inputs = inputsFor(WEIGHTED, commitments, {}, 4.2);
    expect(inputs.entries.cca.map((e) => e.id).sort()).toEqual(['band@2024-2025', 'band@2025-2026', 'band@2026-2027', 'ccl@2026-2027', 'club@2026-2027']);
    const r = score(WEIGHTED, inputs);
    const cca = r.parts[1];
    // 2024-25 is outside the latest two years; 2026-27 keeps the two best (5 + 3, not the 1)
    expect(cca.dropped).toEqual(expect.arrayContaining([{ id: 'band@2024-2025', why: 'only the latest 2 academic years count' }, { id: 'ccl@2026-2027', why: 'only 2 a year count' }]));
    // 5 (2025-26) + 5 + 3 (2026-27) = 13, capped at 10 → full 40; GPA 4.2/5 × 60 = 50.4
    expect(r.parts[0].points).toBe(50.4);
    expect(cca.points).toBe(40);
    expect(r.total).toBe(90.4);
    expect(r.max).toBe(100);
  });
  it('a template needs its values: the total stays unknown until they are filled in', () => {
    const commitments = [cm('hockey', 'cca', 'Captain', ['2026-2027:1']), cm('choir', 'cca', undefined, ['2026-2027:1'])];
    const c = { counts: { events: 10 } };
    let r = score(HALL, inputsFor(HALL, commitments, c, null));
    expect(r.total).toBeNull();
    expect(r.missing).toEqual(['Hall CCAs: Leader', 'Hall CCAs: Member']);
    expect(r.parts[1].points).toBe(3); // 10 × 0.5, capped at 3
    r = score(HALL, inputsFor(HALL, commitments, { ...c, values: { 'cca.member': 2, 'cca.lead': 6 } }, null));
    expect(r.total).toBe(11);
  });
  it('the student\'s choices win: a level picked, an entry switched off, entries added by hand', () => {
    const commitments = [cm('band', 'cca', 'President', ['2026-2027:1'])];
    const list = entriesFor(WEIGHTED.parts[1] as never, commitments, {
      levels: { 'cca:band@2026-2027': 'member' }, off: ['cca:band@2026-2027'],
      manual: { cca: [{ id: 'm1', label: 'Hackathon', ay: '2026-2027', level: 'leader' }] },
    });
    expect(list.map((e) => [e.id, e.level, e.on])).toEqual([['band@2026-2027', 'member', false], ['m1', 'leader', true]]);
  });
  it('counts commitments of the same type, name and role once, over all their terms', async () => {
    const { appointments } = await import('../commitments');
    const c = (id: string, term: string, role = 'Events Head') => ({ id, name: 'BizConnect', type: 'committee' as const, role, terms: [term], entries: [] });
    const a = appointments([c('s1', '2025-2026:1'), c('s2', '2025-2026:2'), c('x', '2025-2026:2', 'Member')]);
    expect(a.map((x) => [x.id, x.terms])).toEqual([['s1', ['2025-2026:1', '2025-2026:2']], ['x', ['2025-2026:2']]]);
  });
  it('Computing SEP: pre-S/U GPA as 85 points, each CCA category at most 5', () => {
    const soc = SCHEMES.find((x) => x.id === 'soc-sep-cca')!;
    const band = { id: 'band', name: 'Jazz Band', type: 'cca' as const, role: 'President', terms: ['2025-2026:1', '2025-2026:2', '2026-2027:1'], entries: [] };
    const hack = { id: 'hack', name: 'Hack&Roll', type: 'competition' as const, role: 'Winner', terms: ['2026-2027:2'], entries: [] };
    const r = score(soc, inputsFor(soc, [band, hack], {}, 4));
    // 4 ÷ 5 × 85 = 68; commitment 3 + 3 a year, capped at 5; leadership 5 + 5, capped at 5; an NUS-level win 2
    expect(r.parts.map((x) => [x.id, x.points, x.max])).toEqual([['gpa', 68, 85], ['commitment', 5, 5], ['achievement', 2, 5], ['leadership', 5, 5]]);
    expect([r.total, r.max]).toEqual([80, 100]);
  });
  it('reads saved choices, leaving out anything malformed', () => {
    expect(normalizePoints({ v: 1, schemes: { a: { gpa: 4, counts: { x: 2, y: 'no' }, manual: { cca: [{ id: 'm', label: 'L', ay: '2026-2027' }, 5] } } } }))
      .toEqual({ a: { gpa: 4, counts: { x: 2 }, values: {}, levels: {}, labels: {}, off: [], manual: { cca: [{ id: 'm', label: 'L', ay: '2026-2027', level: null }] } } });
  });
  it('every scheme file is well formed: a status, a source, parts that add up', () => {
    for (const s of SCHEMES) {
      expect(['official', 'partial', 'template'], s.id).toContain(s.status);
      expect(s.sourceUrl, s.id).toMatch(/^https:\/\//);
      expect(s.reviewedOn, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.appliesTo.halls?.length || s.appliesTo.schools?.length, s.id).toBeTruthy();
      if (s.total === 'weighted') {
        expect(s.parts.reduce((t, p) => t + (p.weight ?? 0), 0), s.id).toBeCloseTo(1);
        for (const p of s.parts) if (p.kind !== 'gpa') expect(p.cap, `${s.id}.${p.id} needs a cap to be weighted`).toBeGreaterThan(0);
      }
      if (s.status === 'official') for (const p of s.parts) if (p.kind === 'entries') for (const l of p.levels) expect(l.points, `${s.id}.${p.id}.${l.id}`).not.toBeNull();
    }
  });
  it('the Business School scheme: GPA to 60 points, the best two CCAs, one leadership role', () => {
    const bba = SCHEMES.find((s) => s.id === 'bba-sep')!;
    const commitments = [cm('band', 'cca', 'President', ['2025-2026:1', '2026-2027:1']), cm('choir', 'cca', undefined, ['2026-2027:1']), cm('dance', 'cca', undefined, ['2026-2027:2'])];
    const r = score(bba, inputsFor(bba, commitments, { levels: { 'cca:band': 'long2' } }, 4));
    const part = (id: string) => r.parts.find((p) => p.id === id)!;
    expect(part('gpa').points).toBe(48);
    expect(part('cca').points).toBe(8); // 5 + 3; the third CCA isn't counted here
    expect(part('cca').dropped).toHaveLength(1);
    expect(part('lead').points).toBe(5);
    expect(r.total).toBe(61);
    expect(r.max).toBe(100);
  });
  it('the FASS ranking: 50% GPA, 30% seniority by semesters completed, 20% the student\'s own statement rating', () => {
    const fass = SCHEMES.find((s) => s.id === 'fass-sep')!;
    expect(semestersDone('2025-2026', '2025-08-01')).toBe(0);
    expect(semestersDone('2025-2026', '2026-06-01')).toBe(2);
    expect(semestersDone(undefined, '2026-06-01')).toBeNull();
    let r = score(fass, inputsFor(fass, [], { counts: { statement: 7 } }, 4, 3));
    expect(r.parts.map((p) => p.points)).toEqual([40, 15, 14]);
    expect(r.total).toBe(69);
    // a semester count the student typed wins over the app's
    r = score(fass, inputsFor(fass, [], { counts: { statement: 7, seniority: 6 } }, 4, 3));
    expect(r.total).toBe(84);
  });
});
