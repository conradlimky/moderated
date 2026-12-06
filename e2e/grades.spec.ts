// The Grade Predictor: add a mod from NUSMods search and a custom one, drag a mod to another term,
// and the mods reach the Module Planner (and the planner's reach the Grade Predictor).
import { expect, generate, planner, saved, tab, test, withProfile } from './helpers';

test('add, drag between terms, and sync with the planner', async ({ page }) => {
  await withProfile(page, { majorId: 'computer-science' });
  await tab(page, 'Grade Predictor');
  const G = page.locator('#p-grades');
  // the term the board opens on, and an empty one to drag into
  await G.locator('.ui-seg button', { hasText: 'ST1' }).click();
  await expect(G.locator('.ui-empty')).toBeVisible();
  await G.locator('.ui-seg button', { hasText: 'Sem 1' }).click();
  // NUSMods search, then a custom mod
  await G.getByRole('button', { name: '+ Add module' }).click();
  await G.locator('#q').fill('CS2030S');
  await expect(G.locator('#ac li').first()).toContainText('CS2030S');
  await G.locator('#q').press('Enter');
  await expect(G.locator('.mod .code', { hasText: 'CS2030S' })).toBeVisible();
  await G.getByRole('button', { name: '+ Add module' }).click();
  await G.getByRole('button', { name: 'Custom' }).click();
  await G.locator('#c_code').fill('XX9999');
  await G.locator('#c_title').fill('My own mod');
  await G.locator('#c_units').fill('2');
  await G.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(G.locator('.mod .code', { hasText: 'XX9999' })).toBeVisible();
  await expect(G.locator('.mod', { hasText: 'XX9999' })).toContainText('2 units');
  // both are in the shared ledger
  await expect.poll(async () => Object.keys(JSON.parse((await saved(page))['moderated.modules'] ?? '{}')).sort()).toEqual(['CS2030S', 'XX9999']);
  // drag CS2030S onto the ST1 tab
  const row = G.locator('.mod', { hasText: 'CS2030S' }), st1 = G.locator('.ui-seg button', { hasText: 'ST1' });
  const a = (await row.locator('.code').boundingBox())!, b = (await st1.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 20, a.y + 10, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(G.locator('.ui-seg button.on')).toHaveText('ST1');
  await expect(G.locator('.mod .code', { hasText: 'CS2030S' })).toBeVisible();
  const grades = JSON.parse((await saved(page))['moderated.v1'] ?? 'null');
  expect(grades?.mods?.find((m: { code: string }) => m.code === 'CS2030S')?.sem).toBe(3);
  // the planner shows both; then the planner's sample plan reaches the Grade Predictor
  await tab(page, 'Module Planner');
  await expect(planner(page).locator('[data-code="CS2030S"]').first()).toBeVisible();
  await expect(planner(page).locator('[data-code="XX9999"]').first()).toBeVisible();
  await tab(page, 'Home');
  await generate(page);
  await tab(page, 'Grade Predictor');
  await expect.poll(() => G.locator('.aytabs button.has').count()).toBeGreaterThan(0);
  await expect.poll(async () => (JSON.parse((await saved(page))['moderated.v1']).mods as unknown[]).length).toBeGreaterThan(10);
});
