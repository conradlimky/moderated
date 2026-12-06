import { describe, expect, it } from 'vitest';
import { isCca, key, merge, parseNusync, shortName, withFaculties } from './update-ccas';

const item = (id: number, href: string, name: string, line: string) => `<li class="list-group-item" id="club_${id}"><div class="media"><div class="media-body">
<h2 class="media-heading header-cg--h4"><a href="${href}">${name}</a></h2><p class="h5 media-heading grey-element"> ${line} </p>
<span class="badge badge-cg--engage">x3</span></div></div></li>`;
const PAGE = `<ul class="list-group"><li id="list-group-item_header" class="list-group-item hidden-sm"><div><strong>Join</strong></div></li>
${item(1, '/nusbc/club_signup', 'NUS Students&#39; Business Club', 'Student Leadership &amp; Development - Business, Entrepreneur')}
${item(2, '/dragonboat/', 'NUS Dragon Boat', 'Sports - Sports')}
${item(3, '/eusoff/', 'Eusoff Hall', 'Residential Life - Halls')}
${item(4, '/soc/', 'School of Computing', 'NUS Offices - Office')}
${item(5, '/sau/', 'Student Accessibility Unit', 'NUS Offices')}
${item(6, '/aiesec/', 'AIESEC in NUS', 'Student Leadership &amp; Development')}
${item(7, '/t/', 'Office of Student Engagement (Test)', 'Student Leadership &amp; Development - Academic')}</ul>`;

describe('update-ccas', () => {
  it('reads groups, links, parents and categories from a saved NUSync list', () => {
    const g = parseNusync(PAGE);
    expect(g).toHaveLength(7); // the header row is not a group
    expect(g[0]).toMatchObject({ name: "NUS Students' Business Club", parent: 'Student Leadership & Development', categories: ['Business', 'Entrepreneur'] });
    expect(g[0].url).toContain('/nusbc/club_signup');
    expect(g.flatMap((x) => x.categories)).not.toContain('x3'); // badges are counts
  });

  it('leaves out residences, offices and test groups', () => {
    expect(parseNusync(PAGE).filter(isCca).map((x) => x.name)).toEqual(["NUS Students' Business Club", 'NUS Dragon Boat', 'AIESEC in NUS']);
    expect(isCca({ name: 'Pioneer House', categories: ['Houses'], tags: [] })).toBe(false);
  });

  it('merges the lists by name, adding tags, keeping NUSync\'s categories', () => {
    expect(key("NUS Students' Business Club")).toBe(key('Students Business Club'));
    expect(key('NUS Comics & Animation Society')).toBe(key('NUS Comics and Animation Society'));
    const out = merge([{ name: 'NUS Dragon Boat', categories: ['Sports'], tags: [] }], [
      { tag: 'varsity', groups: [{ name: 'Dragon Boat', category: 'Sports' }] },
      { groups: [{ name: 'NUS Dragon Boat', category: 'Other' }, { name: 'NUS Symphony Orchestra', category: 'Performance' }] },
    ]);
    expect(out).toEqual([
      { name: 'NUS Dragon Boat', categories: ['Sports'], tags: ['varsity'] },
      { name: 'NUS Symphony Orchestra', categories: ['Performance'], tags: [] },
    ]);
  });

  it('says NUS for the National University of Singapore', () => {
    expect(shortName('The National University of Singapore History Society')).toBe('NUS History Society');
    expect(shortName('National University of Singapore Medical Society')).toBe('NUS Medical Society');
    expect(shortName('The Photographic Society of the National University of Singapore')).toBe('NUS Photographic Society');
    expect(shortName('Rotaract Club of NUS')).toBe('NUS Rotaract Club');
    expect(shortName('IEEE National University of Singapore Student Branch')).toBe('IEEE NUS Student Branch');
    // two spellings of one group become one
    expect(merge([{ name: 'National University of Singapore Physics Society', categories: ['Academic'], tags: [] }, { name: 'NUS Physics Society', categories: ['Academic'], tags: [] }], [])).toHaveLength(1);
  });

  it('gives a group its faculty (by name or prefix) and the BizAd Club tag', () => {
    const f = [{ name: 'College of Design and Engineering', prefixes: ['CDE - '], groups: ['Electrical and Computer Engineering Club'] },
      { name: 'NUS Business School', groups: ["NUS Students' Business Club", 'NUS Women In Business'], bizad: ["NUS Students' Business Club"] }];
    const out = withFaculties([
      { name: 'CDE - Civil Engineering Club', categories: [], tags: [] }, { name: 'NUS Electrical and Computer Engineering Club', categories: [], tags: [] },
      { name: "NUS Students' Business Club", categories: [], tags: [] }, { name: 'NUS Women In Business', categories: [], tags: [] }, { name: 'NUS Chess', categories: [], tags: [] },
    ], f);
    expect(out.map((g) => [g.faculty ?? null, g.tags])).toEqual([['College of Design and Engineering', []], ['College of Design and Engineering', []],
      ['NUS Business School', ['bizad']], ['NUS Business School', []], [null, []]]);
  });
});
