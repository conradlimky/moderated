"""Build shared/data/courses.json from an NUSMods moduleInfo dump and check the data against it.

    python3 scripts/courses.py /path/to/moduleInfo.json

Every code the data names, and every undergraduate code a row's pattern (MA3*, GEC*) matches ("x" when it isn't offered this year),
gets its NUSMods title and units ("mcs" only when not 4) and, when NUSMods lists it for one
regular semester only, that semester ("sem"). Codes the data names that NUSMods doesn't have
are reported, so retired or mistyped codes are caught.
"""
import json, glob, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'shared', 'data')
dump = {m['moduleCode']: m for m in json.load(open(sys.argv[1]))}

codes, patterns = set(), set()
def walk(x):
    if isinstance(x, dict):
        for k, v in x.items():
            if k in ('fulfilledBy', 'recommended', 'excludedCodes', 'primaries', 'electives', 'courses', 'doubleCountCodes', 'exempt', 'waives', 'bizElectiveCodes', 'csElectiveCodes', 'csElectiveExtra', 'add', 'ifAny') and isinstance(v, list):
                for c in v:
                    if isinstance(c, str): (patterns if c.endswith('*') else codes).add(c)
            elif k in ('terms', 'moduleCatalog', 'unitCaps') and isinstance(v, dict):
                codes.update(v.keys())
            else: walk(v)
    elif isinstance(x, list):
        for v in x: walk(v)
for f in glob.glob(os.path.join(DATA, '**', '*.json'), recursive=True):
    if f.endswith('courses.json'): continue
    walk(json.load(open(f)))
codes = {c for c in codes if re.fullmatch(r'[A-Z]{2,4}\d{4}[A-Z]{0,2}', c)}
level = lambda c: int(re.search(r'\d', c).group()) if re.search(r'\d', c) else 0
offered = lambda c: any(s['semester'] in (1, 2, 3, 4) for s in dump[c].get('semesterData', []))
# placeholders (exchange credit, UROPS, attachments) are never a plan's pick for a pattern
skip = re.compile(r'exchange|urops?\b|undergraduate research opportunit|professional experience|independent stud|internship|attachment', re.I)
matched = {c for c in dump if level(c) <= 4 and not re.search(r'\d{4}R$', c) and not skip.search(dump[c]['title'])
           and any(c.startswith(p[:-1]) for p in patterns if len(p) > 2)}

CODE = re.compile(r'\b[A-Z]{2,4}\d{4}[A-Z]{0,3}\b')
CLAUSE = re.compile(r'must\b.*?(?=\s*(?:AND|OR)\s*(?:must|\()|\s*\)\s*(?:AND|OR|\)|$)|\s*\)\s*$|$)', re.I | re.S)


def prereq(text):
    """NUSMods' prerequisite sentence as a compact expression: codes joined by | (one of) and & (all
    of), with brackets; U stands for something outside a course plan (an A-level subject, a programme)."""
    if not text: return None
    m = re.search(r'THEN(.*)', text, re.I | re.S)
    body = re.split(r'\bELSE\b', m.group(1) if m else text, flags=re.I)[0]
    # brackets inside a programme's name ((Hons), (2nd Major)) aren't grouping
    body = re.sub(r'\(([^()]*)\)', lambda m: m.group(0) if re.search(r'must', m.group(1), re.I) else m.group(1), body)
    leaves = []

    def leaf(mm):
        clause = mm.group(0)
        codes = [c for c in CODE.findall(clause) if not re.match(r'\d', c)]
        if not codes or not re.match(r'must have completed', clause, re.I): leaves.append('U')
        elif re.search(r'\ball of\b', clause, re.I) and len(codes) > 1: leaves.append('(' + '&'.join(codes) + ')')
        else: leaves.append('(' + '|'.join(codes) + ')' if len(codes) > 1 else codes[0])
        return f' \x00{len(leaves) - 1}\x00 '
    body = CLAUSE.sub(leaf, body)
    out = []
    for tok in re.findall(r'\x00\d+\x00|\(|\)|AND|OR', body, re.I):
        if tok.startswith('\x00'): out.append(leaves[int(tok.strip('\x00'))])
        else: out.append({'AND': '&', 'OR': '|'}.get(tok.upper(), tok))
    expr = ''.join(out)
    # clauses this parser doesn't read (unit counts, year of study) leave empty operands: drop them
    for _ in range(10):
        expr = re.sub(r'\(\)', 'U', re.sub(r'([|&])[|&]+', r'\1', re.sub(r'\(([|&])', '(', re.sub(r'([|&])\)', ')', expr))))
    expr = expr.strip('|&')
    depth = 0
    for ch in expr:
        depth += (ch == '(') - (ch == ')')
        if depth < 0: return None
    if depth: return None
    return expr if CODE.search(expr) else None


# Bridging courses: NUSMods precludes them for students who hold the entry qualification they
# stand in for (an A-level maths or science subject, or a pass in the English proficiency test).
# A student with it is exempt, so a plan reading a course that needs one lists it as waived.
ENTRY = re.compile(r'\b\d{2,5} (?:FURTHER )?(?:MATHEMATICS|PHYSICS|CHEMISTRY|BIOLOGY)\b|PROFICIENCY TEST', re.I)
bridging = {c for c, m in dump.items() if re.match(r'[A-Z]+1\d{3}', c) and not c.startswith('YS')
            and ENTRY.search(m.get('preclusion') or '') and 'economics' not in m['title'].lower()}
codes |= bridging

old = json.load(open(os.path.join(DATA, 'courses.json')))
out, missing = {}, []
for c in sorted(codes | matched):
    m = dump.get(c)
    if not m:
        if c in old: out[c] = old[c]
        if not c.startswith('UE'): missing.append(c)
        continue
    try: units = float(m['moduleCredit'])
    except ValueError: units = 4
    units = int(units) if units == int(units) else units
    sems = sorted({s['semester'] for s in m.get('semesterData', []) if s['semester'] in (1, 2)})
    out[c] = {'name': m['title'], **({'mcs': units} if units != 4 else {}), **({'sem': sems[0]} if len(sems) == 1 else {}),
              **({} if offered(c) else {'x': 1}), **({'b': 1} if c in bridging else {}), **({'pre': pre} if (pre := prereq(m.get('prerequisite'))) else {})}
json.dump(out, open(os.path.join(DATA, 'courses.json'), 'w'), indent=0, ensure_ascii=False, separators=(',', ':'))
print('bridging:', ' '.join(sorted(bridging)))
print(f'{len(out)} courses ({len(codes)} named, {len(matched)} by pattern)')
if missing: print('not in NUSMods:', ' '.join(missing))
