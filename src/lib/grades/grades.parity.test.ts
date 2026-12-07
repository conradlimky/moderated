/** The Grade Predictor's logic against legacy/grade-predictor/moderated.html, run on the same
 * generated inputs. Goes with legacy/ in the final cleanup; grades.test.ts keeps fixed cases. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ayShort, ayStart, esc, hash } from '@shared/common';
import { legacyFile, load, scriptOf, section } from '../testing/legacy';
import { GRADES, PhiInv, Phi, ZC, erf } from './curve';
import { eraserParts, curveSvg, ringSvg, rulerSvg } from './draw';
import { auThrough, gpaOf, termMods, cgpaThrough } from './gpa';
import { buildModule, cohortOf, guessScheme, semInfo, type ModDetail } from './scheme';
import { modGrade, stats } from './stats';
import { suCheck, suWarn } from './su';
import { syncModules } from './sync';
import { nowTerm, termKey } from './terms';
import type { Assessment, GradeMod, GradesState } from './types';

const SRC = scriptOf(legacyFile('grade-predictor/moderated.html'));

// a seeded generator, so every run checks the same cases
let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
let ids = 0;
const nextId = () => `id${++ids}`;

const CODES = ['CS1010', 'CS2030S', 'MA2001', 'GEA1000', 'ACC1701', 'CS3230', 'EL1101E', 'ST2334', 'CS4248', 'PL1101E', 'BT2102', 'HSI1000'];
const NAMES = ['Final exam', 'Midterm', 'Tutorial participation', 'Labs', 'Project', 'Quiz', 'Essay', 'Assignment 1'];
const blank = () => (rnd() < 0.5 ? '' : undefined);
const assess = (): Assessment => {
  const max = pick([100, 100, 40, 25, '']);
  const mx = +max || 100;
  return {
    id: nextId(), name: pick(NAMES), w: pick([10, 15, 20, 25, 30, 40, 0, '5']),
    s: rnd() < 0.45 ? +(rnd() * mx).toFixed(1) : '', max,
    mean: rnd() < 0.3 ? +(mx * (0.4 + rnd() * 0.5)).toFixed(1) : '', sd: rnd() < 0.2 ? +(mx * 0.1).toFixed(1) : (blank() ?? ''),
    _m: rnd() < 0.8 ? pick([58, 63, 74, 75, 82, 85]) : undefined,
  };
};
const AYS = ['2023-2024', '2024-2025', '2025-2026', '2026-2027', '2027-2028'];
const mod = (): GradeMod => ({
  id: nextId(), code: pick(CODES), title: 'T', units: pick([4, 4, 4, 2, 6, 8]), faculty: '',
  ay: pick(AYS), sem: pick([1, 2, 3, 4]),
  semInfo: rnd() < 0.5 ? [{ sem: 1, n: pick([null, 40, 250, 800]), exam: true }, { sem: 2, n: pick([null, 120]), exam: false }] : [],
  mode: rnd() < 0.85 ? 'letter' : 'cscu', suEligible: pick([true, false, null, null]), su: rnd() < 0.4,
  cohort: pick(['', '', 150, '1', 'x']), sd: pick([15, 15, 10, 22]), target: pick(GRADES.slice(0, 10).map((g) => g.g)),
  actual: rnd() < 0.2 ? pick(GRADES.map((g) => g.g)) : '', showSD: false,
  assess: Array.from({ length: 1 + Math.floor(rnd() * 5) }, assess),
});
const state = (): GradesState => ({
  prior: { gpa: '', units: '' }, mods: Array.from({ length: 2 + Math.floor(rnd() * 9) }, mod), view: 'home', disp: 'raw',
  preSU: rnd() < 0.3, rho: pick([0.5, 0.5, 0, 0.9]), term: { ay: pick(AYS), sem: pick([1, 2]) }, matric: pick(['2024-2025', '2025-2026']),
  suPlan: rnd() < 0.5 ? { 1: pick(['', 4, '8']), 2: pick(['', 4]) } : {},
});

/** The legacy script's logic, bound to a state S and a fake board of the given width. */
const legacy = (S: GradesState, width = 900) => {
  const boxes: Record<string, { clientWidth: number; innerHTML: string }> = { '#homesvg': { clientWidth: width, innerHTML: '' }, '#modsvg': { clientWidth: width, innerHTML: '' } };
  const prelude = section(SRC, '/* ================= curve constants', '/* ================= utils')
    + 'const isNum=v=>v!==\'\'&&v!==null&&v!==undefined&&!isNaN(+v);const r1=x=>Math.round(x*10)/10, r2=x=>Math.round(x*100)/100;const fmt=(x,d=1)=>isFinite(x)?(+x).toFixed(d):\'—\';const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);';
  return load<Record<string, (...a: unknown[]) => unknown> & { boxes: typeof boxes }>(SRC,
    ['SEMS', 'SEM_RANK', 'semName', 'nowTerm', 'termKey', 'termLabel', 'NOW', 'AY0', 'ayList', 'yearOf', 'levelOf', 'SU_Y1', 'suBlock', 'suCheck', 'SUV', 'isSU', 'SUR', 'refreshSU', 'suWarn',
      'semInfo', 'defs', 'norm', 'guessScheme', 'mkAssess', 'buildModule', 'cohortOf', 'maxOf', 'meanOf', 'stats', 'modGrade', 'gpaOf', 'auThrough', 'cgpaThrough',
      'termMods', 'drawHome', 'drawModBoard', 'pinSVG', 'eraserTitle', 'suCard', 'LEDGER', 'rdj', 'wrj', 'ayOfYear', 'syncModules'],
    { S, boxes, ayStart, ayShort, hash, esc, uid: nextId, found: (s: string) => `[${s}]`, $: (q: string) => boxes[q] ?? null, save: () => {}, enrich: () => {} },
    ['stats', 'modGrade', 'gpaOf', 'auThrough', 'cgpaThrough', 'suCheck', 'refreshSU', 'suWarn', 'semInfo', 'guessScheme', 'buildModule', 'cohortOf',
      'drawHome', 'drawModBoard', 'eraserTitle', 'suCard', 'syncModules', 'erf', 'Phi', 'PhiInv', 'ZC', 'GRADES', 'boxes'], prelude);
};

/** Removes the id fields, which are random in the legacy code. */
const noIds = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (k, v) => (k === 'id' ? undefined : v)));
const ctxOf = (S: GradesState) => { const su = suCheck(S, nowTerm().ay); return { su, ctx: { rho: S.rho, valid: su.valid } }; };

describe('curve maths match the legacy code', () => {
  it('erf, Phi, PhiInv and the cut-offs', () => {
    const L = legacy(state());
    for (let x = -4; x <= 4; x += 0.137) { expect(erf(x)).toBe((L.erf as (x: number) => number)(x)); expect(Phi(x)).toBe((L.Phi as (x: number) => number)(x)); }
    for (const p of [0, 1e-6, 0.01, 0.02425, 0.1, 0.5, 0.77, 0.97575, 0.999, 1]) expect(PhiInv(p)).toBe((L.PhiInv as (x: number) => number)(p));
    expect(ZC).toEqual(L.ZC);
    expect(GRADES).toEqual(L.GRADES);
  });
});

describe('the model, S/U, GPA and AU match the legacy code', () => {
  beforeEach(() => { seed = 7; });
  it('on 300 generated states', () => {
    for (let t = 0; t < 300; t++) {
      const S = state();
      const L = legacy(S);
      L.refreshSU();
      const { su, ctx } = ctxOf(S);
      const lsu = L.suCheck() as { valid: Set<string> } & Record<string, unknown>;
      expect({ ...su, valid: [...su.valid] }).toEqual({ ...lsu, valid: [...lsu.valid] });
      for (const m of S.mods) {
        const mine = stats(m, S.rho), theirs = L.stats(m) as ReturnType<typeof stats>;
        if (!mine || !theirs) expect(mine).toBe(theirs);
        else {
          const { need, rem, ...a } = mine;
          const { need: need2, rem: rem2, ...b } = theirs;
          expect(a).toEqual(b);
          expect(rem).toEqual(rem2);
          for (let i = 0; i < GRADES.length - 1; i++) expect(need(i)).toBe(need2(i));
        }
        expect(modGrade(m, S.rho)).toEqual(L.modGrade(m));
        expect(cohortOf(m)).toBe(L.cohortOf(m));
        const base = gpaOf(S.mods, true, ctx).v;
        const html = suWarn(m, su, base, S.rho).map((w) => `<span class="suw ${w.cls}" title="${esc(w.title)}">⚠ ${w.text}</span>`).join('');
        expect(html).toBe(L.suWarn(m));
      }
      for (const preSU of [true, false]) expect(gpaOf(S.mods, preSU, ctx)).toEqual(L.gpaOf(S.mods, preSU));
      for (const ay of AYS) for (const sem of [1, 2, 3, 4]) {
        expect(auThrough(S.mods, ay, sem, ctx)).toEqual(L.auThrough(ay, sem));
        expect(cgpaThrough(S.mods, ay, sem, S.preSU, ctx)).toEqual(L.cgpaThrough(ay, sem, S.preSU));
      }
    }
  });
});


/** Colours written the legacy way (#10131d, var(--mute), rgba(255,91,26,.2)) and the token way
 * (rgb(var(--ink)), rgb(var(--pin) / .2)) read as one: the drawings use src/styles/tokens.css now. */
const TOKEN_HEX: Record<string, string> = { '10131d': 'ink', ff5b1a: 'pin', '2143c0': 'felt', c93d06: 'pin-d', '5d6477': 'muted', dfe3ec: 'line', '17308f': 'felt-d',
  ffb08a: 'pin-l', c0261a: 'bad', '0c7a47': 'ok', '4a68e6': 'felt-l', f3f5fa: 'canvas', eef1f8: 'canvas', '0d0f16': 'tag' };
const TOKEN_RGB: Record<string, string> = { '16,19,29': 'ink', '255,91,26': 'pin', '238,241,248': 'canvas', '33,67,192': 'felt', '93,100,119': 'muted', '13,15,22': 'tag' };
const RENAMED: Record<string, string> = { mute: 'muted', soft: 'canvas', card: 'paper', accent: 'pin' };
const colours = (s: string) => s
  .replace(/rgb\(var\(--([\w-]+)\)(?: \/ ([\d.]+))?\)/g, (_, n, a) => `{${n}${a ? '/' + +a : ''}}`)
  .replace(/var\(--([\w-]+)\)/g, (all, n) => (/^(felt|pin|ink|mute|muted|line|soft|canvas|card|paper|ok|bad|accent)/.test(n) ? `{${RENAMED[n] ?? n}}` : all))
  .replace(/#([0-9a-f]{6})\b/gi, (all, h) => (TOKEN_HEX[h.toLowerCase()] ? `{${TOKEN_HEX[h.toLowerCase()]}}` : all))
  .replace(/rgba\((\d+\s*,\s*\d+\s*,\s*\d+)\s*,\s*([\d.]+)\)/g, (all, c, a) => (TOKEN_RGB[c.replace(/\s/g, '')] ? `{${TOKEN_RGB[c.replace(/\s/g, '')]}/${+a}}` : all));

describe('drawings match the legacy markup', () => {
  beforeEach(() => { seed = 11; });
  it('the ruler, the bell curve, the S/U ring and the eraser', () => {
    for (let t = 0; t < 120; t++) {
      const S = state();
      const width = pick([320, 480, 599, 600, 900, 1140]);
      const L = legacy(S, width);
      L.refreshSU();
      const { su, ctx } = ctxOf(S);
      L.drawHome();
      const items = termMods(S.mods, S.term.ay, S.term.sem).flatMap((m) => {
        const g = modGrade(m, S.rho);
        return g.kind === 'cscu' || !g.g ? [] : [{ m, g, su: !!m.su && ctx.valid.has(m.id) && !S.preSU }];
      });
      expect(colours(rulerSvg(width, items, cgpaThrough(S.mods, S.term.ay, S.term.sem, S.preSU, ctx).v))).toBe(colours(L.boxes['#homesvg'].innerHTML));
      for (const m of S.mods.slice(0, 3)) {
        L.drawModBoard(m, L.stats(m));
        const st = stats(m, S.rho);
        expect(colours(curveSvg(width, st, (st && st.n) || cohortOf(m) || 200))).toBe(colours(L.boxes['#modsvg'].innerHTML));
      }
      const card = L.suCard() as string;
      expect(colours(card)).toContain(colours(ringSvg(su)));
      const used = su.y1 + su.later, { worn, shavings } = eraserParts(used);
      expect(colours(L.eraserTitle(used) as string)).toBe(colours(`<div class="eraser" aria-label="S/U"><span class="rub l"></span><span class="sleeve">[S/U]</span><span class="rub r" style="width:${worn}px"></span>${shavings}</div>`));
    }
  });
});

describe('new mods match the legacy code', () => {
  const details: (ModDetail | null)[] = [
    null,
    { title: 'Programming', moduleCredit: '4', faculty: 'Computing', workload: [2, 1, 1, 3, 3], attributes: { su: true },
      semesterData: [{ semester: 1, examDate: 'x', timetable: [{ lessonType: 'Lecture', classNo: '1', size: 300 }, { lessonType: 'Tutorial', classNo: 'T1', size: 20 }] }, { semester: 2 }] },
    { title: 'Essay mod', moduleCredit: 'x', description: 'Includes an essay, a presentation and group work. Midterm too.', gradingBasisDescription: 'Graded' },
    { title: 'Biz', description: 'Assessment: Class participation 20%, Group project (30%), Final exam - 50%', moduleCredit: '4' },
    { title: 'CS/CU', gradingBasisDescription: 'Completed Satisfactory/Completed Unsatisfactory', workload: [0, 0, 0, 10, 0] },
    { title: 'Labs', workload: [2, 0, 3, 5, 2], description: 'problem set and quiz', semesterData: [{ semester: 2, timetable: [{ lessonType: 'Laboratory', classNo: 'L1', size: '15' }, { lessonType: 'Laboratory', classNo: 'L2', size: 18 }] }] },
  ];
  it.each(details.map((d, i) => [i, d] as const))('detail %i', (_, d) => {
    const L = legacy(state());
    for (const code of CODES) for (const exam of [true, false]) expect(guessScheme(d, code, exam)).toEqual(L.guessScheme(d, code, exam));
    expect(semInfo(d)).toEqual(L.semInfo(d));
    for (const term of [{ ay: '2025-2026', sem: 1 }, { ay: '2025-2026', sem: 2 }]) for (const custom of [null, { title: 'Mine', units: '6' }, { title: '', units: 'x' }]) {
      expect(noIds(buildModule('CS2030S', d, term, custom))).toEqual(noIds(L.buildModule('CS2030S', d, term, custom)));
    }
  });
});

describe('the planner sync matches the legacy code', () => {
  let disk: Map<string, string>;
  beforeEach(() => {
    seed = 23; disk = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, String(v)); },
      removeItem: (k: string) => { disk.delete(k); }, key: (i: number) => [...disk.keys()][i] ?? null, get length() { return disk.size; },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('on generated ledgers, snapshots and mods', () => {
    // (the new sync also carries AU changes between the tabs, which the legacy one did not: the
    // generated lists agree with each mod's AU, so only the term logic is compared)
    const entry = (S: GradesState) => { const code = pick(CODES); return { code, title: 'X', units: +(S.mods.find((m) => m.code === code)?.units ?? 4) || 4, year: pick([1, 2, 3]), sem: pick([1, 2]) }; };
    const book = (S: GradesState) => Object.fromEntries(Array.from({ length: Math.floor(rnd() * 6) }, () => entry(S)).map((e) => [e.code, e]));
    for (let t = 0; t < 200; t++) {
      const S = state();
      // (a mod before matriculation is kept in the list now, as year 1; the legacy sync left it out)
      S.mods = S.mods.filter((m, i) => +m.ay.slice(0, 4) >= +S.matric.slice(0, 4) && S.mods.findIndex((x) => x.code === m.code) === i);
      const ledger = book(S), snap = book(S);
      const set = () => { disk.clear(); disk.set('moderated.modules', JSON.stringify(ledger)); disk.set('moderated.sync.grades', JSON.stringify(snap)); };
      set();
      const mine = structuredClone(S);
      const changed = syncModules(mine);
      const after = new Map(disk);
      set();
      const theirs = structuredClone(S);
      expect(changed).toBe(legacy(theirs).syncModules());
      expect(noIds(mine.mods)).toEqual(noIds(theirs.mods));
      expect(after).toEqual(disk);
    }
  });
});

it('terms sort Sem 1, ST1, Sem 2, ST2', () => {
  expect([1, 3, 2, 4].map((s) => termKey('2025-2026', s))).toEqual([20250, 20251, 20252, 20253]);
});
