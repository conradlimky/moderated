import { describe, expect, it } from 'vitest';
import { key, merge, parseNusync } from './update-ccas';

const PAGE = `<ul class="list-group"><li id="list-group-item_header" class="list-group-item hidden-sm"><div><strong>Join</strong></div></li>
<li class="list-group-item" id="club_1"><h2 class="media-heading header-cg--h4"><a href="/nusbc/club_signup">NUS Students&#39; Business Club</a></h2>
<span class="label label-default label-cg category">Business</span><span class="label label-cg category">Entrepreneur</span></li>
<li class="list-group-item" id="club_2"><h2><a href="/dragonboat/">NUS Dragon Boat</a></h2><span class="category">Sports</span></li></ul>`;

describe('update-ccas', () => {
  it('reads groups, links and categories from a saved NUSync list', () => {
    expect(parseNusync(PAGE)).toHaveLength(2); // the header row is not a group
    const g = parseNusync(PAGE).filter((x) => x.url);
    expect(g.map((x) => x.name)).toEqual(["NUS Students' Business Club", 'NUS Dragon Boat']);
    expect(g[0].categories).toEqual(['Business', 'Entrepreneur']);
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
