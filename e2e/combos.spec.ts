// Every degree × college × second degree × NOC case: the sample plan loads without errors and the
// cards add up (legacy tests-py/combos.py).
import { expect, generate, planner, test, withProfile, type Profile } from './helpers';

const NUSC = 'NUS College';
const CASES: Profile[] = [
  { majorId: 'computer-science' }, { majorId: 'computer-science', college: NUSC }, { majorId: 'business-analytics' },
  { majorId: 'business-analytics', college: NUSC }, { majorId: 'business-ai-systems', college: NUSC }, { majorId: 'information-security' },
  { majorId: 'information-security', college: NUSC }, { majorId: 'artificial-intelligence' }, { majorId: 'data-science-economics' },
  { majorId: 'data-science-economics', college: NUSC }, { majorId: 'business-administration' }, { majorId: 'business-administration', college: NUSC },
  { majorId: 'computer-science', second: 'business-administration' }, { majorId: 'computer-science', college: NUSC, second: 'business-administration' },
  { majorId: 'computer-science', second: 'mathematics' }, { majorId: 'artificial-intelligence', college: NUSC, second: 'mathematics' },
  { majorId: 'business-analytics', college: NUSC, second: 'business-administration' }, { majorId: 'computer-science', college: NUSC, second: 'business-ai-systems' },
  { majorId: 'business-administration', college: NUSC, second: 'computer-science' }, { majorId: 'data-science-economics', college: NUSC, second: 'mathematics' },
  { majorId: 'computer-science', college: NUSC, noc: true }, { majorId: 'computer-science', college: 'Tembusu College' },
  { majorId: 'business-analytics', college: 'Acacia College' }, { majorId: 'data-science-economics', college: 'Ridge View Residential College' },
  { majorId: 'business-administration', college: 'College of Alice & Peter Tan' }, { majorId: 'information-security', college: 'Residential College 4', second: 'business-administration' },
  { majorId: 'mathematics' }, { majorId: 'mathematics', college: NUSC, second: 'computer-science' },
  { majorId: 'economics', college: NUSC, minorIds: ['psychology'] }, { majorId: 'psychology', secondMajorId: 'economics' },
  { majorId: 'history', college: 'Tembusu College' }, { majorId: 'life-sciences', college: 'Ridge View Residential College' },
  { majorId: 'physics', minorIds: ['chemistry', 'mathematics'] }, { majorId: 'mechanical-engineering' }, { majorId: 'electrical-engineering', college: NUSC },
  { majorId: 'civil-engineering', college: 'Residential College 4' }, { majorId: 'computer-engineering', second: 'business-administration' },
  { majorId: 'chemical-engineering', second: 'economics' }, { majorId: 'architecture', college: NUSC }, { majorId: 'industrial-design', minorIds: ['innovation-and-design'] },
  { majorId: 'accountancy' }, { majorId: 'accountancy', college: NUSC, second: 'computer-science' }, { majorId: 'real-estate', minorIds: ['statistics'] },
  { majorId: 'law' }, { majorId: 'law', second: 'economics' }, { majorId: 'economics', second: 'law' }, { majorId: 'nursing', college: 'Tembusu College' },
  { majorId: 'pharmacy' }, { majorId: 'violin-performance' }, { majorId: 'audio-arts-and-sciences', college: NUSC },
  { majorId: 'geography', secondMajorId: 'communications-and-new-media', minorIds: ['french-language-studies'] },
  { majorId: 'statistics', college: NUSC, secondMajorId: 'computing-sciences' }, { majorId: 'business-administration', secondMajorId: 'computer-science' },
];

const name = ({ majorId, college, second, noc, ...more }: Profile) =>
  [majorId, college, second && `+ ${second}`, noc && 'NOC', Object.keys(more).length ? JSON.stringify(more) : ''].filter(Boolean).join(' | ');

for (const c of CASES) {
  test(`sample plan adds up: ${name(c)}`, async ({ page }) => {
    await withProfile(page, c);
    await generate(page);
    const cards = (await planner(page).locator('.stat-card').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
    const total = (await planner(page).locator('.total-hero').first().innerText()).replace(/\s+/g, ' ');
    const den = (s: string) => +(s.match(/\/ (\d+)/)?.[1] ?? NaN);
    const dens = cards.map(den).filter((n) => !isNaN(n));
    // the cards' targets add up to the degree's total, and the sample plan fills every card
    expect(dens.reduce((a, b) => a + b, 0), `cards: ${cards.join(' ; ')}`).toBe(den(total));
    expect(cards.filter((t) => { const m = t.match(/(\d+)\/ (\d+)/); return m && m[1] !== m[2]; }), 'cards not filled').toEqual([]);
    expect(total.split('/')[0].replace(/\s/g, ''), `total: ${total}`).toBe(String(den(total)));
  });
}
