// Two links from Home's barcode: a backup (everything) and a share link (no matric number, grades or
// journal). Opening any link asks: load all of it (backups only), load the academic plan, overlay it,
// or keep yours. Overlays show faintly in the Planner and the Timetable and are managed on Home.
import type { Browser, Page } from '@playwright/test';
import { DEG, expect, saved, seed, tab, test } from './helpers';

const FRIEND = {
  'moderated.profile': { v: 1, name: 'Alex Tan', matricNo: 'A0123456X', matric: '2025-2026', degree: DEG['computer-science'], majorId: 'computer-science', minorIds: [], pathways: [] },
  'moderated.modules': {
    CS2040S: { code: 'CS2040S', title: 'Data Structures and Algorithms', units: 4, year: 2, sem: 1 },
    MA2001: { code: 'MA2001', title: 'Linear Algebra I', units: 4, year: 2, sem: 1 },
  },
  'moderated.commitments': { v: 1, items: [{ id: 'b1', name: 'Band practice', type: 'cca', terms: ['2026-2027:1'], entries: [{ id: 'e1', kind: 'weekly', day: 2, start: 1080, end: 1260, repeat: { mode: 'teaching' } }] }] },
  'moderated.journal': { v: 1, terms: { '2026-2027:1': { goals: [{ id: 'g', text: 'secret goal', status: 'open' }], entries: [] } } },
  'moderated.v1': { mods: [] },
};
const ME = {
  'moderated.profile': { v: 1, name: 'Sam Lee', matricNo: 'A0999999Z', matric: '2025-2026', degree: DEG['computer-science'], majorId: 'computer-science', hall: 'eusoff', minorIds: [], pathways: [] },
  'moderated.modules': { CS2040S: { code: 'CS2040S', title: 'Data Structures and Algorithms', units: 4, year: 2, sem: 1 } },
  'moderated.timetable': { view: '2-1', terms: {} },
  'moderated.journal': { v: 1, terms: {} },
};

const linkFrom = async (browser: Browser, baseURL: string, kind: 'Backup' | 'Share') => {
  const ctx = await browser.newContext({ baseURL });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  await seed(page, FRIEND);
  await page.getByRole('button', { name: kind, exact: true }).click();
  await expect(page.locator('.bc-links .bc-cap.done')).toHaveAttribute('data-tip', 'Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await ctx.close();
  return link.replace(/^https?:\/\/[^/]+/, '');
};
const open = async (page: Page, link: string) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await page.route(/api\.nusmods\.com/, (r) => r.abort());
  await seed(page, ME);
  await page.goto(link);
};

test('a share link leaves out private data and offers only the academic plan or an overlay', async ({ page, browser }, info) => {
  const link = await linkFrom(browser, info.project.use.baseURL!, 'Share');
  await open(page, link);
  const prompt = page.getByRole('alert').filter({ hasText: 'share link' });
  await expect(prompt).toContainText("Alex Tan's plan");
  await expect(prompt.getByRole('button', { name: 'Load entire plan' })).toHaveCount(0);
  await expect(prompt).toContainText('Replaces your plan (1 module) and waivers');
  await prompt.getByRole('button', { name: 'Load academic plan' }).click();
  await expect.poll(async () => JSON.parse((await saved(page))['moderated.modules'] ?? '{}').MA2001?.code).toBe('MA2001');
  const after = await saved(page);
  const profile = JSON.parse(after['moderated.profile']);
  expect(profile).toMatchObject({ name: 'Sam Lee', matricNo: 'A0999999Z', hall: 'eusoff' });
  expect(after['moderated.journal']).toBe(JSON.stringify(ME['moderated.journal']));
  expect(JSON.stringify(after)).not.toContain('A0123456X');
  expect(JSON.stringify(after)).not.toContain('secret goal');
  expect(after['moderated.commitments']).toBeUndefined();
});

test('an overlay shows faintly in the Planner and the Timetable, with free hours, and is managed on Home', async ({ page, browser }, info) => {
  const link = await linkFrom(browser, info.project.use.baseURL!, 'Backup');
  await open(page, link);
  const before = await saved(page);
  await page.getByRole('button', { name: 'Overlay plan' }).click();
  await expect(page.getByRole('status')).toContainText('Alex Tan is added as an overlay');
  const now = await saved(page);
  for (const k of Object.keys(before)) expect(now[k], k).toBe(before[k]); // nothing of mine changed

  await tab(page, 'Planner');
  const ov = page.locator('.plan-ov').first();
  await expect(ov).toContainText('Alex Tan');
  await expect(ov.locator('li.shared')).toHaveText('CS2040S · shared');
  await expect(ov.locator('li:not(.shared)')).toHaveText('MA2001');

  await tab(page, 'Timetable');
  const T = page.locator('#p-timetable');
  await expect(T.getByRole('group', { name: 'Overlays' })).toBeVisible();
  await expect(T.locator('.tt-ov.cm')).toHaveCount(1);
  await expect(T.locator('.tt-ov.cm')).toContainText('Alex Tan');
  const free = T.getByLabel('Free for everyone');
  await expect(free).toContainText('Wednesday 08:00–18:00');
  await expect(free).toContainText('Monday 08:00–22:00');
  // overlays are never counted as clashes
  await expect(T.locator('.tt-lesson.clash')).toHaveCount(0);
  await T.getByRole('group', { name: 'Overlays' }).getByRole('button', { name: 'Alex Tan' }).click();
  await expect(T.locator('.tt-ov')).toHaveCount(0);

  // a newer link from the same person refreshes the overlay instead of adding another
  await page.goto(link);
  await page.getByRole('button', { name: 'Overlay plan' }).click();
  await expect(page.getByRole('status')).toContainText("Alex Tan's overlay is updated");
  const list = page.getByRole('region', { name: 'Overlays' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list.getByLabel('Name of overlay Alex Tan').fill('Alex (band)');
  await expect.poll(async () => JSON.parse((await saved(page))['moderated.overlays']).items[0].name).toBe('Alex (band)');
  await list.getByRole('button', { name: 'Delete overlay Alex (band)' }).click();
  await expect.poll(async () => JSON.parse((await saved(page))['moderated.overlays']).items).toEqual([]);
});
