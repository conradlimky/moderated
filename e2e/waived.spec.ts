// Waivers the student removes stay removed after other edits, tab switches and a reload. Port of legacy waived.py.
import { codes, expect, generate, planShown, removeMod, roundTrip, test, waivedCodes, withProfile } from './helpers';

for (const [majorId, college] of [['data-science-economics', null], ['business-administration', 'NUS College'], ['life-sciences', null], ['physics', null]] as const) {
  test(`removed waivers stay removed: ${majorId}${college ? ` | ${college}` : ''}`, async ({ page }) => {
    await withProfile(page, { majorId, college });
    await generate(page);
    const w0 = await waivedCodes(page);
    for (const c of w0) { await page.locator(`#p-planner [aria-label="Remove waived ${c}"]`).first().click({ force: true }); await page.waitForTimeout(200); }
    expect(await waivedCodes(page)).toEqual([]);
    const cs = await codes(page);
    await removeMod(page, cs[cs.length - 1]);
    await roundTrip(page, 'Grade Predictor');
    expect(await waivedCodes(page), 'after switching tabs').toEqual([]);
    await page.reload();
    await planShown(page);
    await page.waitForTimeout(900);
    expect(await waivedCodes(page), 'after a reload').toEqual([]);
  });
}
