// Progress: spider, river and network in that order; the river's Semester / Discipline toggle.
// Port of legacy progress.py.
import { expect, generate, tab, test, withProfile } from './helpers';

test('Progress shows the three views and the river toggle works', async ({ page }) => {
  await withProfile(page, { majorId: 'computer-science' });
  await generate(page);
  await tab(page, 'Progress');
  const P = page.locator('#p-progress');
  const sem = P.getByRole('button', { name: 'Semester', exact: true }).first(), disc = P.getByRole('button', { name: 'Discipline', exact: true });
  await expect(sem).toHaveAttribute('aria-pressed', 'true');
  await expect(disc).toHaveAttribute('aria-pressed', 'false');
  await disc.click();
  await expect(disc).toHaveAttribute('aria-pressed', 'true');
  await expect(sem).toHaveAttribute('aria-pressed', 'false');
  // the toggle sits at the bottom right of the river's own box
  const geo = await disc.evaluate((b) => { const box = b.closest('.rounded-3xl')!.getBoundingClientRect(), q = b.getBoundingClientRect(); return { right: box.right - q.right, bottom: box.bottom - q.bottom }; });
  expect(geo.right).toBeLessThan(40);
  expect(geo.bottom).toBeLessThan(40);
  // spider → river → network (the network is drawn on a canvas)
  const tops = await P.evaluate((root) => {
    const big = (e: Element) => e.getBoundingClientRect().height > 150;
    return {
      svgs: [...root.querySelectorAll('svg')].filter(big).map((e) => e.getBoundingClientRect().top),
      canvas: [...root.querySelectorAll('canvas')].filter(big).map((e) => e.getBoundingClientRect().top),
    };
  });
  expect(tops.svgs.length).toBeGreaterThanOrEqual(2);
  expect(tops.canvas.length).toBeGreaterThanOrEqual(1);
  expect(tops.svgs[0]).toBeLessThan(tops.svgs[1]);
  expect(tops.svgs[1]).toBeLessThan(tops.canvas[0]);
});
