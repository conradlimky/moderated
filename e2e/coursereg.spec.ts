// The CourseReg Simulator (in the Timetable, drawn by the Planner): the next term's planned modules ranked for each round, Round 1
// kept to programme modules, allocated modules left out (their classes held), TutReg ranking the
// tutorials and labs, substitutes added, everything saved at once.
import type { Page, Route } from '@playwright/test';
import { DEG, expect, saved, seed, test } from './helpers';

const W = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const L = (lessonType: string, classNo: string, day: string, startTime: string, endTime: string) => ({ lessonType, classNo, day, startTime, endTime, weeks: W, venue: 'LT1' });
const PAGES: Record<string, { title: string; lessons: ReturnType<typeof L>[] }> = {
  CS2030S: { title: 'Programming Methodology II', lessons: [L('Lecture', '1', 'Monday', '1000', '1200'), L('Laboratory', '10A', 'Friday', '1400', '1600'), L('Laboratory', '10B', 'Tuesday', '1400', '1600')] },
  MA1521: { title: 'Calculus for Computing', lessons: [L('Lecture', '1', 'Monday', '1100', '1300'), L('Lecture', '2', 'Tuesday', '1000', '1200'), L('Tutorial', '3', 'Thursday', '1600', '1700')] },
  GEA1000: { title: 'Quantitative Reasoning with Data', lessons: [L('Tutorial', 'E1', 'Friday', '1000', '1300')] },
  CS2040S: { title: 'Data Structures and Algorithms', lessons: [L('Lecture', '1', 'Wednesday', '1000', '1200')] },
};
const answer = (page: Page) => page.route(/api\.nusmods\.com\/v2\/[\d-]+\/modules\/[^/]+\.json$/, (r: Route) => {
  const code = r.request().url().match(/modules\/([^/]+)\.json$/)![1];
  if (!PAGES[code]) return r.fulfill({ status: 404, json: {}, headers: { 'access-control-allow-origin': '*' } });
  return r.fulfill({ json: { moduleCode: code, title: PAGES[code].title, moduleCredit: '4', semesterData: [{ semester: 2, timetable: PAGES[code].lessons }] }, headers: { 'access-control-allow-origin': '*' } });
});

test('ranks the next term\'s bids for every round; allocated, substitutes and order saved', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await answer(page);
  const entry = (code: string) => ({ code, title: PAGES[code].title, units: 4, year: 1, sem: 2 });
  await seed(page, {
    'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: '2026-2027', minorIds: [], pathways: [] },
    'moderated.modules': Object.fromEntries(['CS2030S', 'MA1521', 'GEA1000'].map((c) => [c, entry(c)])),
  }, '#timetable');
  await page.locator('#p-timetable').getByRole('button', { name: 'CourseReg Simulator' }).click();
  const D = page.getByRole('dialog', { name: 'CourseReg Simulator' });
  await expect(D).toContainText('Y1S2');
  const bids = D.getByRole('region', { name: 'Bids' }).locator('.cr-bids > li');

  // Round 1: programme modules only (GEA1000 waits); MA1521's lecture that doesn't clash with CS2030S's
  // is its main choice, the other its reserve
  await expect(bids).toHaveCount(2);
  await expect(bids.nth(0)).toContainText('CS2030S LEC 1');
  await expect(bids.nth(1)).toContainText('MA1521 LEC 2');
  await expect(bids.nth(1).getByRole('list', { name: 'Reserves for MA1521' })).toContainText('MA1521 LEC 1');
  await expect(D.getByRole('region', { name: 'Bids' })).toContainText('8/23 AU');

  // Round 2 adds GEA1000
  await D.getByRole('button', { name: 'Round 2' }).click();
  await expect(bids).toHaveCount(3);
  await expect(D.getByRole('region', { name: 'Bids' })).toContainText('GEA1000');

  // allocated: left out, and its lecture is held, so MA1521 LEC 1 (clashing with it) goes
  await D.getByRole('region', { name: 'Modules' }).locator('li', { hasText: 'CS2030S' }).getByRole('button', { name: 'Allocated' }).click();
  await expect(bids).toHaveCount(2);
  await expect(D.getByRole('region', { name: 'Bids' })).not.toContainText('CS2030S');
  await expect(D.getByRole('region', { name: 'Bids' })).not.toContainText('MA1521 LEC 1');

  // a substitute from NUSMods search joins the list
  await D.getByLabel('Add module').fill('CS2040');
  await D.getByRole('button', { name: /CS2040S/ }).first().click();
  await expect(D.getByRole('region', { name: 'Modules' })).toContainText('CS2040S');
  await expect(D.getByRole('region', { name: 'Bids' })).toContainText('CS2040S LEC 1');

  // TutReg: the tutorials and labs of the modules held
  await D.getByRole('button', { name: 'TutReg 1' }).click();
  await expect(D.getByRole('region', { name: 'Bids' })).toContainText('CS2030S LAB 10A');
  await expect(D.getByRole('region', { name: 'Bids' })).toContainText('MA1521 TUT 3');
  await expect(D.getByRole('region', { name: 'Bids' })).not.toContainText('CS2040S');
  await D.getByRole('region', { name: 'Modules' }).locator('li', { hasText: 'MA1521' }).getByRole('button', { name: 'TUT' }).click();
  await expect(D.getByRole('region', { name: 'Bids' })).not.toContainText('MA1521 TUT');

  const kept = JSON.parse((await saved(page))['moderated.coursereg']);
  expect(kept.round).toBe('TutReg 1');
  expect(kept.terms['1-2']).toMatchObject({ extra: ['CS2040S'], allocated: ['CS2030S', 'MA1521:Tutorial'] });
});

test('shows each bid\'s Priority Score and demand; Run simulation gives each bid\'s chance', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await answer(page);
  // NUS's report for this round (Round 1), as update-demand saves it: MA1521 LEC 2 is wanted by far more than it holds
  const demand = { '2026-1': { 1: { CS2030S: { L1: [300, 120, 120, 0] }, MA1521: { L1: [200, 150, 150, 0], L2: [null, 400, 100, 300] } } } };
  await page.route(/coursereg\/demand\.json/, (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(demand)}` }));
  const entry = (code: string) => ({ code, title: PAGES[code].title, units: 4, year: 1, sem: 2 });
  await seed(page, {
    'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: '2026-2027', minorIds: [], pathways: [] },
    'moderated.modules': Object.fromEntries(['CS2030S', 'MA1521'].map((c) => [c, entry(c)])),
  }, '#timetable');
  await page.locator('#p-timetable').getByRole('button', { name: 'CourseReg Simulator' }).click();
  const D = page.getByRole('dialog', { name: 'CourseReg Simulator' });
  const bids = D.getByRole('region', { name: 'Bids' }).locator('.cr-bids > li');
  await expect(bids).toHaveCount(2);
  // Year 1, Major core (6), rank 1 (8)
  await expect(bids.nth(0)).toContainText('Score 48');
  await expect(bids.nth(0)).toContainText('6 × 1 × 8');
  const box = (name: string) => D.getByRole('textbox', { name, exact: true });
  await expect(box('Selected CS2030S 1')).toHaveAttribute('placeholder', '120');
  await expect(box('Vacancy CS2030S 1')).toHaveAttribute('placeholder', '300');
  // the reserve sits inside its main choice, so each is found by its own lines
  const main = bids.nth(1), reserve = main.locator('.cr-reserves > li');
  const lec = (n: string) => (n === '1' ? reserve : main);
  await expect(reserve).toContainText('MA1521 LEC 1');
  await expect(box('Selected MA1521 2')).toHaveAttribute('placeholder', '400');
  await expect(box('Vacancy MA1521 2')).toHaveAttribute('placeholder', 'Full');
  await expect(box('Selected MA1521 1')).toHaveAttribute('placeholder', '150');

  await D.getByRole('button', { name: 'Run simulation' }).click();
  await expect(bids.nth(0)).toContainText('99.9%');
  // MA1521 LEC 2 is unlikely, and LEC 1 clashes with CS2030S's lecture, won first, so it never comes
  const chance = async (n: string) => Number((await lec(n).locator('.cr-chance').first().innerText()).replace('%', ''));
  expect(await chance('2')).toBeLessThan(5);
  await expect(lec('1').locator('.cr-chance')).toHaveText('0.0%');
  const all = Number((await D.getByLabel('Chance of every module').locator('b').innerText()).replace('%', ''));
  expect(all).toBe(await chance('2'));
  await expect(D.getByRole('region', { name: 'Modules' }).locator('li', { hasText: 'MA1521' }).locator('.cr-chance')).toHaveText(await lec('2').locator('.cr-chance').first().innerText());
  // with the timetable considered, each bid says how many clash-free timetables hold its class:
  // MA1521 LEC 1 clashes with CS2030S's only lecture, so it is in none
  await expect(lec('2')).toContainText('In 1 of 1 timetables');
  await expect(lec('1')).toContainText('In 0 of 1 timetables');
  const toggle = D.getByRole('button', { name: 'Consider timetable' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(lec('2')).not.toContainText('timetables');
  expect(JSON.parse((await saved(page))['moderated.coursereg']).timetable).toBe(false);

  // live counts, saved as typed: CS2030S now has 3 places and 40 students, so it is no longer near certain
  await box('Selected CS2030S 1').fill('40');
  await box('Vacancy CS2030S 1').fill('3');
  expect(JSON.parse((await saved(page))['moderated.coursereg']).terms['1-2'].live).toEqual({ 'Round 1': { 'CS2030S 1': { selected: 40, vacancy: 3 } } });
  await box('Vacancy CS2030S 1').press('Enter');
  await expect(D.locator('.cr-chance')).toHaveCount(0); // the last run went by other numbers
  await D.getByRole('button', { name: 'Run simulation' }).click();
  expect(Number((await bids.nth(0).locator('.cr-chance').first().innerText()).replace('%', ''))).toBeLessThan(20);
  // each round has its own; emptied, NUS's report counts again
  await D.getByRole('button', { name: 'Round 2' }).click();
  await expect(box('Selected CS2030S 1')).toHaveValue('');
  await D.getByRole('button', { name: 'Round 1' }).click();
  await expect(box('Selected CS2030S 1')).toHaveValue('40');
  await box('Selected CS2030S 1').fill('');
  await box('Vacancy CS2030S 1').fill('');
  await box('Vacancy CS2030S 1').press('Enter');
  await D.getByRole('button', { name: 'Run simulation' }).click();
  await expect(bids.nth(0)).toContainText('99.9%');
});

test('the simulator\'s button is in the Timetable, also when the Planner was opened first', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await answer(page);
  await seed(page, {
    'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: '2026-2027', minorIds: [], pathways: [] },
    'moderated.modules': { CS2030S: { code: 'CS2030S', title: PAGES.CS2030S.title, units: 4, year: 1, sem: 2 } },
  }, '#planner');
  await expect(page.locator('#p-planner').getByRole('button', { name: 'Generate Plan' })).toBeVisible();
  await expect(page.locator('#p-planner').getByRole('button', { name: 'CourseReg Simulator' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Timetable' }).click();
  await page.locator('#p-timetable').getByRole('button', { name: 'CourseReg Simulator' }).click();
  await expect(page.getByRole('dialog', { name: 'CourseReg Simulator' })).toBeVisible();
});

test('a module past the round\'s AU can only be a reserve', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  const many = ['CS1101S', 'CS1231S', 'CS2030S', 'CS2040S', 'CS2100', 'CS2103T'];
  await page.route(/api\.nusmods\.com\/v2\/[\d-]+\/modules\/[^/]+\.json$/, (r: Route) => {
    const code = r.request().url().match(/modules\/([^/]+)\.json$/)![1], i = many.indexOf(code);
    if (i < 0) return r.fulfill({ status: 404, json: {}, headers: { 'access-control-allow-origin': '*' } });
    const day = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Friday'][i];
    return r.fulfill({ json: { moduleCode: code, title: code, moduleCredit: '4', semesterData: [{ semester: 2, timetable: [L('Lecture', '1', day, i === 5 ? '1400' : '1000', i === 5 ? '1600' : '1200')] }] }, headers: { 'access-control-allow-origin': '*' } });
  });
  await seed(page, {
    'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: '2026-2027', minorIds: [], pathways: [] },
    'moderated.modules': Object.fromEntries(many.map((code) => [code, { code, title: code, units: 4, year: 1, sem: 2 }])),
  }, '#timetable');
  await page.locator('#p-timetable').getByRole('button', { name: 'CourseReg Simulator' }).click();
  const D = page.getByRole('dialog', { name: 'CourseReg Simulator' });
  const mains = D.locator('.cr-bids > li');
  await expect(mains).toHaveCount(5);
  await expect(D.getByRole('region', { name: 'Bids' })).toContainText('20/23 AU');
  await expect(D.locator('.cr-over')).toHaveText('Over 23 AU');
  await expect(D.locator('.cr-reserves > li')).toHaveCount(1); // one class, a reserve once
  // Round 3 takes the semester's most
  await D.getByRole('button', { name: 'Round 3' }).click();
  await expect(mains).toHaveCount(6);
  await expect(D.locator('.cr-over')).toHaveCount(0);
});
