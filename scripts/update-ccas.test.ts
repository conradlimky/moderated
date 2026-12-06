import { describe, expect, it } from 'vitest';
import { isCca, key, merge, parseNusync } from './update-ccas';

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
    expect(isCca({ name: 'Pioneer House', categories: ['Houses'], tags: ['ras'] })).toBe(false);
  });

  it('merges the lists by name, adding tags, keeping NUSync\'s categories', () => {
    expect(key("NUS Students' Business Club")).toBe(key('Students Business Club'));
    const out = merge([{ name: 'NUS Dragon Boat', categories: ['Sports'], tags: [] }], [
      { tag: 'varsity', groups: [{ name: 'Dragon Boat', category: 'Sports' }] },
      { tag: 'ras', groups: [{ name: 'NUS Dragon Boat' }, { name: 'NUS Symphony Orchestra', category: 'Performance' }] },
    ]);
    expect(out).toEqual([
      { name: 'NUS Dragon Boat', categories: ['Sports'], tags: ['varsity', 'ras'] },
      { name: 'NUS Symphony Orchestra', categories: ['Performance'], tags: ['ras'] },
    ]);
  });
});
