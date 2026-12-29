// Explore: everything at first, narrowed by the search and the filters; every programme type lists
// its programmes A to Z; the Global pathways cards open their
// details, and the NOC card has no waiver line. Port of legacy explore.py / pathways.py / progress.py.
import { expect, test } from './helpers';

const filters = async (page: import('@playwright/test').Page, show: string) => {
  const P = page.locator('#p-explore');
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: show }).click();
  await P.getByRole('button', { name: 'Filters' }).click();
  return P;
};

test('nothing shows until a kind is pressed; the search and the filters narrow it', async ({ page }) => {
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  const show = (name: string) => P.getByRole('group', { name: 'Show' }).getByRole('button', { name }).click();
  const programmes = P.locator('ul[aria-label="Programmes"] > li'), ccas = P.locator('ul[aria-label="CCAs"] > li');
  await expect(P.getByLabel('Search Explore')).toHaveAttribute('placeholder', 'Explore degrees, modules and extracurriculars');
  await expect(P.locator('.explore-list > li')).toHaveCount(0);
  await expect(P.getByRole('status')).toHaveCount(0);
  await show('Degrees');
  await show('Extracurriculars');
  await expect(programmes).not.toHaveCount(0);
  await expect(ccas).not.toHaveCount(0);
  await P.getByLabel('Search Explore').fill('dragon boat');
  await expect(programmes).toHaveCount(0);
  await expect(ccas).not.toHaveCount(0);
  await P.getByLabel('Search Explore').fill('zzzz');
  await expect(P.getByRole('status').filter({ hasText: 'No matches' })).toBeVisible();
  await P.getByLabel('Search Explore').fill('');
  await show('Extracurriculars');
  await P.getByRole('button', { name: 'Filters' }).click();
  await expect(ccas).toHaveCount(0);
  await expect(P.getByRole('group', { name: 'CCA type' })).toHaveCount(0);
  await show('Extracurriculars');
  await show('Degrees');
  await expect(programmes).toHaveCount(0);
  // no halls, houses or colleges; a residence filter shows only that residence's groups
  const types = await P.locator('ul[aria-label="CCAs"] > li span.uppercase').allInnerTexts();
  for (const k of ['HALLS', 'HOUSES', 'RESIDENTIAL COLLEGES', 'OFFICE']) expect(types).not.toContain(k);
  await P.getByRole('group', { name: 'Residence' }).getByRole('button', { name: 'Tembusu College' }).click();
  await expect(ccas).not.toHaveCount(0);
  expect(new Set(await ccas.locator('p.text-muted').first().allInnerTexts())).toEqual(new Set(['Tembusu College']));
  await P.getByRole('group', { name: 'Residence' }).getByRole('button', { name: 'Tembusu College' }).click();
  // a group is in only the categories it has (Kindle once stayed in every one)
  const cats = P.getByRole('group', { name: 'CCA type' });
  await cats.getByRole('button', { name: 'Mentorship', exact: true }).click();
  await expect(ccas.locator("h2", { hasText: /^Kindle$/ })).toHaveCount(1);
  await cats.getByRole('button', { name: 'Mentorship', exact: true }).click();
  await cats.getByRole('button', { name: 'Sports', exact: true }).click();
  await expect(ccas.locator("h2", { hasText: /^Kindle$/ })).toHaveCount(0);
});

test('every programme type is sorted A to Z', async ({ page }) => {
  await page.goto('/#explore');
  const P = await filters(page, 'Degrees');
  const kinds = P.getByRole('group', { name: 'Degree type' }).getByRole('button');
  const n = await kinds.count();
  expect(n).toBeGreaterThan(1);
  for (let i = 0; i < n; i++) {
    await kinds.nth(i).click();
    await expect(kinds.nth(i)).toHaveAttribute('aria-pressed', 'true');
    const items = await P.locator('ul[aria-label="Programmes"] > li').evaluateAll((els) => els.map((e) => [+getComputedStyle(e).order,
      ((e.querySelector('h3,h2,[class*=font-semibold]') ?? e) as HTMLElement).innerText.split('\n')[0]] as [number, string]));
    const titles = items.some(([o]) => o) ? [...items].sort((a, b) => a[0] - b[0]).map(([, t]) => t) : items.map(([, t]) => t);
    expect(titles.length, await kinds.nth(i).innerText()).toBeGreaterThan(0);
    expect(titles, await kinds.nth(i).innerText()).toEqual([...titles].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0)));
    await kinds.nth(i).click();
  }
});

test('Global pathways: details open and close; the NOC card has no waiver line', async ({ page }) => {
  await page.goto('/#explore');
  const P = await filters(page, 'Degrees');
  await P.getByRole('group', { name: 'Degree type' }).getByRole('button', { name: 'Global pathways' }).click();
  const cards = P.locator('ul[aria-label="Programmes"] > li');
  await expect(cards).not.toHaveCount(0);
  const titles = await cards.allInnerTexts();
  for (const t of ['NOC', 'GEx', 'SEP', 'SIIP', 'IEx']) expect(titles.join('\n'), t).toContain(t);
  await expect(cards.filter({ hasText: 'NUS Overseas Colleges' }).getByText('Waives')).toHaveCount(0);
  await P.getByRole('button', { name: /^View details for/ }).first().click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
});

test('a module code in a programme\'s details opens the module, with its reviews and where they come from', async ({ page }) => {
  // NUSMods is not reached in tests: the reviews still show
  await page.route('https://api.nusmods.com/**', (r) => r.abort());
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Degrees' }).click();
  await P.getByRole('button', { name: 'View details for Accountancy' }).click();
  await page.getByRole('button', { name: 'ACC1701 details' }).first().click();
  const module = page.locator('[role="dialog"]').filter({ hasText: 'Accounting for Decision Makers' }).last();
  const reviews = module.getByRole('region', { name: 'Reviews' });
  for (const part of ['About', 'Assessment', 'Workload', 'Difficulty', 'Expected grade', 'Tips']) await expect(reviews.getByText(part, { exact: true })).toBeVisible();
  await expect(reviews.getByRole('img', { name: /^Workload \d(\.\d)? out of 5$/ })).toBeVisible();
  await expect(reviews.getByRole('link', { name: 'BizAd Club' })).toHaveAttribute('href', /nusbizadclub\.com\/bizipedia\/course-reviews\/acc1701/);
  await page.keyboard.press('Escape');
});

test('Modules lists every module, each section as its own card with its professors and reviews', async ({ page }) => {
  await page.route('https://api.nusmods.com/**', (r) => r.abort());
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Modules' }).click();
  await expect(P.locator('ul[aria-label="Programmes"]')).toHaveCount(0);
  const cards = P.locator('ul[aria-label="Modules"] > li');
  await expect(cards).not.toHaveCount(0);
  await P.getByLabel('Search Explore').fill('ACC1701');
  await expect(cards.locator('h2')).toHaveText(['A', 'B', 'C', 'D', 'E', 'XA', 'XB', 'XC', 'XD'].map((l) => `ACC1701${l} Accounting for Decision Makers`));
  await P.getByRole('button', { name: 'Filters' }).click();
  await expect(P.getByRole('group', { name: 'Degree type' })).toHaveCount(0);
  await P.getByRole('group', { name: 'Module type' }).getByRole('button', { name: '2000' }).click();
  await expect(cards).toHaveCount(0);
  await P.getByRole('group', { name: 'Module type' }).getByRole('button', { name: '2000' }).click();
  await cards.first().getByRole('button', { name: /View details/ }).click();
  await expect(page.getByRole('region', { name: 'Reviews' })).toBeVisible();
  await page.keyboard.press('Escape');
  await P.getByLabel('Search Explore').fill('ngn2001');
  await expect(cards.locator('h2')).toHaveText(['A', 'B', 'C', 'F', 'G', 'H', 'I', 'J'].map((l) => `NGN2001${l} Global Narratives`));
  await P.getByRole('button', { name: 'View details for NGN2001I Global Narratives' }).click();
  await expect(page.getByRole('region', { name: 'Professors' })).toContainText('Emily Dalton');
  await expect(page.getByRole('region', { name: 'Reviews' }).getByRole('img', { name: /^Teaching / })).toBeVisible();
});

test('each kind shows a page of cards at a time; modules carry their tags and filter by them', async ({ page }) => {
  await page.route('https://api.nusmods.com/**', (r) => r.abort());
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  const show = (name: string) => P.getByRole('group', { name: 'Show' }).getByRole('button', { name }).click();
  await show('Degrees');
  const programmes = P.locator('ul[aria-label="Programmes"] > li');
  await expect(programmes).toHaveCount(60);
  await P.getByRole('button', { name: 'Show more degrees' }).click();
  await expect(programmes).not.toHaveCount(60);
  await show('Degrees');
  await show('Extracurriculars');
  await expect(P.locator('ul[aria-label="CCAs"] > li')).toHaveCount(60);
  await expect(P.getByRole('button', { name: 'Show more extracurriculars' })).toBeVisible();
  await show('Extracurriculars');
  await show('Modules');
  const cards = P.locator('ul[aria-label="Modules"] > li');
  await P.getByLabel('Search Explore').fill('ACC1701');
  await expect(cards.first().getByRole('list', { name: 'Tags' })).not.toContainText('Sections');
  await P.getByLabel('Search Explore').fill('');
  await P.getByRole('button', { name: 'Filters' }).click();
  await P.getByRole('group', { name: 'Module type' }).getByRole('button', { name: 'Bridging' }).click();
  await expect(cards).not.toHaveCount(0);
  for (const t of await cards.getByRole('list', { name: 'Tags' }).allInnerTexts()) expect(t).toContain('Bridging');
  await P.getByRole('group', { name: 'Module type' }).getByRole('button', { name: 'Bridging' }).click();
  await P.getByLabel('Degree').selectOption('Computer Science');
  await expect(cards.locator('h2', { hasText: /^CS2040S / })).toHaveCount(1);
});

test('the filters open only once a kind shows, with one faculty list for every kind', async ({ page }) => {
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  await expect(P.getByRole('button', { name: 'Filters' })).toBeDisabled();
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Extracurriculars' }).click();
  await P.getByRole('button', { name: 'Filters' }).click();
  const faculties = P.getByRole('group', { name: 'Faculty' }).getByRole('button');
  await expect(faculties.filter({ hasText: 'Duke-NUS Medical School' })).toHaveCount(1); // a module faculty, listed for CCAs too
  const all = await faculties.allInnerTexts();
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Degrees' }).click();
  expect(await faculties.allInnerTexts()).toEqual(all);
  // a faculty with no CCAs and no degrees: no cards
  await faculties.filter({ hasText: 'Duke-NUS Medical School' }).click();
  await expect(P.locator('.explore-list > li')).toHaveCount(0);
  await expect(P.getByRole('status').filter({ hasText: 'No matches' })).toBeVisible();
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Degrees' }).click();
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Extracurriculars' }).click();
  await expect(P.getByRole('group', { name: 'Filters' })).toHaveCount(0);
  await expect(P.getByRole('button', { name: 'Filters' })).toBeDisabled();
});

test('a search with nothing pressed looks in every kind and presses the ones it finds something in', async ({ page }) => {
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  const pressed = P.getByRole('group', { name: 'Show' }).locator('button[aria-pressed="true"]');
  await P.getByLabel('Search Explore').fill('dragon boat');
  await expect(pressed).toHaveText(['Extracurriculars']);
  await P.getByLabel('Search Explore').fill('CS2040');
  await expect(pressed).toHaveText(['Modules']);
  await P.getByLabel('Search Explore').fill('');
  await expect(pressed).toHaveCount(0);
  // once the student presses one, the search leaves the buttons alone
  await P.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Degrees' }).click();
  await P.getByLabel('Search Explore').fill('dragon boat');
  await expect(pressed).toHaveText(['Degrees']);
});

test('residences are one filter for every kind: a residence\'s own modules, NUS-wide for the rest', async ({ page }) => {
  await page.goto('/#explore');
  const P = page.locator('#p-explore');
  const show = (name: string) => P.getByRole('group', { name: 'Show' }).getByRole('button', { name }).click();
  await show('Modules');
  await show('Degrees');
  await P.getByRole('button', { name: 'Filters' }).click();
  const faculty = P.getByRole('group', { name: 'Faculty' });
  for (const f of ['NUS College', 'Residential Colleges', 'Yale-NUS College']) await expect(faculty.getByRole('button', { name: f, exact: true })).toHaveCount(0);
  const residence = P.getByRole('group', { name: 'Residence' });
  for (const r of ['Pioneer House', 'Helix House', 'NUS College']) await expect(residence.getByRole('button', { name: r, exact: true })).toHaveCount(1);
  await residence.getByRole('button', { name: 'Tembusu College', exact: true }).click();
  const modules = P.locator('ul[aria-label="Modules"] > li');
  await expect(modules).not.toHaveCount(0);
  await expect(P.locator('ul[aria-label="Programmes"] > li')).toHaveCount(0);
  for (const t of await modules.locator('p.text-muted').first().allInnerTexts()) expect(t).toBe('Tembusu College');
  await residence.getByRole('button', { name: 'Tembusu College', exact: true }).click();
  await residence.getByRole('button', { name: 'NUS-wide' }).click();
  await P.getByLabel('Search Explore').fill('NTW2');
  await expect(modules).toHaveCount(0);
  await expect(P.locator('ul[aria-label="Programmes"] > li')).toHaveCount(0);
  await P.getByLabel('Search Explore').fill('');
  await expect(P.locator('ul[aria-label="Programmes"] > li')).not.toHaveCount(0);
});
