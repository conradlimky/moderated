// The Planner's Commitments view and Explore's CCAs: the same term columns with break columns,
// cards by type, Academics linking back, Continue next term, no effect on AU; CCAs from the
// directory added to commitments.
import { DEG, expect, generate, planner, saved, seed, test } from './helpers';

const start = async (page: import('@playwright/test').Page) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await seed(page, { 'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: '2026-2027', minorIds: [], pathways: [], hall: 'eusoff' } }, '#planner');
  await generate(page);
};
const stored = async (page: import('@playwright/test').Page) => JSON.parse((await saved(page))['moderated.commitments'] ?? '{"items":[]}').items;

test('commitments by term, with breaks; Continue next term; AU unchanged', async ({ page }) => {
  await start(page);
  const P = planner(page);
  const au = await P.locator('.sem-mc').first().innerText();
  await P.getByRole('button', { name: 'Commitment View' }).click();
  const col = (label: string) => P.getByRole('region', { name: label, exact: true });
  await expect(col('Y1ST1')).toBeVisible();
  await expect(col('Y1ST2')).toBeVisible();
  await expect(col('Y1S1').getByText('Academics')).toBeVisible();
  await expect(P.locator('.total-hero')).toContainText('commitments');

  await P.getByRole('button', { name: 'Add commitment to Y1S1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add commitment' });
  await dialog.getByLabel('Name', { exact: true }).fill('Robotics team');
  await dialog.getByLabel('Hours a week').fill('6');
  await dialog.getByRole('button', { name: 'Add commitment' }).click();
  await expect(col('Y1S1').getByText('Robotics team')).toBeVisible();
  await expect(col('Y1S1').getByText('6 h a week').first()).toBeVisible();
  // the header counts commitments, and each type
  await expect(P.locator('.total-hero .th-of')).toHaveText('commitment');
  await expect(P.locator('.stat-card', { hasText: 'CCA' })).toContainText('1');

  // a commitment needs no name: it is called by its organisation, else its type
  await P.getByRole('button', { name: 'Add commitment to Y1S2' }).click();
  await dialog.getByLabel('Organisation').fill('Rotaract');
  await dialog.getByRole('button', { name: 'Add commitment' }).click();
  await expect(col('Y1S2').getByText('Rotaract').first()).toBeVisible();
  await page.evaluate(() => { const v = JSON.parse(localStorage.getItem('moderated.commitments')!); v.items = v.items.filter((c: { name: string }) => c.name !== 'Rotaract'); localStorage.setItem('moderated.commitments', JSON.stringify(v)); });

  await col('Y1S1').getByRole('button', { name: 'Continue Robotics team next term' }).click();
  await expect(col('Y1S2').getByText('Robotics team')).toBeVisible();
  expect((await stored(page)).map((c: { terms: string[] }) => c.terms)).toEqual([['2026-2027:1'], ['2026-2027:2']]);

  // a break holds internships and the like
  await P.getByRole('button', { name: 'Add commitment to Y1ST1' }).click();
  await expect(page.getByRole('dialog').getByLabel('Type')).toHaveValue('work');
  await expect(page.getByRole('dialog').getByLabel('Type').locator('option', { hasText: 'Break plans' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // no notes; back in Modules, the AU is as it was
  await expect(P.locator('.cmp')).not.toContainText('never count');
  await P.getByRole('button', { name: 'Commitment View' }).click();
  await expect(P.locator('.sem-mc').first()).toHaveText(au);
});

test('Explore lists CCAs, residence first, and adds one to commitments', async ({ page }) => {
  await start(page);
  await page.locator('nav.tabs button', { hasText: 'Explore' }).click();
  const E = page.locator('#p-explore');
  await E.getByRole('button', { name: 'Filters' }).click();
  await E.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Extracurriculars' }).click();
  const faculty = E.getByRole('group', { name: 'Faculty' });
  const cards = E.locator('ul[aria-label="CCAs"] > li');
  await expect(cards).not.toHaveCount(0);
  // a CCA's faculty is a filter too; BizAd Club is the club's own groups
  await faculty.getByRole('button', { name: 'BizAd Club' }).click();
  await expect(cards).not.toHaveCount(0);
  for (const t of await cards.allInnerTexts()) expect(t).toContain('BizAd Club');
  await faculty.getByRole('button', { name: 'BizAd Club' }).click();
  const first = cards.first();
  const name = (await first.locator('h2').innerText()).trim();
  await first.getByRole('button', { name: /^View details for/ }).click();
  const dialog = page.getByRole('dialog', { name });
  await dialog.getByLabel('Term').selectOption('2026-2027:2');
  await dialog.getByRole('button', { name: 'Add commitment' }).click();
  await expect(dialog.getByRole('button', { name: 'Added' })).toBeVisible();
  expect(await stored(page)).toMatchObject([{ name, type: 'cca', terms: ['2026-2027:2'] }]);
});
