// The Resume tab: built from the app's data, edited in place (edits and removed points kept when
// the data changes), reordered, entries switched off, downloaded as PDF (print) and .tex.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { DEG, expect, saved, seed, test } from './helpers';

const BAND = { id: 'band', name: 'NUS Jazz Band', type: 'cca', role: 'President', terms: ['2025-2026:1', '2026-2027:2'], notes: 'Led 40 members', entries: [] };
const start = async (page: Page) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00+08:00'));
  await page.route(/api\.nusmods\.com/, (r) => r.abort());
  await seed(page, {
    'moderated.profile': { v: 1, name: 'Tan Ah Kow', matricNo: 'A0123456X', matric: '2025-2026', degree: DEG['computer-science'], majorId: 'computer-science', minorIds: ['statistics'], pathways: [] },
    'moderated.modules': { CS3244: { code: 'CS3244', title: 'Machine Learning', units: 4, year: 1, sem: 2 }, CS2040S: { code: 'CS2040S', title: 'Data Structures and Algorithms', units: 4, year: 1, sem: 1 } },
    'moderated.commitments': { v: 1, items: [BAND,
      { id: 'tutor', name: 'Tutoring club', type: 'committee', role: 'Treasurer', terms: ['2025-2026:2'], entries: [] },
      { id: 'job', name: 'Shopee', type: 'work', role: 'Intern', terms: ['2027-2028:mayjul'], entries: [] }] },
  }, '#resume');
};
const resume = async (page: Page) => JSON.parse((await saved(page))['moderated.resume'] ?? '{}');

test('the resume is built from the app, edited in place, reordered, switched and downloaded', async ({ page }) => {
  await start(page);
  const R = page.locator('#p-resume');
  const doc = R.getByRole('article', { name: 'Resume page' });
  await expect(doc.getByRole('textbox', { name: 'Name' })).toHaveText('Tan Ah Kow');
  await expect(doc).toContainText('National University of Singapore');
  await expect(doc).toContainText('Minor in Statistics');
  await expect(doc).not.toContainText('A0123456X');
  const lead = doc.getByRole('region', { name: 'Leadership & Activities' });
  await expect(lead).toContainText('President');
  await expect(lead).toContainText('Aug 2025 – Present');
  await expect(doc).not.toContainText('Intern'); // planned: not begun

  // edit a bullet in place; then the commitment changes: the edit stays, marked
  const point = lead.getByRole('textbox', { name: 'President: point' });
  await point.click();
  await point.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); });
  await page.keyboard.type(' in two concerts');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await resume(page)).edits?.['c:band.b.n0']).toBe('Led 40 members in two concerts');
  await page.evaluate(() => {
    const c = JSON.parse(localStorage.getItem('moderated.commitments')!);
    c.items = c.items.map((x: { id: string }) => (x.id === 'band' ? { ...x, role: 'Vice President', notes: 'Led 50 members' } : x));
    localStorage.setItem('moderated.commitments', JSON.stringify(c));
  });
  await page.reload();
  await expect(lead.getByRole('textbox', { name: 'Vice President: point' })).toHaveText('Led 40 members in two concerts');
  await expect(lead.getByText('edited')).toHaveCount(0); // edits are not marked

  // the panel: reorder sections, switch an entry off, pick a skill, add a section of one's own
  const P = R.getByRole('complementary', { name: 'Resume sections' });
  await expect(P.getByText('Planned modules and commitments')).toHaveCount(0);
  const handleOf = (title: string) => P.locator('.rs-sections > li').filter({ has: page.getByRole('checkbox', { name: `Show section ${title}`, exact: true }) }).locator('.rs-sec-h .rs-handle');
  const from = (await handleOf('Leadership & Activities').boundingBox())!, to = (await handleOf('Education').boundingBox())!;
  await page.mouse.move(from.x + 4, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(to.x + 4, to.y + 4, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(100); // dnd-kit swallows clicks for 50 ms after a drop
  await expect(doc.locator('.rs-sec h2').first()).toHaveText('Leadership & Activities');
  await P.getByRole('checkbox', { name: 'Show Vice President' }).uncheck();
  await P.getByRole('checkbox', { name: 'Show Treasurer' }).uncheck();
  await expect(doc.getByRole('region', { name: 'Leadership & Activities' })).toHaveCount(0);
  await P.getByRole('group', { name: 'Suggested skills' }).getByRole('button', { name: 'Machine Learning' }).click();
  await expect(doc.getByRole('region', { name: 'Skills' })).toContainText('Data & AI: Machine Learning');
  await P.getByRole('combobox', { name: 'Skill group' }).fill('Languages');
  await P.getByRole('textbox', { name: 'Add skill' }).fill('Python');
  await P.getByRole('button', { name: 'Add skill' }).click();
  await expect(doc.getByRole('region', { name: 'Skills' })).toContainText('Languages: Python');
  await P.getByRole('button', { name: '+ Add Projects' }).click();
  await doc.getByRole('region', { name: 'Projects' }).getByRole('textbox', { name: 'Projects: title' }).fill('Timetable app');
  // ⌘B / Ctrl+B makes the selected words of a point bold
  const projectPoint = doc.getByRole('region', { name: 'Projects' }).getByRole('textbox', { name: 'Timetable app: point' });
  await projectPoint.click();
  await page.keyboard.type('Grew users 50%');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ControlOrMeta+b');
  await expect(projectPoint.locator('b')).toHaveText('50%');
  await expect.poll(async () => (await resume(page)).own.projects[0].bullets[0].text).toBe('Grew users **50%**');
  await P.getByRole('button', { name: 'Add section' }).click();
  await P.getByRole('textbox', { name: 'Section title' }).last().fill('Volunteering');
  await P.getByRole('button', { name: '+ Add Volunteering' }).click();
  await doc.getByRole('region', { name: 'Volunteering' }).getByRole('textbox', { name: 'Volunteering: title' }).fill('Tutor');
  const s = await resume(page);
  expect(s.layout.sections.slice(0, 2)).toEqual(['leadership', 'education']);
  expect(s.layout.enabled.leadership).toEqual([]);
  expect(s.custom.map((c: { title: string }) => c.title)).toEqual(['Volunteering']);
  expect(s.own.projects[0].title).toBe('Timetable app');

  // downloads: PDF is the browser's print of the page; .tex in the Jake's Resume style
  await page.evaluate(() => { (window as unknown as { printed: number }).printed = 0; window.print = () => { (window as unknown as { printed: number }).printed++; }; });
  await R.getByRole('button', { name: 'Download PDF' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  const [dl] = await Promise.all([page.waitForEvent('download'), R.getByRole('button', { name: 'Download .tex' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^resume-.*\.tex$/);
  const tex = readFileSync((await dl.path())!, 'utf8');
  expect(tex).toContain('\\textbf{\\Huge \\scshape Tan Ah Kow}');
  expect(tex).toContain('{Timetable app}');
  expect(tex).toContain('\\resumeItem{Grew users \\textbf{50\\%}}');
  expect(tex).toContain('\\textbf{Languages}{: Python}');
  expect(tex).toContain('\\section{Volunteering}');
  expect(tex).not.toContain('Intern');
});

test('entries can be dragged into a new order', async ({ page }) => {
  await start(page);
  const P = page.locator('#p-resume').getByRole('complementary', { name: 'Resume sections' });
  const rows = P.locator('.rs-section').filter({ hasText: 'Leadership & Activities' }).locator('.rs-entries > li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('President');
  await rows.nth(1).scrollIntoViewIfNeeded();
  const from = await rows.nth(1).locator('.rs-handle').boundingBox(), to = await rows.nth(0).boundingBox();
  await page.mouse.move(from!.x + 4, from!.y + 4);
  await page.mouse.down();
  await page.mouse.move(from!.x + 4, from!.y - 4, { steps: 3 });
  await page.mouse.move(to!.x + 40, to!.y + to!.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(100); // dnd-kit swallows clicks for 50 ms after a drop
  await expect(rows.first()).toContainText('Treasurer');
  expect((await resume(page)).layout.order.leadership).toEqual(['c:tutor', 'c:band']);
});

test('an entry opens in the panel to every field and its points; sections fold; a long resume runs onto a second A4 sheet', async ({ page }) => {
  await start(page);
  const R = page.locator('#p-resume'), P = R.getByRole('complementary', { name: 'Resume sections' }), doc = R.getByRole('article', { name: 'Resume page' });
  await P.getByRole('button', { name: 'President: edit' }).click();
  await P.getByRole('textbox', { name: 'Organisation' }).fill('NUS Jazz Orchestra');
  await expect(doc).toContainText('NUS Jazz Orchestra');
  const pt = P.getByRole('textbox', { name: 'President: point' }).first();
  await pt.click();
  await pt.press('ControlOrMeta+a');
  await P.getByRole('button', { name: 'President: point: bold' }).first().click();
  await expect(doc.locator('.rs-entry li b').first()).toHaveText('Led 40 members');
  await P.getByRole('button', { name: 'Leadership & Activities: fold' }).click();
  await expect(P.getByRole('button', { name: 'President: close' })).toHaveCount(0);
  expect((await resume(page)).layout.collapsed).toEqual(['leadership']);
  await expect(R.locator('.rs-break')).toHaveCount(0);
  // enough points for two sheets: the entry that would cross the foot starts the second
  for (let i = 0; i < 6; i++) await P.getByRole('button', { name: '+ Add Projects' }).click();
  await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('moderated.resume')!);
    r.own.projects = r.own.projects.map((e: object, i: number) => ({ ...e, title: `Project ${i}`, bullets: Array.from({ length: 6 }, (_, j) => ({ id: `b${j}`, text: 'Built and shipped a thing that many people used every single day of the week, twice' })) }));
    localStorage.setItem('moderated.resume', JSON.stringify(r));
  });
  await page.reload();
  await expect(R.locator('.rs-break')).toHaveCount(1);
  const sheet = 297 * 96 / 25.4, top = await doc.evaluate((el) => el.getBoundingClientRect().top);
  for (const box of await doc.locator('.rs-entry').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return [b.top, b.bottom]; }))) {
    expect(Math.floor((box[0] - top) / sheet)).toBe(Math.floor((box[1] - top - 1) / sheet)); // no entry crosses a sheet's foot
  }
});

test('sections are hidden and renamed, in the panel or on the page; contact lines are added, picked, hidden and ordered', async ({ page }) => {
  await start(page);
  const R = page.locator('#p-resume'), P = R.getByRole('complementary', { name: 'Resume sections' }), doc = R.getByRole('article', { name: 'Resume page' });
  await P.getByRole('checkbox', { name: 'Show section Education', exact: true }).uncheck();
  await expect(doc.getByRole('region', { name: 'Education' })).toHaveCount(0);
  expect((await resume(page)).layout.hidden).toEqual(['education']);
  await P.getByRole('checkbox', { name: 'Show section Education', exact: true }).check();
  // a built-in section renamed on the page shows its new title in the panel, and back
  const title = doc.getByRole('textbox', { name: 'Section title: Leadership & Activities' });
  await title.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Activities');
  await page.keyboard.press('Enter');
  await expect(doc.getByRole('region', { name: 'Activities', exact: true })).toBeVisible();
  await expect(P.getByRole('checkbox', { name: 'Show section Activities', exact: true })).toBeVisible();
  expect((await resume(page)).titles).toEqual({ leadership: 'Activities' });
  await P.getByRole('textbox', { name: 'Section title' }).nth(2).fill('');
  await expect(doc.getByRole('region', { name: 'Leadership & Activities' })).toBeVisible();

  // contact: Mobile no. and Email, then an added line whose kind is picked
  const B = P.locator('.rs-contact-box');
  await B.getByRole('textbox', { name: 'Email', exact: true }).fill('tan@u.nus.edu');
  await B.getByRole('button', { name: '+ Add field' }).click();
  await B.getByRole('combobox', { name: 'Website: kind' }).selectOption('github');
  await B.getByRole('textbox', { name: 'GitHub', exact: true }).fill('github.com/tan');
  await expect(doc.locator('.rs-contact')).toContainText('github.com/tan');
  await B.getByRole('checkbox', { name: 'Show Email' }).uncheck();
  await expect(doc.locator('.rs-contact')).not.toContainText('tan@u.nus.edu');
  const rows = B.locator('.rs-contact-rows > li');
  const from = (await rows.nth(2).locator('.rs-handle').boundingBox())!, to = (await rows.nth(0).boundingBox())!;
  await page.mouse.move(from.x + 4, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, from.y - 4, { steps: 3 });
  await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(100); // dnd-kit swallows clicks for 50 ms after a drop
  const c = (await resume(page)).contact;
  expect(c.order[0]).toBe(c.extra[0].id);
  expect(c.hidden).toEqual(['email']);
  await expect(doc.locator('.rs-contact > span').first()).toContainText('github.com/tan');
  // Other: the kind box itself takes the line's name
  await B.getByRole('button', { name: '+ Add field' }).click();
  await B.getByRole('combobox', { name: 'Website: kind' }).selectOption('other');
  await expect(B.getByRole('textbox', { name: 'Field name' })).toBeFocused();
  await page.keyboard.type('Portfolio');
  await expect(rows.last().getByRole('textbox')).toHaveCount(2); // the name and the value, no third box
  await rows.last().getByRole('textbox', { name: 'Portfolio', exact: true }).fill('tan.dev');
  await expect(doc.locator('.rs-contact')).toContainText('tan.dev');
  expect((await resume(page)).contact.extra[1]).toMatchObject({ kind: 'other', label: 'Portfolio', value: 'tan.dev' });
});
