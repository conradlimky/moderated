// The tab bar, addresses, Home's Residence field and Generate Plan in the Planner.
import { DEG, expect, generate, planner, saved, seed, test } from './helpers';

test('tabs in order; older addresses open the tabs that have their pages now', async ({ page }) => {
  await seed(page, {}, '#grades');
  await expect(page).toHaveURL(/#calculator$/);
  await expect(page.locator('nav.tabs button .lg, nav.tabs button:not(:has(.lg))')).toHaveText(['Calculator', 'Planner', 'Timetable', 'Resume', 'Progress', 'Explore']);
  await page.goto('/#visualise');
  await expect(page).toHaveURL(/#progress$/);
  await expect(page.locator('#p-progress .sticky-note')).toBeVisible();
});

test('Residence: colleges, halls and houses in three groups; a hall or house is saved apart from the college', async ({ page }) => {
  await seed(page, { 'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', college: 'NUS College', matric: '2025-2026', minorIds: [], pathways: [] } });
  const res = page.getByLabel('Residence');
  await expect(res).toHaveValue('NUS College');
  await expect(res.locator('optgroup')).toHaveCount(3);
  await expect(res.locator('optgroup[label="Houses"] option')).toHaveText(['Helix House', 'LightHouse', 'Pioneer House', 'Valour House']);
  await expect(res.locator('optgroup[label="Halls"] option')).toHaveText(['Eusoff Hall', 'Kent Ridge Hall', 'King Edward VII Hall', 'Raffles Hall', 'Sheares Hall', 'Temasek Hall']);
  await res.selectOption({ label: 'Sheares Hall' });
  let p = JSON.parse((await saved(page))['moderated.profile']);
  expect([p.hall, p.college]).toEqual(['sheares', null]);
  await page.reload();
  await expect(res).toHaveValue('hall:sheares');
  await res.selectOption({ label: 'Valour House' });
  p = JSON.parse((await saved(page))['moderated.profile']);
  expect([p.hall, p.college]).toEqual(['valour-house', null]);
  await res.selectOption({ label: 'Tembusu College' });
  p = JSON.parse((await saved(page))['moderated.profile']);
  expect([p.hall, p.college]).toEqual([null, 'Tembusu College']);
});

test('Generate Plan is in the Planner: disabled with its reason until Home has a degree', async ({ page }) => {
  await seed(page, {}, '#planner');
  await expect(planner(page).getByRole('button', { name: 'Generate Plan' })).toBeDisabled();
  await expect(planner(page).locator('.ui-gen-main')).toHaveAttribute('title', 'Enter your degree on Home first');
  await expect(page.locator('#p-home').getByRole('button', { name: /Generate/ })).toHaveCount(0);
  await page.locator('header.bar button.wordmark').click();
  await page.locator('#h-deg').fill(DEG['computer-science']);
  await page.locator('#h-deg').press('Escape');
  await generate(page);
  // a second press replaces the plan at once, no prompt; the same plan again adds no step to undo, so one
  // Undo goes back to the empty plan, and then Undo goes
  const undo = planner(page).getByRole('group', { name: 'Generate Plan' }).getByRole('button', { name: 'Undo' });
  await planner(page).getByRole('button', { name: 'Generate Plan' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await undo.click();
  await expect(undo).toHaveCount(0);
  await expect(planner(page).locator('[data-code]')).toHaveCount(0);
});
