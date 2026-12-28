// The Timetable tab: the plan's mods in a term, classes, clashes, locking and hiding, adding and
// removing mods (the plan follows), saving, estimates and offline. NUSMods is answered from the
// timetables below (the same for every year, unless a test says otherwise).
import { inflateRawSync } from 'node:zlib';
import type { Page, Route } from '@playwright/test';
import { DEG, expect, planner, planShown, saved, seed, tab, test } from './helpers';

// the term on show by default: this semester of Year 1 (matriculated this academic year)
const now = new Date(), AY0 = now.getMonth() + 1 >= 8 ? now.getFullYear() : now.getFullYear() - 1, SEM = now.getMonth() + 1 >= 8 ? 1 : 2;
const W = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const L = (lessonType: string, classNo: string, day: string, startTime: string, endTime: string, venue = 'LT1') => ({ lessonType, classNo, day, startTime, endTime, weeks: W, venue });
const PAGES: Record<string, { title: string; lessons: ReturnType<typeof L>[]; exam: string }> = {
  CS2030S: { title: 'Programming Methodology II', exam: '2026-11-26T05:00:00.000Z', lessons: [
    L('Lecture', '1', 'Monday', '1000', '1200'), L('Recitation', '01', 'Wednesday', '0900', '1000'), L('Recitation', '02', 'Thursday', '0900', '1000'),
    L('Laboratory', '10A', 'Friday', '1400', '1600'), L('Laboratory', '10B', 'Tuesday', '1400', '1600')] },
  MA1521: { title: 'Calculus for Computing', exam: '2026-11-28T01:00:00.000Z', lessons: [
    L('Lecture', '1', 'Monday', '1100', '1300'), L('Lecture', '2', 'Tuesday', '1000', '1200'), L('Tutorial', '3', 'Thursday', '1600', '1700')] },
  GEA1000: { title: 'Quantitative Reasoning with Data', exam: '2026-11-26T05:00:00.000Z', lessons: [L('Tutorial', 'E1', 'Friday', '1000', '1300')] },
  UTC1102: { title: 'Asking Questions', exam: '2026-11-27T05:00:00.000Z', lessons: [L('Seminar', '1', 'Friday', '1300', '1500', 'LT27')] },
};
const page_ = (code: string) => ({
  moduleCode: code, title: PAGES[code].title, moduleCredit: '4',
  semesterData: [{ semester: SEM, timetable: PAGES[code].lessons, examDate: PAGES[code].exam, examDuration: 120 }],
});
/** NUSMods' mod pages: `years` limits which years have a page (others: not published). */
const answer = (page: Page, years?: string[]) => page.route(/api\.nusmods\.com\/v2\/[\d-]+\/modules\/[^/]+\.json$/, (r: Route) => {
  const [, ay, code] = r.request().url().match(/v2\/([\d-]+)\/modules\/([^/]+)\.json$/)!;
  if (!PAGES[code]) return r.abort();
  if (years && !years.includes(ay)) return r.fulfill({ status: 404, json: {}, headers: { 'access-control-allow-origin': '*' } });
  return r.fulfill({ json: page_(code), headers: { 'access-control-allow-origin': '*' } });
});

const MATRIC = `${AY0}-${AY0 + 1}`;
const entry = (code: string) => ({ code, title: PAGES[code]?.title ?? code, units: 4, year: 1, sem: SEM });
const start = async (page: Page, codes: string[]) => seed(page, {
  'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: MATRIC, minorIds: [], pathways: [] },
  'moderated.modules': Object.fromEntries(codes.map((c) => [c, entry(c)])),
}, '#timetable');
const TT = (page: Page) => page.locator('#p-timetable');
const lesson = (page: Page, label: string) => TT(page).getByRole('button', { name: new RegExp(`^${label}`) });

test('back-to-back lessons too far apart are warned of', async ({ page }) => {
  await answer(page);
  await start(page, ['GEA1000', 'UTC1102']);
  await expect(TT(page).locator('.tt-notes')).toContainText(/Far apart: GEA1000 to UTC1102, Fri 13:00, \d+ min/);
});

test('choose classes: clashes, alternatives, locking, hiding, saved at once', async ({ page }) => {
  await answer(page);
  await start(page, ['CS2030S', 'MA1521']);
  const clashing = TT(page).locator('.tt-lesson.clash');
  await expect(clashing).toHaveCount(2);
  await expect(TT(page).locator('.tt-notes')).toHaveCount(0); // clashes show on the grid, not as notes
  await expect(TT(page).locator('.tt-sum')).toContainText('2 modules · 8 AU');

  // a lesson's other classes show faintly; picking one switches to it and is saved
  await lesson(page, 'MA1521 Lecture 1,').click();
  await lesson(page, 'Switch to MA1521 Lecture 2,').click();
  await expect(clashing).toHaveCount(0);
  expect(JSON.parse((await saved(page))['moderated.timetable']).terms[`1-${SEM}`].MA1521.classes.Lecture).toBe('2');

  // a locked lesson keeps its class: no alternatives, and its list choice is disabled
  await TT(page).getByRole('button', { name: 'Lock CS2030S Recitation' }).click();
  await expect(TT(page).getByLabel('CS2030S Recitation class')).toBeDisabled();
  await lesson(page, 'CS2030S Recitation 01,').click();
  await expect(TT(page).getByRole('button', { name: /^Switch to CS2030S Recitation/ })).toHaveCount(0);

  // hiding a mod takes it off the grid
  await TT(page).getByRole('button', { name: 'Hide MA1521' }).click();
  await expect(lesson(page, 'MA1521 Lecture 2,')).toHaveCount(0);

  // everything is still there after a reload
  await page.reload();
  await expect(lesson(page, 'CS2030S Recitation 01,')).toHaveAccessibleName(/locked$/);
  await expect(TT(page).getByRole('button', { name: 'Show MA1521' })).toBeVisible();
  await TT(page).getByRole('button', { name: 'Show MA1521' }).click();
  await expect(lesson(page, 'MA1521 Lecture 2,')).toBeVisible();
});

test('Generate Timetable uses a new arrangement each press, keeps locked lessons, and can be undone', async ({ page }) => {
  await answer(page);
  await start(page, ['CS2030S', 'MA1521']);
  const clashing = TT(page).locator('.tt-lesson.clash'), box = TT(page).getByRole('group', { name: 'Generate Timetable' });
  const classes = async () => JSON.parse((await saved(page))['moderated.timetable']).terms[`1-${SEM}`];
  await expect(clashing).toHaveCount(2);
  await TT(page).getByRole('button', { name: 'Lock CS2030S Laboratory' }).click();
  await box.getByRole('button', { name: 'Add criteria' }).click();
  const criteria = page.getByRole('dialog', { name: 'Criteria' });
  await criteria.getByRole('switch', { name: 'Any one weekday free' }).check();
  await criteria.getByRole('button', { name: 'Add time' }).click();
  await expect(criteria.getByRole('group', { name: 'Kept free 1' })).toBeVisible();
  await criteria.getByRole('button', { name: 'Remove kept free 1' }).click();
  // free time, hours in a row and recorded lessons are saved with the rest, then switched off again
  await criteria.getByRole('switch', { name: 'Free time' }).check();
  await criteria.getByRole('spinbutton', { name: 'Hours of free time' }).fill('1.5');
  await criteria.getByRole('switch', { name: 'At most' }).nth(1).check();
  await criteria.getByRole('group', { name: 'Watch recorded' }).getByRole('button', { name: 'MA1521 Lecture' }).click();
  await expect.poll(async () => JSON.parse((await saved(page))['moderated.timetable']).prefs).toMatchObject({ freeTime: { start: 720, end: 840, minutes: 90 }, maxRun: 3, recorded: ['MA1521|Lecture'] });
  await criteria.getByRole('switch', { name: 'Free time' }).uncheck();
  await criteria.getByRole('switch', { name: 'At most' }).nth(1).uncheck();
  await criteria.getByRole('group', { name: 'Watch recorded' }).getByRole('button', { name: 'MA1521 Lecture' }).click();
  await criteria.getByRole('button', { name: 'Done' }).click();

  // one press: the arrangement is used and saved; the button keeps its name
  await box.getByRole('button', { name: 'Generate Timetable' }).click();
  await expect(clashing).toHaveCount(0);
  const t = await classes();
  expect(t.MA1521.classes.Lecture).toBe('2');
  expect(t.CS2030S.classes.Recitation).toBe('02');
  expect(t.CS2030S.classes.Laboratory).toBe('10A');
  expect(JSON.parse((await saved(page))['moderated.timetable']).prefs.freeDay).toBe(true);
  await expect(box.getByRole('button', { name: 'Generate Timetable' })).toBeVisible();
  await expect(box).not.toContainText('Arrangement');

  await box.getByRole('button', { name: 'Undo' }).click();
  await expect(clashing).toHaveCount(2);
  await page.reload();
  await TT(page).getByRole('button', { name: 'Criteria (1)' }).click();
  await expect(page.getByRole('dialog', { name: 'Criteria' }).getByRole('switch', { name: 'Any one weekday free' })).toBeChecked();
});

test('rows or columns: the grid flips its axes, and the choice is saved', async ({ page }) => {
  await answer(page);
  await start(page, ['CS2030S', 'MA1521']);
  await page.setViewportSize({ width: 1400, height: 1000 });
  await TT(page).getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'Rows' }).click();
  await expect(TT(page).locator('.tt-grid')).toHaveClass(/flip/);
  const box = await lesson(page, 'CS2030S Lecture 1,').boundingBox();
  expect(box!.width).toBeGreaterThan(box!.height); // a lesson runs along the hours, left to right
  expect(JSON.parse((await saved(page))['moderated.timetable']).flip).toBe(true);
});

test('adding and removing a module here changes the plan, and the other way round', async ({ page }) => {
  await answer(page);
  await start(page, ['CS2030S']);
  await TT(page).getByRole('button', { name: 'Add module' }).click();
  const search = TT(page).getByRole('combobox', { name: 'Module code or title' });
  await search.fill('GEA1000');
  await TT(page).getByRole('listbox').getByRole('option').first().click();
  await expect(TT(page).locator('.tt-mod[data-code="GEA1000"]')).toBeVisible();
  // the two exams are at the same time
  await expect(TT(page).locator('.tt-notes')).toContainText('Exam clash: CS2030S and GEA1000');

  await tab(page, 'Planner');
  await planShown(page).catch(() => {});
  await expect(planner(page).locator('[data-code="GEA1000"]').first()).toBeVisible();

  // already in the plan: offered a move instead
  await tab(page, 'Timetable');
  await TT(page).getByRole('button', { name: 'Add module' }).click();
  await search.fill('CS2030S');
  await TT(page).getByRole('listbox').getByRole('option').first().click();
  await expect(TT(page).locator('.tt-err')).toContainText(`CS2030S is already in Y1S${SEM}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();

  await TT(page).getByRole('button', { name: 'Remove GEA1000 from the plan' }).click();
  await expect(TT(page).locator('.tt-mod[data-code="GEA1000"]')).toHaveCount(0);
  await tab(page, 'Planner');
  await expect(planner(page).locator('[data-code="GEA1000"]')).toHaveCount(0);

  // removed in the planner: gone from the Timetable
  const card = planner(page).locator('[data-code="CS2030S"]').first();
  await card.hover();
  await planner(page).locator('[aria-label="Remove CS2030S"]').first().click({ force: true });
  await tab(page, 'Timetable');
  await expect(TT(page).locator('.tt-mod[data-code="CS2030S"]')).toHaveCount(0);
});

test('the exams view lists exams in order with clashes, and the calendar file downloads', async ({ page }) => {
  await answer(page);
  await start(page, ['CS2030S', 'MA1521', 'GEA1000']);
  await TT(page).getByRole('button', { name: 'Exam View' }).click();
  const items = TT(page).locator('.tt-exams li');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toHaveClass(/clash/);
  await expect(items.nth(0)).toContainText('Clashes with');
  await expect(items.nth(2)).toContainText('MA1521');
  expect(JSON.parse((await saved(page))['moderated.timetable']).mode).toBe('exams');

  await TT(page).getByRole('button', { name: 'Calendar file' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Monday of week 1').fill('2026-08-17');
  expect(JSON.parse((await saved(page))['moderated.timetable']).weekOne[`1-${SEM}`]).toBe('2026-08-17');
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^moderated-Y1S\d-\d{4}-\d{4}\.ics$/);
  const text = await (await file.createReadStream()).toArray().then((b) => Buffer.concat(b).toString());
  expect(text).toContain('SUMMARY:CS2030S Lecture 1');
  expect(text).toContain('DTSTART:20260817T020000Z');
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(6 * 13 + 3); // 6 chosen lessons, 13 weeks each, and 3 exams
});

test('Send to Dateline opens a link with the whole term', async ({ page }) => {
  await page.addInitScript(() => { HTMLAnchorElement.prototype.click = function () { (window as unknown as { opened: string }).opened = this.href; }; });
  await answer(page);
  await start(page, ['CS2030S', 'GEA1000']);
  await TT(page).getByRole('button', { name: 'Send to Dateline' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Monday of week 1').fill('2026-08-17');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog).toHaveCount(0);
  const link = await page.waitForFunction(() => (window as unknown as { opened?: string }).opened).then((h) => h.jsonValue());
  expect(link).toMatch(/^dateline:\/\/import\?data=z[\w-]+$/);
  const { ics } = JSON.parse(inflateRawSync(Buffer.from(link!.split('data=z')[1], 'base64url')).toString());
  expect(ics).toContain(`X-MODERATED-TERM:${MATRIC}:${SEM}\r\n`);
  expect(ics).toContain('DTSTART:20260817T020000Z');
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4 * 13 + 2);
});

test('Send to Dateline waits for every module, and the file has no term until then', async ({ page }) => {
  await answer(page);
  await start(page, ['CS2030S', 'CS1231S']); // CS1231S can't be reached
  await expect(TT(page).locator('.tt-notes')).toHaveText('Offline: CS1231S');
  await expect(TT(page).getByRole('button', { name: 'Send to Dateline' })).toBeDisabled();
  await TT(page).getByRole('button', { name: 'Calendar file' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Download' }).click()]);
  expect(await (await file.createReadStream()).toArray().then((b) => Buffer.concat(b).toString())).not.toContain('X-MODERATED-TERM');
});

test('Send to Dateline needs this year\'s lessons for every module', async ({ page }) => {
  const send = TT(page).getByRole('button', { name: 'Send to Dateline' });
  let down = true;
  await answer(page);
  // this year's page fails while older years answer
  await page.route(new RegExp(`/v2/${MATRIC}/modules/CS2030S`), (r) => (down ? r.fulfill({ status: 503, body: '', headers: { 'access-control-allow-origin': '*' } }) : r.fallback()));
  await start(page, ['CS2030S']);
  await expect(lesson(page, 'CS2030S Lecture 1,')).toBeVisible();
  await expect(send).toBeDisabled();
  down = false;
  await page.reload();
  await expect(send).toBeEnabled();
});

test("last year's lessons are used when this year's aren't published; offline is a warning", async ({ page }) => {
  await answer(page, [`${AY0 - 1}-${AY0}`]);
  await start(page, ['CS2030S', 'CS1231S']);
  await expect(lesson(page, 'CS2030S Lecture 1,')).toBeVisible();
  await expect(TT(page).locator('.tt-notes')).not.toContainText('CS2030S');
  // CS1231S: NUSMods can't be reached and nothing is kept
  await expect(TT(page).locator('.tt-notes')).toHaveText('Offline: CS1231S');
});

test('phones show a list per day', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await answer(page);
  await start(page, ['CS2030S']);
  await expect(TT(page).locator('.tt-days h3').first()).toHaveText('Monday');
  await expect(TT(page).locator('.tt-grid')).toHaveCount(0);
});

test('variants: a module in sections shows its section and swaps to another; a family module becomes another of its family', async ({ page }) => {
  // NGN2001 lists its lessons only under its sections; NTW2035 and NTW2041 both fill NUS College's NTW row
  const S = (code: string, day: string, from: string, to: string) => ({ moduleCode: code, title: code.startsWith('NGN') ? 'Global Narratives' : code, moduleCredit: '4',
    semesterData: [{ semester: SEM, timetable: code === 'NGN2001' ? [] : [L('Seminar-Style Module Class', '1', day, from, to)] }] });
  const pages: Record<string, ReturnType<typeof S>> = {
    NGN2001: S('NGN2001', '', '', ''), NGN2001A: S('NGN2001A', 'Monday', '1000', '1200'), NGN2001B: S('NGN2001B', 'Wednesday', '1400', '1600'),
    NTW2035: S('NTW2035', 'Tuesday', '0900', '1100'), NTW2041: S('NTW2041', 'Thursday', '1400', '1600'),
  };
  await page.route(/api\.nusmods\.com\/v2\/[\d-]+\/modules\/[^/]+\.json$/, (r: Route) => {
    const code = r.request().url().match(/modules\/([^/]+)\.json$/)![1];
    return pages[code] ? r.fulfill({ json: pages[code], headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, json: {}, headers: { 'access-control-allow-origin': '*' } });
  });
  await seed(page, {
    'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', college: 'NUS College', matric: MATRIC, minorIds: [], pathways: [] },
    'moderated.modules': { NGN2001: { code: 'NGN2001', title: 'Global Narratives', units: 4, year: 1, sem: SEM }, NTW2035: { code: 'NTW2035', title: 'NTW2035', units: 4, year: 1, sem: SEM } },
  }, '#timetable');
  // the grid names the section the lessons come from
  await lesson(page, 'NGN2001A Seminar-Style Module Class 1, Monday').click();
  await lesson(page, 'Switch to NGN2001B Seminar-Style Module Class 1, Wednesday').click();
  await expect(lesson(page, 'NGN2001B Seminar-Style Module Class 1, Wednesday')).toBeVisible();
  expect(JSON.parse((await saved(page))['moderated.timetable']).terms[`1-${SEM}`].NGN2001.section).toBe('NGN2001B');
  // another module of the family takes its place in the plan
  await lesson(page, 'NTW2035 Seminar-Style Module Class 1, Tuesday').click();
  await lesson(page, 'Switch to NTW2041 Seminar-Style Module Class 1, Thursday').click();
  await expect(lesson(page, 'NTW2041 Seminar-Style Module Class 1, Thursday')).toBeVisible();
  const book = JSON.parse((await saved(page))['moderated.modules']);
  expect(Object.keys(book).sort()).toEqual(['NGN2001', 'NTW2041']);
  expect(book.NTW2041).toMatchObject({ year: 1, sem: SEM });
});
