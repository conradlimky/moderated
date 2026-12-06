// Pictures of every tab and dialog of the app, for before-and-after checks of a change:
//   SHOTS=before npx playwright test e2e/screens.spec.ts      (then make the change)
//   SHOTS=after BASE=before npx playwright test e2e/screens.spec.ts
// The pictures land in shots/<SHOTS>/; with BASE, each screen is compared with shots/<BASE>/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from './helpers';
import { appBuild, compare, open, PHONE_STEPS, PROFILE, STEPS } from './screens';

const SHOTS = process.env.SHOTS, BASE = process.env.BASE;
test.skip(!SHOTS, 'takes pictures; run with SHOTS=<name>');
test.describe.configure({ timeout: 300_000 });

test('pictures of every tab and dialog', async ({ browser, page }, info) => {
  const out = join(import.meta.dirname, '..', 'shots', SHOTS!);
  mkdirSync(out, { recursive: true });
  // the data: a sample plan made here, the Grade Predictor having taken it in
  const url = (info.project.use.baseURL ?? '') + '/#home';
  await page.goto(url);
  await page.evaluate((p) => { localStorage.clear(); localStorage.setItem('moderated.profile', JSON.stringify(p)); }, PROFILE);
  await page.reload();
  await page.getByRole('button', { name: 'Generate sample plan' }).click();
  await page.waitForTimeout(2500);
  await page.locator('nav.tabs button', { hasText: 'Grade Predictor' }).click();
  await page.waitForTimeout(2000);
  const fixed = join(import.meta.dirname, '..', 'shots', 'data.json');
  if (!existsSync(fixed)) writeFileSync(fixed, JSON.stringify(await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)!]))), null, 1));
  const data = JSON.parse(readFileSync(fixed, 'utf8')) as Record<string, string>;
  const report: string[] = [];
  for (const [w, h, label] of [[1440, 900, ''], [375, 812, '-phone']] as const) {
    const app = appBuild(await open(browser, url, data, w, h));
    await app.page.waitForTimeout(1500);
    for (const [name, step] of label ? STEPS.filter(([n]) => PHONE_STEPS.includes(n)) : STEPS) {
      const failed = await step(app).then(() => '', (e) => String(e).split('\n')[0].slice(0, 160));
      const shot = await app.page.screenshot();
      writeFileSync(join(out, `${name}${label}.png`), shot);
      const before = BASE && join(import.meta.dirname, '..', 'shots', BASE, `${name}${label}.png`);
      const share = before && existsSync(before) ? await compare(browser, out, name + label, readFileSync(before), shot, [BASE!, SHOTS!]) : null;
      report.push(`${(name + label).padEnd(22)} ${share === null ? '' : `${(share * 100).toFixed(1).padStart(5)}% differ`}${failed ? '  STEP FAILED ' + failed : ''}`);
    }
    await app.page.context().close();
  }
  writeFileSync(join(out, 'report.txt'), report.join('\n') + '\n');
  console.log(report.join('\n'));
});
