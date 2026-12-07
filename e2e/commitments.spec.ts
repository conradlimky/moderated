// Commitments in the Timetable: added from the grid (drag, keyboard) and from the button, with a
// date in either form; the typical week and one week; past events hidden, never deleted; clashes
// with lessons; the calendar file. The clock is fixed at Monday 7 December 2026 (the vacation after
// AY26/27 Semester 1), so Semester 1's weeks are all past.
import type { Page, Route } from '@playwright/test';
import { DEG, expect, saved, seed, test } from './helpers';

const W = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const answer = (page: Page) => page.route(/api\.nusmods\.com\/v2\/[\d-]+\/modules\/CS2030S\.json$/, (r: Route) => r.fulfill({
  headers: { 'access-control-allow-origin': '*' },
  json: { moduleCode: 'CS2030S', title: 'Programming Methodology II', moduleCredit: '4', semesterData: [{ semester: 1, examDate: '2026-11-26T05:00:00.000Z', examDuration: 120,
    timetable: [{ lessonType: 'Lecture', classNo: '1', day: 'Monday', startTime: '1000', endTime: '1200', weeks: W, venue: 'LT19' }] }] },
}));
const start = async (page: Page) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await answer(page);
  await seed(page, {
    'moderated.profile': { v: 1, degree: DEG['computer-science'], majorId: 'computer-science', matric: '2026-2027', minorIds: [], pathways: [] },
    'moderated.modules': { CS2030S: { code: 'CS2030S', title: 'Programming Methodology II', units: 4, year: 1, sem: 1 } },
    'moderated.timetable': { view: '1-1', terms: {} },
  }, '#timetable');
};
const TT = (page: Page) => page.locator('#p-timetable');
const stored = async (page: Page) => JSON.parse((await saved(page))['moderated.commitments'] ?? '{"items":[]}').items;

test('drag across empty hours to add a weekly commitment; it clashes with a lesson and goes in the calendar file', async ({ page }) => {
  await start(page);
  await expect(TT(page).getByRole('button', { name: /^CS2030S Lecture 1,/ })).toBeVisible();
  const cell = (label: string) => TT(page).getByRole('button', { name: `Add commitment, ${label}` });
  // an hour with a lesson has no block; empty ones do
  await expect(cell('Monday 10:00–11:00')).toHaveCount(0);
  await cell('Thursday 18:00–19:00').hover();
  await expect(cell('Thursday 18:00–19:00').getByText('+ Add commitment')).toBeVisible();
  await cell('Thursday 20:00–21:00').scrollIntoViewIfNeeded();
  const a = await cell('Thursday 18:00–19:00').boundingBox(), b = await cell('Thursday 20:00–21:00').boundingBox();
  await page.mouse.move(a!.x + 10, a!.y + 10);
  await page.mouse.down();
  await page.mouse.move(b!.x + 10, b!.y + 10, { steps: 4 });
  await page.mouse.up();

  const dialog = page.getByRole('dialog', { name: 'Add commitment' });
  await expect(dialog.getByLabel('Day', { exact: true })).toHaveValue('3');
  await expect(dialog.getByLabel('From', { exact: true })).toHaveValue('18:00');
  await expect(dialog.getByLabel('To', { exact: true })).toHaveValue('21:00');
  await expect(dialog.getByLabel('Weeks')).toHaveValue('teaching');
  await dialog.getByLabel('Name', { exact: true }).fill('Hall band');
  await dialog.getByRole('button', { name: 'Add commitment' }).click();
  await expect(TT(page).getByRole('button', { name: /^Hall band, CCA, Thursday 18:00–21:00/ })).toBeVisible();
  expect(await stored(page)).toMatchObject([{ name: 'Hall band', type: 'cca', terms: ['2026-2027:1'], entries: [{ kind: 'weekly', day: 3, start: 1080, end: 1260 }] }]);

  // moved onto the lecture: a clash, saved at once from the form
  await TT(page).getByRole('button', { name: 'Edit Hall band' }).click();
  const edit = page.getByRole('dialog');
  await edit.getByLabel('Day', { exact: true }).selectOption('0');
  await edit.getByLabel('From', { exact: true }).fill('11:00');
  await edit.getByLabel('To', { exact: true }).fill('13:00');
  await edit.getByRole('button', { name: 'Done' }).click();
  await expect(TT(page).locator('.tt-lesson.clash')).toHaveCount(2); // the lecture and the band
  expect((await stored(page))[0].entries[0]).toMatchObject({ day: 0, start: 660, end: 780 });

  // the calendar file has 13 lectures, 13 band practices and the exam
  await TT(page).getByRole('button', { name: 'Calendar file' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Download' }).click()]);
  const text = await (await file.createReadStream()).toArray().then((x) => Buffer.concat(x).toString());
  expect(text.match(/SUMMARY:Hall band/g)).toHaveLength(13);
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(27);
  expect(text).toContain('DTSTART:20260810T030000Z'); // W1 Monday 11:00 in Singapore

  // a timeslot picked for the saved commitment: the time is saved at once, even closed with Done
  await cell('Thursday 18:00–19:00').click();
  await page.getByRole('dialog', { name: 'Add time' }).getByRole('button', { name: /^Hall band/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  expect((await stored(page))[0].entries).toMatchObject([{ day: 0, start: 660 }, { day: 3, start: 1080, end: 1140 }]);
});

test('a one-time event typed as a week and day shows only in its week, hidden once past', async ({ page }) => {
  await start(page);
  await TT(page).getByRole('button', { name: 'Add commitment', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add commitment' });
  await dialog.getByLabel('Name', { exact: true }).fill('Career fair');
  await dialog.getByLabel('Type').selectOption('personal');
  await dialog.getByRole('button', { name: 'Add time' }).click();
  await dialog.getByLabel('Weeks').selectOption('One date');
  // the date in either form; wrong input says what's wrong
  await dialog.getByRole('button', { name: 'Week/Day' }).click();
  const date = dialog.getByLabel('Date', { exact: true }).and(page.locator('input'));
  await date.fill('W14 Wed');
  await expect(dialog.getByText(/This term has no W14/)).toBeVisible();
  await date.fill('W3 Wed');
  await expect(dialog.getByText('W3 Wed · 26/08/26')).toBeVisible();
  await dialog.getByRole('button', { name: 'Date', exact: true }).click();
  await expect(dialog.getByLabel('Date', { exact: true }).and(page.locator('input'))).toHaveValue('2026-08-26'); // the calendar
  await dialog.getByLabel('From', { exact: true }).fill('14:00');
  await dialog.getByLabel('To', { exact: true }).fill('16:00');
  await dialog.getByRole('button', { name: 'Add commitment' }).click();
  expect((await stored(page))[0].entries[0]).toMatchObject({ kind: 'once', date: '2026-08-26', start: 840, end: 960 });

  // not in the typical week; in W3 only, and hidden there since its week has ended
  const event = TT(page).getByRole('button', { name: /^Career fair, Personal/ });
  await expect(event).toHaveCount(0);
  const weeks = TT(page).getByRole('group', { name: 'Week on show' });
  await weeks.getByRole('button', { name: 'W3', exact: true }).click();
  await expect(event).toHaveCount(0);
  await TT(page).getByRole('switch', { name: 'Show past (1)' }).check();
  await expect(event).toBeVisible();
  await weeks.getByRole('button', { name: 'W4', exact: true }).click();
  await expect(event).toHaveCount(0);
  // still saved: hidden, never deleted
  expect(await stored(page)).toHaveLength(1);
});

test('the grid can be used from the keyboard', async ({ page }) => {
  await start(page);
  const first = TT(page).locator('.tt-cell[tabindex="0"]');
  await first.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(':focus')).toHaveAccessibleName('Add commitment, Tuesday 09:00–10:00');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Add commitment' });
  await expect(dialog.getByLabel('Day', { exact: true })).toHaveValue('1');
  await expect(dialog.getByLabel('From', { exact: true })).toHaveValue('09:00');
});
