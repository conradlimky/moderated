// Parity with the old single-file build (backup/moderated-nus.html): the same saved data opened in
// both, a screenshot of every tab and dialog from each, side by side with the pixels that differ.
// Run with `PARITY=1 npx playwright test e2e/parity.spec.ts`; the pictures land in parity/.
// Removed in the final cleanup, with backup/.
import { createServer, type Server } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './helpers';
import { appBuild, compare, open, PHONE_STEPS, PROFILE, STEPS, type Build } from './screens';

test.skip(!process.env.PARITY, 'compares against backup/; run with PARITY=1');
test.describe.configure({ mode: 'serial', timeout: 300_000 });

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'parity');

let server: Server, BACKUP = '';
test.beforeAll(async () => {
  const html = readFileSync(join(ROOT, 'backup', 'moderated-nus.html'));
  server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  BACKUP = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  mkdirSync(OUT, { recursive: true });
});
test.afterAll(() => { server?.close(); });

const backupBuild = (page: Page): Build => {
  const planner = page.frameLocator('#p-planner iframe'), grades = page.frameLocator('#p-grades iframe');
  return {
    page, planner, grades, dialogs: planner,
    tab: async (t) => { await page.locator(`[data-tab="${t}"]`).first().click(); await page.waitForTimeout(t === 'home' ? 400 : 1800); },
    scroll: async (y) => {
      for (const f of page.frames()) if (f !== page.mainFrame()) await f.evaluate((v) => window.scrollTo(0, v), y).catch(() => {});
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(400);
    },
  };
};
test('every tab and dialog matches the old build', async ({ browser }, info) => {
  // the data: made in the old build (a sample plan, then the Grade Predictor takes it in)
  const maker = await open(browser, BACKUP + '#home', { 'moderated.profile': JSON.stringify(PROFILE) });
  await maker.locator('button[data-act="generate"]').click();
  await expect.poll(() => maker.frameLocator('#p-planner iframe').locator('[data-code]').count(), { timeout: 20_000 }).toBeGreaterThan(5);
  await maker.waitForTimeout(1200);
  await maker.locator('[data-tab="grades"]').click();
  await maker.waitForTimeout(2500);
  const data = await maker.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => !k.startsWith('moderated.list.')).map((k) => [k, localStorage.getItem(k)!])));
  await maker.context().close();
  writeFileSync(join(OUT, 'data.json'), JSON.stringify(data, null, 1));

  const report: string[] = [];
  for (const [w, h, label] of [[1440, 900, ''], [375, 812, '-phone']] as const) {
    const old = backupBuild(await open(browser, BACKUP + '#home', data, w, h));
    const app = appBuild(await open(browser, (info.project.use.baseURL ?? '') + '/#home', data, w, h));
    await old.page.waitForTimeout(1500); await app.page.waitForTimeout(1500);
    for (const [name, step] of label ? STEPS.filter(([n]) => PHONE_STEPS.includes(n)) : STEPS) {
      const done = await Promise.allSettled([step(old), step(app)]);
      const why = done.map((d, i) => d.status === 'rejected' ? `${i ? 'app' : 'backup'}: ${String(d.reason).split('\n')[0].slice(0, 160)}` : '').filter(Boolean);
      const share = await compare(browser, OUT, name + label, await old.page.screenshot(), await app.page.screenshot());
      report.push(`${(name + label).padEnd(22)} ${(share * 100).toFixed(1).padStart(5)}% of pixels differ${why.length ? '  STEP FAILED ' + why.join(' | ') : ''}`);
    }
    await old.page.context().close(); await app.page.context().close();
  }
  writeFileSync(join(OUT, 'report.txt'), report.join('\n') + '\n');
  console.log(report.join('\n'));
});
