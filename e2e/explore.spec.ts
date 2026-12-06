// Explore: every programme type lists its programmes A to Z; the Global pathways cards open their
// details, and the NOC card has no waiver line. Port of legacy explore.py / pathways.py / progress.py.
import { expect, test } from './helpers';

test('every programme type is sorted A to Z', async ({ page }) => {
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  const kinds = P.locator('[role="group"][aria-label="Programme type"] button');
  await expect(kinds.first()).toBeVisible();
  const n = await kinds.count();
  expect(n).toBeGreaterThan(1);
  for (let i = 0; i < n; i++) {
    await kinds.nth(i).click();
    await expect(kinds.nth(i)).toHaveAttribute('aria-pressed', 'true');
    const items = await P.locator('ul[role="list"] > li').evaluateAll((els) => els.map((e) => [+getComputedStyle(e).order,
      ((e.querySelector('h3,h2,[class*=font-semibold]') ?? e) as HTMLElement).innerText.split('\n')[0]] as [number, string]));
    const titles = items.some(([o]) => o) ? [...items].sort((a, b) => a[0] - b[0]).map(([, t]) => t) : items.map(([, t]) => t);
    expect(titles.length, await kinds.nth(i).innerText()).toBeGreaterThan(0);
    expect(titles, await kinds.nth(i).innerText()).toEqual([...titles].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0)));
  }
});

test('Global pathways: details open and close; the NOC card has no waiver line', async ({ page }) => {
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  await P.getByRole('button', { name: /Global pathways/ }).click();
  const cards = P.locator('ul[role="list"] > li');
  await expect(cards).not.toHaveCount(0);
  const titles = await cards.allInnerTexts();
  for (const t of ['NOC', 'GEx', 'SEP', 'SIIP', 'IEx']) expect(titles.join('\n'), t).toContain(t);
  await expect(cards.filter({ hasText: 'NUS Overseas Colleges' }).getByText('Waives')).toHaveCount(0);
  await P.getByRole('button', { name: /^View details for/ }).first().click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
});
