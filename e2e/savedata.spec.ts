// Saved data travels: a save link and a save file copy everything to another device, the planner's
// share link (#i=) opens on load and when pasted into an open tab, and bridging waivers survive
// opening the site straight at the planner.
import { expect, generate, planShown, planner, saved, tab, test, waivedCodes, withProfile } from './helpers';
import { encodeCompactPlan } from '../shared/share';

/** Every saved key a save link carries (cached NUSMods lists are left out). */
const carried = (s: Record<string, string>) => Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith('moderated.list.')).sort());

const setUp = async (page: import('@playwright/test').Page) => {
  await withProfile(page, { majorId: 'computer-science', name: 'Tester', minorIds: ['statistics'] });
  await generate(page);
  await tab(page, 'Calculator');
  await expect.poll(async () => (await saved(page))['moderated.v1']).toBeTruthy();
  await tab(page, 'Home');
  await page.waitForTimeout(500);
};

test('a backup link copies everything to another device, once asked', async ({ page, browser }, info) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await setUp(page);
  await page.locator('button.bc').click();
  await expect(page.locator('.bc-links .bc-cap.done')).toHaveAttribute('data-tip', 'Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#preset=[zj]/);
  const before = carried(await saved(page));
  const other = await (await browser.newContext({ baseURL: info.project.use.baseURL })).newPage();
  await other.goto(link.replace(/^https?:\/\/[^/]+/, ''));
  // opening a link always asks, even on a blank device
  await other.getByRole('button', { name: 'Load entire plan' }).click();
  await expect.poll(async () => carried(await saved(other))['moderated.profile']).toBe(before['moderated.profile']);
  const after = carried(await saved(other));
  for (const k of Object.keys(before)) expect(after[k], k).toBe(before[k]);
  await other.close();
});

test('a save file round-trips; a file that isn\'t one is refused', async ({ page, browser }, info) => {
  await setUp(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download save file' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^moderated-save-\d{4}-\d{2}-\d{2}\.json$/);
  const file = info.outputPath('save.json');
  await download.saveAs(file);
  const before = carried(await saved(page));
  const other = await (await browser.newContext({ baseURL: info.project.use.baseURL })).newPage();
  await other.goto('/#home');
  await other.locator('.bc-links input[type="file"]').setInputFiles({ name: 'nope.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(other.getByRole('alert')).toHaveText('nope.json isn\'t a Moderated save file.');
  await other.locator('.bc-links input[type="file"]').setInputFiles(file);
  await other.getByRole('button', { name: 'Load entire plan' }).click();
  await expect.poll(async () => carried(await saved(other))['moderated.profile']).toBe(before['moderated.profile']);
  const after = carried(await saved(other));
  for (const k of Object.keys(before)) expect(after[k], k).toBe(before[k]);
  await other.close();
});

const shareHash = () => '#planner&i=' + encodeCompactPlan({
  profile: { name: 'Friend', matricNumber: '', year: 'Year 1' },
  plan: { majorId: 'computer-science', semesters: [{ year: 1, sem: 1, modules: [{ code: 'CS1231S', name: 'Discrete Structures', mcs: 4, categoryId: 'cs-foundation' }] }], waivedModules: [] },
});

test('a planner share link (#i=) opens on load and when pasted into an open tab', async ({ page }) => {
  await withProfile(page, { majorId: 'computer-science' });
  await page.goto('/' + shareHash());
  await page.getByRole('button', { name: 'Import plan' }).click();
  await expect(planner(page).locator('[data-code="CS1231S"]').first()).toBeVisible();
  expect(await page.evaluate(() => location.hash)).not.toContain('i=');
  // pasted into the open tab
  await tab(page, 'Home');
  await generate(page);
  await page.evaluate((h) => { location.hash = h; }, shareHash());
  await page.getByRole('button', { name: 'Import plan' }).click();
  await expect.poll(async () => (await planner(page).locator('[data-code]').count())).toBeLessThan(5);
});

test('bridging waivers survive opening the site at the planner', async ({ page }) => {
  await withProfile(page, { majorId: 'physics' });
  await generate(page);
  await page.waitForTimeout(800);
  const w = (await waivedCodes(page)).sort();
  expect(w.length).toBeGreaterThan(0);
  await page.goto('/#planner');
  await page.reload();
  await planShown(page);
  await page.waitForTimeout(1200);
  expect((await waivedCodes(page)).sort()).toEqual(w);
});
