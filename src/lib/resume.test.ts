import { describe, expect, it } from 'vitest';
import type { Commitment } from './commitments';
import {
  addSection, blankResume, boldParts, build, freshPoint, toggleBold, removeSection, renameSection, isOn, moveEntry, movePoint, moveSection, normalizeResume, ordered, setOn, suggestSkills, termDates, termRange, texEscape, toTex, type ResumeState, type Sources,
} from './resume';

const cm = (id: string, type: Commitment['type'], o: Partial<Commitment> = {}): Commitment => ({ id, name: id, type, terms: ['2025-2026:1'], entries: [], ...o });
const SRC: Sources = {
  name: 'Tan Ah Kow', degrees: [{ name: 'BComp (Hons)', label: 'Computer Science', codes: ['CS2040S', 'CS3244'] }], minors: ['Statistics', 'Economics'], college: 'NUS College', matric: '2025-2026', secondMajor: 'Mathematics',
  modules: [
    { code: 'CS2040S', title: 'Data Structures and Algorithms', units: 4, year: 1, sem: 2 },
    { code: 'CS3244', title: 'Machine Learning', units: 4, year: 3, sem: 1 },
  ],
  commitments: [
    cm('band', 'cca', { name: 'NUS Jazz Band', role: 'President', terms: ['2025-2026:1', '2025-2026:2', '2026-2027:1', '2026-2027:dec'], notes: '- Led 40 members\n- Ran two concerts' }),
    cm('intern', 'work', { name: 'Shopee', role: 'Software Engineering Intern', org: 'Shopee', terms: ['2026-2027:mayjul'] }),
    cm('future', 'committee', { name: 'Orientation', terms: ['2027-2028:1'] }),
    cm('hack', 'competition', { name: 'Hack&Roll 2026', role: 'Winner', terms: ['2025-2026:2'] }),
  ],
  gpa: 4.237, today: '2026-12-07',
};
const section = (r: ReturnType<typeof build>, id: string) => r.find((s) => s.id === id)!;

describe('resume', () => {
  it('turns terms into date ranges from the calendar files', () => {
    expect(termDates('2026-2027:1').from < termDates('2026-2027:1').to).toBe(true);
    expect(termRange(['2025-2026:1', '2026-2027:1'], '2026-12-07')).toBe('Aug 2025 – Dec 2026'); // that semester's exams are over
    expect(termRange(['2025-2026:1', '2026-2027:2'], '2026-12-07')).toBe('Aug 2025 – Present'); // carries on next semester
    expect(termRange(['2025-2026:1', '2026-2027:1'], '2026-11-02')).toBe('Aug 2025 – Present');
    expect(termRange(['2025-2026:2'], '2026-12-07')).toBe('Jan 2026 – May 2026');
    expect(termRange(['2026-2027:mayjul'], '2026-12-07')).toBe('May 2027 – Jul 2027');
    expect(termRange(['2026-2027:dec'], '2026-12-07')).toBe('Dec 2026 – Present');
  });
  it('builds each section from the app\'s data; a commitment once it has begun', () => {
    let r = build(SRC, blankResume());
    const edu = section(r, 'education').entries[0];
    expect(edu.fields.subtitle).toBe('Bachelor of Computing in Computer Science, Second Major in Mathematics, Minors in Statistics and Economics; NUS College');
    expect(edu.fields.dates).toMatch(/^Aug 2025 – May 2029 \(expected\)$/); // the plan ends in Y3, but a degree takes 4 years
    const longer = build({ ...SRC, modules: [...SRC.modules, { code: 'CS4248', title: 'NLP', units: 4, year: 5, sem: 1 }] }, blankResume());
    expect(section(longer, 'education').entries[0].fields.dates).toMatch(/– Dec 2029 \(expected\)$/);
    expect(edu.bullets.map((b) => b.text)).toEqual(['GPA: 4.24 / 5.00']); // GPA is on by default; no relevant modules picked yet
    const lead = section(r, 'leadership').entries;
    expect(lead.map((e) => e.id)).toEqual(['c:band']);
    expect(lead[0].fields).toMatchObject({ title: 'President', subtitle: 'NUS Jazz Band', dates: 'Aug 2025 – Present', location: 'National University of Singapore' });
    expect(lead[0].bullets.map((b) => b.text)).toEqual(['Led 40 members', 'Ran two concerts']);
    expect(section(r, 'experience').entries).toEqual([]); // the internship hasn't begun
    expect(section(r, 'awards').entries[0].fields.title).toBe('Winner');
    r = build(SRC, { ...blankResume(), relevant: ['CS2040S', 'CS3244'] }); // any module in the plan, taken or not
    expect(section(r, 'experience').entries).toEqual([]);
    expect(section(r, 'education').entries[0].bullets.map((b) => b.text)).toEqual(['GPA: 4.24 / 5.00', 'Relevant modules: Data Structures and Algorithms, Machine Learning']);
  });
  it('writes a commitment carried on to the next term as one entry over both', () => {
    const head = (id: string, term: string) => cm(id, 'committee', { name: 'BizConnect', role: 'Events Head', terms: [term] });
    const r = build({ ...SRC, commitments: [head('s1', '2025-2026:1'), head('s2', '2025-2026:2')] }, blankResume());
    const lead = section(r, 'leadership').entries;
    expect(lead).toHaveLength(1);
    expect(lead[0].fields.dates).toBe('Aug 2025 – May 2026');
  });
  it('writes a double degree as one university with a line, dates and modules per degree', () => {
    const src: Sources = {
      ...SRC, secondMajor: undefined, minors: [], college: null,
      degrees: [{ name: 'BComp (Hons)', label: 'Computer Science', codes: ['CS1231S', 'CS2040S'] },
        { name: 'BBA (Hons)', label: 'Business Administration', majors: ['Applied Business Analytics'], codes: ['MKT1705', 'CS2040'] }],
      modules: [...SRC.modules, { code: 'MKT1705A', title: 'Principles of Marketing', units: 4, year: 1, sem: 1 }],
    };
    const r = build(src, { ...blankResume(), relevant: ['CS2040S', 'MKT1705A'] });
    const [nus, bba] = section(r, 'education').entries;
    expect(nus.fields).toMatchObject({ title: 'National University of Singapore', location: 'Singapore', subtitle: 'Bachelor of Computing in Computer Science' });
    expect(nus.bullets.map((b) => b.text)).toEqual(['GPA: 4.24 / 5.00', 'Relevant modules: Data Structures and Algorithms']); // named by both: the home degree's
    expect(bba).toMatchObject({ id: 'edu:nus:2', under: true, fields: { title: '', subtitle: 'Bachelor of Business Administration in Applied Business Analytics', dates: nus.fields.dates } });
    expect(bba.bullets.map((b) => b.text)).toEqual(['Relevant modules: Principles of Marketing']);
    const tex = toTex('Tan', blankResume().contact, r);
    expect(tex).toContain('\\resumeSubheading\n    {National University of Singapore}{Singapore}\n    {Bachelor of Computing in Computer Science}{Aug 2025 --');
    expect(tex).toContain('\\resumeSubSubheading\n    {Bachelor of Business Administration in Applied Business Analytics}{Aug 2025 --');
  });
  it('keeps the student\'s edits and removals when the source changes', () => {
    const s: ResumeState = normalizeResume({ edits: { 'c:band.title': 'Band President', 'c:band.b.n1': '' }, added: { 'c:band': [{ id: 'x', text: 'Raised $5k' }] } }); // an older save: '' removed a point
    expect(s.removed).toEqual(['c:band.b.n1']);
    const changed = { ...SRC, commitments: SRC.commitments.map((c) => (c.id === 'band' ? { ...c, role: 'Vice President', notes: 'Led 50 members\nRan three concerts' } : c)) };
    const e = section(build(changed, s), 'leadership').entries[0];
    expect(e.fields.title).toBe('Band President');
    expect(e.bullets.map((b) => b.text)).toEqual(['Led 50 members', 'Raised $5k']);
    const cleared = { ...s, edits: { ...s.edits, 'c:band.b.n0': '' }, removed: [] }; // text cleared while typing: the point stays, empty
    expect(section(build(changed, cleared), 'leadership').entries[0].bullets.map((b) => b.text)).toEqual(['', 'Ran three concerts', 'Raised $5k']);
  });
  it('makes a GPA or Relevant modules point afresh when its choice changes', () => {
    const s: ResumeState = { ...blankResume(), edits: { 'edu:nus.b.gpa': 'GPA: 5' }, removed: ['edu:nus.b.relevant'], relevant: ['CS2040S'] };
    expect(section(build(SRC, s), 'education').entries[0].bullets.map((b) => b.text)).toEqual(['GPA: 5']);
    const f = freshPoint(freshPoint(s, 'gpa'), 'relevant');
    expect(section(build(SRC, f), 'education').entries[0].bullets.map((b) => b.text)).toEqual(['GPA: 4.24 / 5.00', 'Relevant modules: Data Structures and Algorithms']);
  });
  it('orders and switches entries without touching the content; new entries are on', () => {
    expect(ordered(['a', 'b', 'c'], ['c', 'x'])).toEqual(['c', 'a', 'b']);
    let s = { ...blankResume(), options: { gpa: false, relevant: false } };
    s = moveEntry(s, 'leadership', ['c:future', 'c:band'], 'c:band', 0);
    s = setOn(s, 'leadership', 'c:future', false);
    expect(isOn(s, 'leadership', 'c:future')).toBe(false);
    expect(isOn(s, 'leadership', 'c:new')).toBe(true);
    s = moveSection(s, 'skills', 1);
    const r = build({ ...SRC, today: '2030-01-01' }, s); // every commitment has begun
    expect(r.map((x) => x.id)).toEqual(['education', 'skills', 'experience', 'leadership', 'awards', 'projects']);
    expect(section(r, 'leadership').entries.map((e) => [e.id, e.on])).toEqual([['c:band', true], ['c:future', false]]);
    expect(s.edits).toEqual({});
  });
  it('reorders an entry\'s points, generated or the student\'s own', () => {
    const lead = () => section(build(SRC, s), 'leadership').entries[0];
    let s = blankResume();
    s = movePoint(s, 'leadership', lead(), lead().bullets[1].id, 0);
    expect(lead().bullets.map((b) => b.text)).toEqual(['Ran two concerts', 'Led 40 members']);
    expect(s.points['c:band']).toHaveLength(2);
    s = { ...s, own: { ...s.own, projects: [{ id: 'p', title: 'App', subtitle: '', dates: '', location: '', bullets: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] }] } };
    const own = section(build(SRC, s), 'projects').entries[0];
    expect(movePoint(s, 'projects', own, 'b', 0).own.projects[0].bullets.map((b) => b.text)).toEqual(['B', 'A']);
  });
  it('adds, titles and deletes a section of the student\'s own, kept when saved', () => {
    let s = renameSection(addSection(blankResume(), 'x:v'), 'x:v', 'Volunteering');
    s = { ...s, own: { ...s.own, 'x:v': [{ id: 'e', title: 'Tutor', subtitle: 'NUS', dates: '', location: '', bullets: [] }] } };
    const sec = build(SRC, s).find((x) => x.id === 'x:v')!;
    expect(sec).toMatchObject({ title: 'Volunteering', custom: true });
    expect(sec.entries.map((e) => e.fields.title)).toEqual(['Tutor']);
    const back = normalizeResume(JSON.parse(JSON.stringify(s)));
    expect(back.custom).toEqual([{ id: 'x:v', title: 'Volunteering' }]);
    expect(back.own['x:v'][0].title).toBe('Tutor');
    expect(back.layout.sections.at(-1)).toBe('x:v');
    expect(toTex('Tan', s.contact, build(SRC, s))).toContain('\\section{Volunteering}');
    s = removeSection(s, 'x:v');
    expect(s.custom).toEqual([]);
    expect(build(SRC, s).map((x) => x.id)).not.toContain('x:v');
  });
  it('suggests skills from module titles', () => {
    expect(suggestSkills(SRC.modules)).toEqual(['Data Structures & Algorithms', 'Machine Learning']);
  });
  it('puts skills on a line per group, in the order first picked; an older edited Skills line becomes the student\'s skills', () => {
    const s: ResumeState = { ...blankResume(), skills: ['Machine Learning', 'Python', 'Programming', 'Figma'], skillGroups: { Python: 'Languages', Figma: ' ' } };
    expect(section(build(SRC, s), 'skills').entries.map((e) => [e.id, e.fields.title, e.fields.subtitle])).toEqual([
      ['skills:Data & AI', 'Data & AI', 'Machine Learning'], ['skills:Languages', 'Languages', 'Python'], ['skills:Computing', 'Computing', 'Programming'], ['skills:Skills', 'Skills', 'Figma']]);
    const old = normalizeResume({ skills: ['A'], edits: { 'skills.subtitle': 'Python, SQL,  Python', 'c:band.title': 'X' } });
    expect([old.skills, old.edits]).toEqual([['Python', 'SQL'], { 'c:band.title': 'X' }]);
  });
  it('makes selected words of a point bold, or not, with ** marks', () => {
    expect(boldParts('Cut costs by **30%** in **Q1**')).toEqual([{ text: 'Cut costs by ', bold: false }, { text: '30%', bold: true }, { text: ' in ', bold: false }, { text: 'Q1', bold: true }]);
    expect(boldParts('a ** b')).toEqual([{ text: 'a ** b', bold: false }]); // unclosed: only text
    expect(toggleBold('Cut costs by 30%', 13, 16)).toBe('Cut costs by **30%**');
    expect(toggleBold('Cut costs by **30%**', 13, 16)).toBe('Cut costs by 30%');
    expect(toggleBold('Cut **costs** by 30%', 0, 9)).toBe('**Cut costs** by 30%'); // partly bold: all bold
    expect(toggleBold('Cut costs by 30%', 6, 6)).toBe('Cut **costs** by 30%'); // nothing selected: the word at the cursor
    expect(toggleBold('Cut  by', 4, 4)).toBe('Cut  by'); // between spaces: no word
  });
  it('reads saved data, leaving out anything malformed', () => {
    const s = normalizeResume({ contact: { email: 'a@b.c', phone: 3 }, layout: { sections: ['skills', 'nope'], order: { education: ['x', 1] } }, own: { projects: [{ id: 'p', title: 'App', bullets: [{ id: 'b', text: 'Built' }, 2] }] } });
    expect(s.contact).toEqual({ email: 'a@b.c', phone: '', extra: [], order: [], hidden: [] });
    // an older save's links text becomes one field per link, each of its kind
    expect(normalizeResume({ contact: { links: 'linkedin.com/in/tan, github.com/tan\ntan.dev' } }).contact.extra.map((f) => [f.kind, f.value]))
      .toEqual([['linkedin', 'linkedin.com/in/tan'], ['github', 'github.com/tan'], ['website', 'tan.dev']]);
    expect(s.layout.sections[0]).toBe('skills');
    expect(s.layout.sections).toHaveLength(6);
    expect(s.layout.order.education).toEqual(['x']);
    expect(s.own.projects[0]).toEqual({ id: 'p', title: 'App', subtitle: '', dates: '', location: '', bullets: [{ id: 'b', text: 'Built' }] });
  });
  it('escapes text for LaTeX and writes the Jake\'s Resume structure', () => {
    expect(texEscape('R&D 50% $5 #1 a_b {x} ~ ^ \\ Aug – May')).toBe('R\\&D 50\\% \\$5 \\#1 a\\_b \\{x\\} \\textasciitilde{} \\textasciicircum{} \\textbackslash{} Aug -- May');
    expect(texEscape('“Best” team’s demo… a<b>c\u00a0d')).toBe("``Best'' team's demo\\ldots{} a\\textless{}b\\textgreater{}c d");
    const tex = toTex('Tan & Co', { email: 'a@b.c', phone: '9123 4567', extra: [{ id: 'l', kind: 'linkedin', label: '', value: 'linkedin.com/in/tan' }, { id: 'e', kind: 'github', label: '', value: '' }], order: [], hidden: [] }, build(SRC, { ...blankResume(), skills: ['C++', 'R&D', 'Programming'], own: { ...blankResume().own, projects: [{ id: 'p', title: 'App', subtitle: '', dates: '', location: '', bullets: [{ id: 'b', text: 'Grew users **50%**' }] }] } }));
    expect(tex).toContain('\\textbf{\\Huge \\scshape Tan \\& Co}');
    expect(tex).toContain('\\faPhone~9123 4567 $|$ \\faEnvelope~a@b.c $|$ \\faLinkedin~linkedin.com/in/tan');
    expect(tex).not.toContain('faGithub'); // an empty field is left out
    expect(tex).toContain('\\usepackage{fontawesome5}');
    expect(tex).toContain('\\resumeSubheading\n    {President}{Aug 2025 -- Present}\n    {NUS Jazz Band}{National University of Singapore}');
    expect(tex).toContain('\\resumeItem{Led 40 members}');
    expect(tex).toContain('\\section{Skills}');
    expect(tex).toContain('\\textbf{Skills}{: C++, R\\&D} \\\\\n    \\textbf{Computing}{: Programming}');
    expect(tex).toContain('\\resumeItem{Grew users \\textbf{50\\%}}');
    expect(tex).not.toContain('\\section{Experience}'); // empty sections are left out
    expect(tex).toContain('jakegut/resume');
  });
});
