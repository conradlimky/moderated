// Points calculators in the Calculator: Hall then SEP, shown only to the students they apply to,
// worked out from their GPA and commitments, every choice saved at once, with no notes.
import type { Page } from '@playwright/test';
import { DEG, expect, saved, seed, test } from './helpers';

const start = async (page: Page, profile: Record<string, unknown>) => {
  await page.route(/api\.nusmods\.com/, (r) => r.abort());
  await seed(page, {
    'moderated.profile': { v: 1, name: 'Tester', matric: '2025-2026', minorIds: [], pathways: [], ...profile },
    'moderated.commitments': { v: 1, items: [
      { id: 'band', name: 'Jazz Band', type: 'cca', role: 'President', terms: ['2025-2026:1', '2026-2027:1'], entries: [] },
      { id: 'ccc', name: 'Case Competition', type: 'competition', role: 'Champion', terms: ['2026-2027:1'], entries: [] },
    ] },
  }, '#calculator');
};
const points = async (page: Page) => JSON.parse((await saved(page))['moderated.points']).schemes;

test('a Business School student sees the exchange points from their commitments, with no notes', async ({ page }) => {
  await start(page, { degree: DEG['business-administration'], majorId: 'business-administration' });
  const P = page.getByRole('region', { name: 'SEP points' });
  const s = P.getByRole('article', { name: `${DEG['business-administration']} SEP Points` });
  await expect(P).not.toContainText('published');
  await expect(P).not.toContainText('Long-term means');
  await expect(P.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Hall points' })).toHaveCount(0);
  await s.getByLabel('GPA for Business School exchange (SEP) points').fill('4');
  // GPA 48 + CCA 3 + leadership 5 (President) + achievement 5 (Champion) = 61
  await expect(s.getByRole('status')).toHaveText('61/100');
  await s.getByRole('button', { name: 'Jazz Band (President), AY26/27: edit' }).first().click();
  await s.getByLabel('Level of Jazz Band (President), AY26/27').first().selectOption({ label: '2+ long-term activities' });
  await expect(s.getByRole('status')).toHaveText('63/100');
  await s.getByRole('button', { name: 'Add Caring for Community' }).click();
  await s.getByLabel('Entry name').last().fill('Food bank');
  await expect(s.getByRole('status')).toHaveText('64/100');
  // a card switched off stops counting; one given a new name keeps its level
  await s.getByRole('checkbox', { name: /^Count Food bank/ }).uncheck();
  await expect(s.getByRole('status')).toHaveText('63/100');
  await s.getByRole('checkbox', { name: /^Count Food bank/ }).check();
  await s.getByLabel('Entry name').first().fill('NUS Jazz Band');
  await expect(s.getByRole('button', { name: 'NUS Jazz Band, AY26/27: close' })).toBeVisible();
  await expect(s.getByRole('status')).toHaveText('64/100');
  const c = (await points(page))['bba-sep'];
  expect(c.gpa).toBe(4);
  expect(c.levels['cca:band']).toBe('long2');
  expect(c.manual.community[0].label).toBe('Food bank');
  expect(c.labels['cca:band']).toBe('NUS Jazz Band');
  expect(c.off).toEqual([]);
});

test('a commitment carried on to the next term counts once', async ({ page }) => {
  await page.route(/api\.nusmods\.com/, (r) => r.abort());
  const head = (id: string, term: string) => ({ id, name: 'BizConnect', type: 'committee', role: 'Events Head', terms: [term], entries: [] });
  await seed(page, {
    'moderated.profile': { v: 1, name: 'Tester', matric: '2025-2026', minorIds: [], pathways: [], degree: DEG['business-administration'], majorId: 'business-administration' },
    'moderated.commitments': { v: 1, items: [head('s1', '2025-2026:1'), head('s2', '2025-2026:2')] },
  }, '#calculator');
  const s = page.getByRole('region', { name: 'SEP points' });
  await expect(s.getByRole('checkbox', { name: /^Count BizConnect/ })).toHaveCount(1);
});

test('a hall resident gets Hall points first, worked out with nothing to look up; a student it does not apply to sees none', async ({ page }) => {
  await start(page, { degree: DEG['computer-science'], majorId: 'computer-science', hall: 'sheares' });
  const hall = page.getByRole('region', { name: 'Hall points' }).getByRole('article', { name: 'Sheares Hall Points' });
  await expect(page.locator('section.points').first()).toHaveAttribute('aria-label', 'Hall points');
  // every value is filled in: nothing for the student to look up
  await expect(page.getByLabel(/^Points for/)).toHaveCount(0);
  await expect(hall.getByRole('status')).toHaveText('10'); // Jazz Band in two academic years, 5 each
  await hall.getByLabel('Major hall events attended: how many').fill('4');
  await expect(hall.getByRole('status')).toHaveText('14');
  await expect(page.getByRole('region', { name: 'SEP points' }).getByRole('article', { name: 'Computer Science SEP Points' })).toBeVisible();
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('moderated.profile')!); localStorage.setItem('moderated.profile', JSON.stringify({ ...p, hall: null, degree: 'Mechanical Engineering', majorId: 'mechanical-engineering' })); });
  await page.reload();
  await expect(page.locator('#p-calculator')).toBeVisible();
  await expect(page.locator('section.points')).toHaveCount(0);
});

test('a double degree in two schools switches between its two SEP schemes; one school shows one', async ({ page }) => {
  await start(page, { degree: DEG['computer-science'], majorId: 'computer-science', secondDegree: DEG['business-administration'] });
  const P = page.getByRole('region', { name: 'SEP points' });
  await expect(P.getByRole('article', { name: 'Computer Science SEP Points' })).toBeVisible();
  await P.getByRole('group', { name: 'Degree' }).getByRole('button', { name: DEG['business-administration'] }).click();
  await expect(P.getByRole('article', { name: `${DEG['business-administration']} SEP Points` })).toBeVisible();
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('moderated.profile')!); localStorage.setItem('moderated.profile', JSON.stringify({ ...p, secondDegree: 'Information Security' })); });
  await page.reload();
  await expect(P.getByRole('article', { name: 'Computer Science SEP Points' })).toBeVisible();
  await expect(P.getByRole('group', { name: 'Degree' })).toHaveCount(0);
});

test('an Arts and Social Sciences student sees the exchange ranking, with seniority from their matriculation term', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-20T10:00:00+08:00'));
  await start(page, { degree: DEG['psychology'], majorId: 'psychology' });
  const s = page.getByRole('region', { name: 'SEP points' }).getByRole('article', { name: `${DEG['psychology']} SEP Points` });
  await expect(s.getByLabel('Seniority: semesters completed')).toHaveAttribute('placeholder', '3');
  await s.getByLabel('GPA for Arts and Social Sciences exchange (SEP) ranking').fill('4');
  await s.getByLabel('Personal statement: your own rating (0–10)').fill('7');
  await expect(s.getByRole('status')).toHaveText('69/100'); // 40 + 3/6 × 30 + 7/10 × 20
});

test('a CCA under 2 weeks, and every CCA past the second, gets a warning', async ({ page }) => {
  await page.route(/api\.nusmods\.com/, (r) => r.abort());
  const cca = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, type: 'cca', terms: ['2026-2027:1'], entries: [], ...extra });
  await seed(page, {
    'moderated.profile': { v: 1, name: 'Tester', matric: '2025-2026', minorIds: [], pathways: [], degree: DEG['business-administration'], majorId: 'business-administration' },
    'moderated.commitments': { v: 1, items: [
      cca('Choir', { entries: [{ id: 'w', kind: 'weekly', day: 1, start: 1080, end: 1200, repeat: { mode: 'teaching' } }] }),
      cca('Dance', { entries: [{ id: 'w', kind: 'weekly', day: 2, start: 1080, end: 1200, repeat: { mode: 'teaching' } }] }),
      cca('Camp', { entries: [{ id: 'a', kind: 'once', date: '2026-09-01', start: 540, end: 1020 }, { id: 'b', kind: 'once', date: '2026-09-03', start: 540, end: 1020 }] }),
    ] },
  }, '#calculator');
  const s = page.getByRole('region', { name: 'SEP points' });
  await expect(s.getByRole('alert')).toHaveCount(1);
  await expect(s.getByRole('listitem').filter({ hasText: 'Camp' }).getByRole('alert')).toBeVisible();
  await expect(s.getByRole('listitem').filter({ hasText: 'Choir' }).getByRole('alert')).toHaveCount(0);
});

test('a house resident gets the halls\' scheme under the house\'s name', async ({ page }) => {
  await start(page, { degree: DEG['computer-science'], majorId: 'computer-science', hall: 'pioneer-house' });
  const house = page.getByRole('region', { name: 'House points' }).getByRole('article', { name: 'Pioneer House Points' });
  await expect(house.getByRole('status')).toHaveText('10'); // Jazz Band in two academic years, 5 each
  await house.getByLabel('House events attended: how many').fill('4');
  await expect(house.getByRole('status')).toHaveText('14');
});
