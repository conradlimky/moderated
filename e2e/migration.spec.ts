// Saved data from older builds: Home's profile and the planner's plans move to today's ids, whichever
// tab opens first. Port of legacy homecheck.py and user_state.py.
import { expect, saved, seed, tab, test } from './helpers';

const OLD_PROFILE = { v: 1, name: 'Tan Ah Kow', matric: '2025-2026', majorId: 'computer-science-nusc', degree: 'Computer Science', doubleDegreeId: 'business-computing', minorIds: [], pathways: [] };

test('an old Home profile (an NUS College-bound degree, a pairing id) is brought up to date', async ({ page }) => {
  await seed(page, { 'moderated.profile': OLD_PROFILE });
  await expect(page.locator('#h-deg')).toHaveValue('Computer Science');
  const prof = JSON.parse((await saved(page))['moderated.profile']);
  expect(prof).toMatchObject({ majorId: 'computer-science', college: 'NUS College', doubleDegreeId: 'business-administration' });
  await expect(page.locator('#h-deg2')).toHaveValue('Business Administration');
  await expect(page.locator('#h-col')).toHaveValue('NUS College');
  // programmes that can't be taken are listed, disabled, with the reason
  const disabled = await page.locator('#h-mi option:disabled').allInnerTexts();
  expect(disabled.length).toBeGreaterThan(0);
  expect(disabled.every((t) => /\(|·|—|–/.test(t))).toBe(true);
  await tab(page, 'Calculator');
  await expect(page.locator('#p-calculator .svy-head', { hasText: 'Grades' })).toBeVisible();
});

for (const hash of ['#planner', '#grades', '#home']) {
  test(`an old plan under an NUS College-bound id opens as the plain degree with NUS College (opened at ${hash})`, async ({ page }) => {
    const old = { majorId: 'computer-science-nusc', doubleDegreeId: 'business-computing', secondMajorId: null, minorIds: [],
      semesters: [{ year: 1, sem: 1, modules: [{ code: 'CS1101S', name: 'Programming Methodology', mcs: 4, categoryId: 'cs-foundation' }, { code: 'GEN2001', name: 'Unrestricted Elective', mcs: 4, categoryId: 'unrestricted-electives' }] }],
      waivedModules: [] };
    await seed(page, { 'moderated.profile': OLD_PROFILE, 'studyplan:computer-science-nusc': old, 'studyplan:lastMajorId': 'computer-science-nusc', 'moderated.focusAreas:computer-science-nusc': '["ai"]' }, hash);
    await expect.poll(async () => (await saved(page))['moderated.migrated']).toBe('2');
    const s = await saved(page);
    expect(s['studyplan:computer-science-nusc']).toBeUndefined();
    expect(s['studyplan:lastMajorId']).toBe('computer-science');
    expect(s['moderated.focusAreas:computer-science']).toBe('["ai"]');
    expect(JSON.parse(s['moderated.profile'])).toMatchObject({ majorId: 'computer-science', college: 'NUS College', doubleDegreeId: 'business-administration' });
    if (hash !== '#planner') await tab(page, 'Planner');
    await expect(page.locator('#p-planner [data-code="CS1101S"]').first()).toBeVisible();
    await expect(page.locator('#p-planner [data-code="UE0001"]').first()).toBeVisible();
    await expect.poll(async () => JSON.parse((await saved(page))['studyplan:computer-science'])).toMatchObject({ majorId: 'computer-science', collegeId: 'nus-college', doubleDegreeId: 'business-administration' });
  });
}
