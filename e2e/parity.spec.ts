// Parity with the old single-file build (backup/moderated-nus.html): the same saved data opened in
// both, a screenshot of every tab and dialog from each, side by side with the pixels that differ.
// Run with `PARITY=1 npx playwright test e2e/parity.spec.ts`; the pictures land in parity/.
// Removed in the final cleanup, with backup/.
import { createServer, type Server } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, FrameLocator, Locator, Page } from '@playwright/test';
import { DEG, expect, test } from './helpers';

test.skip(!process.env.PARITY, 'compares against backup/; run with PARITY=1');
test.describe.configure({ mode: 'serial', timeout: 300_000 });

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'parity');
const ML = Object.entries(JSON.parse(readFileSync(join(ROOT, 'shared', 'data', 'courses.json'), 'utf8')) as Record<string, { name: string }>)
  .map(([moduleCode, c]) => ({ moduleCode, title: c.name, semesters: [1, 2] }));

let server: Server, BACKUP = '';
test.beforeAll(async () => {
  const html = readFileSync(join(ROOT, 'backup', 'moderated-nus.html'));
  server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  BACKUP = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  mkdirSync(OUT, { recursive: true });
});
test.afterAll(() => { server?.close(); });

const PROFILE = { v: 1, name: 'Tan Ah Kow', matricNo: 'A0123456X', matric: '2025-2026', degree: DEG['computer-science'], degreeLabel: DEG['computer-science'],
  majorId: 'computer-science', college: 'NUS College', minorIds: ['statistics'], pathways: ['noc'], admission: 0 };

/** A page of either build, NUSMods answered from the local list and fonts blocked (as in every check). */
const open = async (browser: Browser, url: string, data: Record<string, string> | null, width = 1440, height = 900) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.route((u) => u.hostname.includes('nusmods') || u.hostname.includes('fonts.g'), (r) =>
    r.request().url().includes('moduleList') ? r.fulfill({ json: ML, headers: { 'access-control-allow-origin': '*' } }) : r.abort());
  if (data) await ctx.addInitScript((d) => {
    if (sessionStorage.getItem('parity.seeded') || window !== window.top) return;
    localStorage.clear();
    for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v);
    sessionStorage.setItem('parity.seeded', '1');
  }, data);
  const page = await ctx.newPage();
  page.on('dialog', (d) => void d.accept());
  await page.goto(url);
  return page;
};

/** The same steps in either build: where each tab's content lives, and how to reach it. */
interface Build { page: Page; planner: Locator | FrameLocator; dialogs: Locator | FrameLocator; grades: Locator | FrameLocator; tab: (t: string) => Promise<void>; scroll: (y: number) => Promise<void> }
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
const appBuild = (page: Page): Build => ({
  page, planner: page.locator('#p-planner'), grades: page.locator('#p-grades'), dialogs: page.locator('body'),
  tab: async (t) => {
    if (t === 'home') await page.locator('header.bar button.wordmark').click();
    else await page.locator('nav.tabs button', { hasText: { grades: 'Grade Predictor', planner: 'Module Planner', progress: 'Progress', explore: 'Explore' }[t]! }).click();
    await page.waitForTimeout(t === 'home' ? 400 : 1800);
  },
  scroll: async (y) => { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(400); },
});

/** Every tab and dialog, in order; each step leaves the page as the next one expects. */
const STEPS: [string, (b: Build) => Promise<void>][] = [
  ['home', async (b) => { await b.tab('home'); }],
  ['grades', async (b) => { await b.tab('grades'); }],
  ['grades-add', async (b) => { await b.grades.getByRole('button', { name: '+ Add module' }).click(); await b.page.waitForTimeout(300); }],
  ['grades-custom', async (b) => { await b.grades.getByRole('button', { name: 'Custom' }).click(); await b.page.waitForTimeout(300); }],
  ['grades-edit', async (b) => { await b.grades.getByRole('button', { name: 'Cancel' }).click(); await b.grades.locator('.mod .ed').first().click(); await b.page.waitForTimeout(300); }],
  ['grades-su', async (b) => { await b.grades.locator('.medit .btn.ghost').first().click(); await b.scroll(700); }],
  ['grades-mod', async (b) => { await b.scroll(0); await b.grades.locator('.mod .tt').first().click(); await b.page.waitForTimeout(600); }],
  ['grades-mod-lower', async (b) => { await b.scroll(600); }],
  ['planner', async (b) => { await b.scroll(0); await b.tab('planner'); }],
  ['planner-lower', async (b) => { await b.scroll(900); }],
  ['planner-rows', async (b) => { await b.scroll(0); await b.planner.getByRole('button', { name: /Rows/ }).first().click(); await b.page.waitForTimeout(500); }],
  ['dialog-edit', async (b) => {
    await b.planner.getByRole('button', { name: /Columns/ }).first().click();
    await b.planner.locator('[data-code="CS2040S"]').first().hover();
    await b.planner.locator('[aria-label="Edit CS2040S"]').first().click({ force: true }); await b.page.waitForTimeout(400);
  }],
  ['dialog-add', async (b) => { await b.page.keyboard.press('Escape'); await b.planner.locator('[aria-label="Add module to Y1S2"]').click(); await b.page.waitForTimeout(400); }],
  ['dialog-add-custom', async (b) => { await b.dialogs.getByRole('button', { name: /NUSMods doesn/ }).click(); await b.page.waitForTimeout(300); }],
  ['dialog-add-waived', async (b) => { await b.page.keyboard.press('Escape'); await b.planner.locator('[aria-label="Add waived course"]').click(); await b.page.waitForTimeout(400); }],
  ['dialog-details', async (b) => {
    await b.page.keyboard.press('Escape');
    await b.planner.locator('[data-code="CS2040S"]').first().hover();
    await b.planner.locator('[aria-label="Details for CS2040S"]').first().click({ force: true }); await b.page.waitForTimeout(700);
  }],
  ['progress', async (b) => { await b.page.keyboard.press('Escape'); await b.tab('progress'); await b.page.waitForTimeout(1500); }],
  ['progress-river', async (b) => { await b.scroll(800); }],
  ['progress-network', async (b) => { await b.scroll(1700); await b.page.waitForTimeout(1500); }],
  ['explore', async (b) => { await b.scroll(0); await b.tab('explore'); }],
  ['explore-pathways', async (b) => { await b.planner.getByRole('button', { name: /Global pathways/ }).click(); await b.page.waitForTimeout(400); }],
  ['explore-detail', async (b) => { await b.planner.getByRole('button', { name: /^View details for/ }).first().click(); await b.page.waitForTimeout(500); }],
];

/** Both pictures side by side and the share of pixels that differ (a channel off by more than 24). */
const compare = async (browser: Browser, name: string, a: Buffer, b: Buffer) => {
  writeFileSync(join(OUT, `${name}.backup.png`), a);
  writeFileSync(join(OUT, `${name}.app.png`), b);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const r = await page.evaluate(async ([x, y]) => {
    const img = (s: string) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
    const [p, q] = await Promise.all([img(x), img(y)]);
    const w = Math.max(p.width, q.width), h = Math.max(p.height, q.height);
    const read = (i: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(i, 0, 0); return g.getImageData(0, 0, w, h); };
    const d1 = read(p), d2 = read(q);
    const out = document.createElement('canvas'); out.width = w * 3; out.height = h;
    const g = out.getContext('2d')!;
    g.drawImage(p, 0, 0); g.drawImage(q, w, 0);
    const diff = g.createImageData(w, h);
    let n = 0;
    for (let i = 0; i < d1.data.length; i += 4) {
      const off = Math.abs(d1.data[i] - d2.data[i]) > 24 || Math.abs(d1.data[i + 1] - d2.data[i + 1]) > 24 || Math.abs(d1.data[i + 2] - d2.data[i + 2]) > 24;
      if (off) n++;
      diff.data[i] = off ? 230 : d1.data[i] * 0.25 + 190; diff.data[i + 1] = off ? 30 : d1.data[i + 1] * 0.25 + 190; diff.data[i + 2] = off ? 60 : d1.data[i + 2] * 0.25 + 190; diff.data[i + 3] = 255;
    }
    g.putImageData(diff, w * 2, 0);
    return { share: n / (w * h), png: out.toDataURL('image/png').split(',')[1] };
  }, [a.toString('base64'), b.toString('base64')]);
  writeFileSync(join(OUT, `${name}.compare.png`), Buffer.from(r.png, 'base64'));
  await ctx.close();
  return r.share;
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
    for (const [name, step] of label ? STEPS.filter(([n]) => ['home', 'grades', 'planner', 'progress', 'explore'].includes(n)) : STEPS) {
      const done = await Promise.allSettled([step(old), step(app)]);
      const why = done.map((d, i) => d.status === 'rejected' ? `${i ? 'app' : 'backup'}: ${String(d.reason).split('\n')[0].slice(0, 160)}` : '').filter(Boolean);
      const share = await compare(browser, name + label, await old.page.screenshot(), await app.page.screenshot());
      report.push(`${(name + label).padEnd(22)} ${(share * 100).toFixed(1).padStart(5)}% of pixels differ${why.length ? '  STEP FAILED ' + why.join(' | ') : ''}`);
    }
    await old.page.context().close(); await app.page.context().close();
  }
  writeFileSync(join(OUT, 'report.txt'), report.join('\n') + '\n');
  console.log(report.join('\n'));
});
