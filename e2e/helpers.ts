import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';

const DATA = join(import.meta.dirname, '..', 'shared', 'data');
/** Degree id → the label Home shows. */
export const DEG: Record<string, string> = Object.fromEntries(readdirSync(join(DATA, 'degrees')).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(DATA, 'degrees', f), 'utf8'))).map((d) => [d.id, d.label]));
/** NUSMods' mod list, as the tests answer it (from courses.json); other NUSMods requests fail, as offline. */
const ML = Object.entries(JSON.parse(readFileSync(join(DATA, 'courses.json'), 'utf8')) as Record<string, { name: string }>)
  .map(([moduleCode, c]) => ({ moduleCode, title: c.name, semesters: [1, 2] }));

/** A page with NUSMods answered from the local list, fonts blocked, confirm() accepted and every
 * page error collected: a test fails if the app threw. */
export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page, context }, use) => {
    await context.route((u) => u.hostname.includes('nusmods') || u.hostname.includes('fonts.g'), (r) =>
      r.request().url().includes('moduleList') ? r.fulfill({ json: ML, headers: { 'access-control-allow-origin': '*' } }) : r.abort());
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
    page.on('dialog', (d) => void d.accept());
    await use(errors);
    expect(errors, 'errors the page threw').toEqual([]);
  }, { auto: true }],
});
export { expect };

export interface Profile { majorId: string; college?: string | null; second?: string | null; noc?: boolean; [k: string]: unknown }
export const profileFor = ({ majorId, college = null, second = null, noc = false, ...more }: Profile) => ({
  v: 1, degree: DEG[majorId], degreeLabel: DEG[majorId], majorId, college, matric: '2025-2026', minorIds: [],
  pathways: noc ? ['noc'] : [], ...(second ? { secondDegree: DEG[second], doubleDegreeId: second } : {}), ...more,
});

/** Starts from nothing saved but this Home profile. */
export const withProfile = async (page: Page, p: Profile) => {
  await page.goto('/#home');
  await page.evaluate((prof) => { localStorage.clear(); localStorage.setItem('moderated.profile', JSON.stringify(prof)); }, profileFor(p));
  await page.reload();
};

export const planner = (page: Page) => page.locator('#p-planner');
/** Waits until the planner shows a plan. */
export const planShown = async (page: Page) => expect.poll(() => planner(page).locator('[data-code]').count(), { timeout: 15_000 }).toBeGreaterThan(5);
/** Generate Plan in the Planner's header (confirming the replace prompt when there is a plan). */
export const generate = async (page: Page) => {
  await page.locator('nav.tabs button', { hasText: 'Planner' }).click();
  await planner(page).getByRole('button', { name: 'Generate Plan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Generate Plan' }).click({ timeout: 1500 }).catch(() => {});
  await planShown(page);
};
export const tab = async (page: Page, name: 'Home' | 'Calculator' | 'Planner' | 'Timetable' | 'Resume' | 'Progress' | 'Explore') => {
  if (name === 'Home') await page.locator('header.bar button.wordmark').click();
  else await page.locator('nav.tabs button', { hasText: name }).click();
};
export const codes = async (page: Page) =>
  [...new Set(await planner(page).locator('[data-code]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.code!)))].sort();
export const removeMod = async (page: Page, code: string) => {
  for (let i = 0; i < 4; i++) {
    const mod = planner(page).locator(`[data-code="${code}"]`);
    if (!(await mod.count())) return;
    await mod.first().hover();
    await planner(page).locator(`[aria-label="Remove ${code}"]`).first().click({ force: true });
    await page.waitForTimeout(150);
  }
};
export const waivedCodes = async (page: Page) =>
  (await planner(page).locator('[aria-label^="Remove waived "]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!))).map((l) => l.split(' ').pop()!);
/** Every saved key and value. */
export const saved = (page: Page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)!])));

/** Makes the browser's storage unreadable, as private windows and strict privacy settings do:
 * the app then keeps its data in memory. */
export const BLOCK = `(() => { try { Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } }); } catch (e) {} })()`;

/** Enters a profile through Home's own fields (for when storage can't be written from outside). */
export const typeProfile = async (page: Page, majorId: string, college: string | null = null) => {
  await page.goto('/#home');
  await page.locator('#h-deg').fill(DEG[majorId]);
  await page.locator('#h-deg').press('Escape');
  if (college) await page.locator('#h-col').selectOption({ label: college });
};

/** Leaves the planner for a tab and comes back. */
export const roundTrip = async (page: Page, via: 'Home' | 'Calculator' | 'Explore' | 'Progress') => {
  await tab(page, via);
  await page.waitForTimeout(via === 'Calculator' ? 1200 : 400);
  await tab(page, 'Planner');
  await planShown(page);
  await page.waitForTimeout(400);
};

/** Opens the app at `hash` with exactly these saved keys, written before any of the app's code runs
 * (written into a running app, the app's own saves could land after them). */
export const seed = async (page: Page, data: Record<string, unknown>, hash = '#home') => {
  await page.addInitScript((d) => {
    if (sessionStorage.getItem('e2e.seeded')) return;
    localStorage.clear();
    for (const [k, v] of Object.entries(d)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    sessionStorage.setItem('e2e.seeded', '1');
  }, data);
  await page.goto(`/${hash}`);
};
