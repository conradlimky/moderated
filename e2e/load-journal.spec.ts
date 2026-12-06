// Deadlines on Calculator assessments (as a week and day), shown in the Timetable's week view, its
// "Due soon" list and Progress's week load; Progress's Load section; the private journal.
import type { Page } from '@playwright/test';
import { DEG, expect, saved, seed, test } from './helpers';

const MOD = { id: 'm1', code: 'CS2030S', title: 'Programming Methodology II', units: 4, faculty: 'Computing', ay: '2026-2027', sem: 1, semInfo: [],
  mode: 'letter', suEligible: null, su: false, cohort: '', sd: 15, target: '', actual: '', showSD: false,
  assess: [{ id: 'a1', name: 'Lab 3', w: 10, s: '', max: 100, mean: '', sd: '' }, { id: 'a2', name: 'Final', w: 50, s: '', max: 100, mean: '', sd: '', due: '2026-12-10' }] };
const start = async (page: Page, hash: string, view = 'home') => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await page.route(/api\.nusmods\.com/, (r) => r.abort());
  await seed(page, {
    'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: '2026-2027', minorIds: [], pathways: [] },
    'moderated.modules': { CS2030S: { code: 'CS2030S', title: 'Programming Methodology II', units: 4, year: 1, sem: 1 } },
    'moderated.v1': { prior: { gpa: '', units: '' }, mods: [MOD], view, disp: 'raw', preSU: false, rho: 0.5, term: { ay: '2026-2027', sem: 1 }, matric: '2026-2027', suPlan: {} },
    'moderated.timetable': { view: '1-1', terms: {} },
  }, hash);
};
const grades = async (page: Page) => JSON.parse((await saved(page))['moderated.v1']);

test('a due date typed as a week and day shows in the Timetable week and in Due soon', async ({ page }) => {
  await start(page, '#calculator', 'm1');
  const C = page.locator('#p-calculator');
  await C.getByRole('button', { name: 'Add when Lab 3 is due' }).click();
  await C.getByRole('button', { name: 'Week/Day' }).click();
  await C.getByLabel('Lab 3 due', { exact: true }).and(page.locator('input')).fill('W3 Wed');
  await expect(C.getByText('W3 Wed · 26/08/26')).toBeVisible();
  expect((await grades(page)).mods[0].assess[0].due).toBe('2026-08-26');
  await C.getByRole('button', { name: 'Done' }).click();
  await expect(C.getByText('Due W3 Wed · 26/08/26')).toBeVisible();

  await page.locator('nav.tabs button', { hasText: 'Timetable' }).click();
  const T = page.locator('#p-timetable');
  // the final, due in three days, is in Due soon
  await expect(T.getByRole('region', { name: 'Due soon' })).toContainText('CS2030S Final (50%) · 10/12/26');
  await T.getByRole('group', { name: 'Week on show' }).getByRole('button', { name: 'W3', exact: true }).click();
  await expect(T.locator('.tt-day-head', { hasText: 'Wed' }).getByText('Due: CS2030S Lab 3')).toBeVisible();
});

test('Progress shows the load and keeps a private journal', async ({ page }) => {
  await start(page, '#progress');
  const P = page.locator('#p-progress');
  const terms = P.getByRole('list', { name: 'Semester load' });
  await expect(terms.getByRole('listitem').first()).toHaveAccessibleName(/^Y1S1: 10 h a week \(10 h modules, 0 h commitments\)$/);
  await P.getByLabel('Hours per AU').fill('3');
  await expect(terms.getByRole('listitem').first()).toHaveAccessibleName(/^Y1S1: 12 h a week/);
  expect(JSON.parse((await saved(page))['moderated.load'])).toEqual({ hoursPerAu: 3 });

  const journal = P.getByRole('region', { name: 'Journal' });
  await journal.getByLabel('New goal').fill('Keep tennis');
  await journal.getByRole('button', { name: 'Add goal' }).click();
  await journal.getByRole('button', { name: 'Mark Keep tennis done' }).click();
  await journal.getByLabel('New entry').fill('Survived week 13');
  await journal.getByRole('button', { name: 'Add entry' }).click();
  await expect(journal.getByLabel(/^Entry of /)).toHaveValue('Survived week 13');
  const j = JSON.parse((await saved(page))['moderated.journal']).terms['2026-2027:1'];
  expect(j.goals).toMatchObject([{ text: 'Keep tennis', status: 'done' }]);
  expect(j.entries).toMatchObject([{ date: '2026-12-07', text: 'Survived week 13' }]);
});
