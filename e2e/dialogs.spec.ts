// The add and edit dialogs: edit a mod to Waived and back, add a mod NUSMods doesn't list, the
// first semester's load cap, and Escape closing each dialog. Port of legacy dialogs_fn.py / visual.py.
import { expect, generate, planner, test, waivedCodes, withProfile } from './helpers';

test('add and edit dialogs', async ({ page }) => {
  await withProfile(page, { majorId: 'computer-science' });
  await generate(page);
  const P = planner(page);
  const edit = async (code: string) => { await P.locator(`[data-code="${code}"]`).first().hover(); await P.locator(`[aria-label="Edit ${code}"]`).first().click({ force: true }); };
  const semester = async (to: string) => {
    await page.getByRole('button', { name: 'Semester', exact: true }).click();
    await page.getByRole('option', { name: to, exact: true }).first().click();
    await page.getByRole('button', { name: 'Save' }).click();
  };
  // 1. edit → Waived
  await edit('IS1108');
  await semester('Waived');
  await expect.poll(() => waivedCodes(page)).toContain('IS1108');
  // 2. a custom mod through the shared add dialog
  await P.locator('[aria-label="Add module to Y1S2"]').click();
  await page.getByRole('button', { name: /NUSMods doesn/ }).click();
  await page.getByLabel('Course code', { exact: true }).fill('XX1234');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(P.locator('[data-code="XX1234"]')).not.toHaveCount(0);
  // 3. the first semester's load cap
  await P.locator('[aria-label="Add module to Y1S1"]').click();
  await page.getByRole('button', { name: /NUSMods doesn/ }).click();
  await page.getByLabel('Course code', { exact: true }).fill('YY1234');
  await page.getByLabel('Units (AU)').fill('12');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Y1S1 max is 26 AU.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  // 4. the waived mod back into a semester
  await P.locator('[aria-label="Edit IS1108"]').first().click({ force: true });
  await semester('Y2S1');
  await expect.poll(() => waivedCodes(page)).not.toContain('IS1108');
  await expect(P.locator('[data-code="IS1108"]')).not.toHaveCount(0);
});

test('Escape closes the edit, add-waived and details dialogs; rows and columns layouts', async ({ page }) => {
  await withProfile(page, { majorId: 'computer-science' });
  await generate(page);
  const P = planner(page);
  await P.getByRole('button', { name: /Rows/ }).click();
  await expect(P.locator('[data-code="CS2040S"]').first()).toBeVisible();
  await P.getByRole('button', { name: /Columns/ }).click();
  for (const open of [
    async () => { await P.locator('[data-code="CS2040S"]').first().hover(); await P.locator('[aria-label="Edit CS2040S"]').first().click({ force: true }); },
    async () => { await P.locator('[aria-label="Add waived course"]').click(); },
    async () => { await P.locator('[data-code="CS2040S"]').first().hover(); await P.locator('[aria-label="Details for CS2040S"]').first().click({ force: true }); },
  ]) {
    await page.evaluate(() => window.scrollTo(0, 400));
    await open();
    await expect(page.locator('[role="dialog"]')).toHaveCount(1);
    // the page stays put under the dialog and the tab bar stays at the top
    expect(await page.locator('header.bar').evaluate((b) => b.getBoundingClientRect().top)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  }
});

test('a dialog belongs to its tab: it hides when another tab opens and is there on return', async ({ page }) => {
  await withProfile(page, { majorId: 'computer-science' });
  await generate(page);
  await planner(page).locator('[aria-label="Add module to Y1S2"]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('nav.tabs button', { hasText: 'Grade Predictor' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.locator('nav.tabs button', { hasText: 'Module Planner' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});
