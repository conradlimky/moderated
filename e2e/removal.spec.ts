// A removed mod stays removed: after other tabs, a Home edit and a reload, with the browser's
// storage and with storage blocked (the in-memory fallback). Port of legacy removal.py / removal2.py.
import { BLOCK, codes, expect, generate, planShown, removeMod, roundTrip, tab, test, typeProfile, waivedCodes, withProfile } from './helpers';

const NUSC = 'NUS College';
const CASES: [string, string | null, string[]][] = [
  ['computer-science', null, ['CS2040S']],
  ['data-science-economics', NUSC, ['NEP2001A', 'CS1010S']],
  ['business-administration', NUSC, []],
];

for (const blocked of [false, true]) for (const [majorId, college, pick] of CASES) {
  test(`removal is final${blocked ? ' (storage blocked)' : ''}: ${majorId}${college ? ` | ${college}` : ''}`, async ({ page, context }) => {
    if (blocked) {
      await context.addInitScript(BLOCK);
      await typeProfile(page, majorId, college);
    } else await withProfile(page, { majorId, college });
    await generate(page);
    await roundTrip(page, 'Grade Predictor');
    const before = await codes(page);
    const gone = [...pick.filter((c) => before.includes(c)), ...before.filter((c) => !pick.includes(c))].slice(0, 3);
    for (const c of gone) await removeMod(page, c);
    const waived = (await waivedCodes(page)).slice(0, 1);
    for (const c of waived) await page.locator(`#p-planner [aria-label="Remove waived ${c}"]`).first().click({ force: true });
    const back = async (when: string) => {
      const now = await codes(page);
      expect(gone.filter((c) => now.includes(c)), `came back ${when}`).toEqual([]);
      expect(waived.filter((c) => (now.includes(c))), `waived came back as planned ${when}`).toEqual([]);
      const w = await waivedCodes(page);
      expect(waived.filter((c) => w.includes(c)), `waived came back ${when}`).toEqual([]);
    };
    await back('at once');
    for (const via of ['Home', 'Grade Predictor', 'Explore', 'Progress'] as const) { await roundTrip(page, via); await back(`after ${via}`); }
    // a Home edit is applied to the planner, which keeps the student's removals
    await tab(page, 'Home');
    await page.locator('#h-name').fill('Tester');
    await tab(page, 'Module Planner');
    await planShown(page);
    await page.waitForTimeout(800);
    await back('after a Home edit');
    if (!blocked) {
      await page.reload();
      await planShown(page);
      await page.waitForTimeout(800);
      await back('after a reload');
    }
  });
}
