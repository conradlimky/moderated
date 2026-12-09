/**
 * Builds shared/data/modules.json, Explore's list of every module NUS offers this academic year, from
 * an NUSMods moduleInfo dump: code, title, units, faculty (named as the degree files name it), the
 * semesters it runs in, and for a residence's own modules (NUS College's, a residential college's), that
 * residence in place of a faculty: NUSMods' department names it (RESIDENCES).
 *
 *     npm run update-modules                       # downloads this academic year's dump from NUSMods
 *     npm run update-modules -- 2026-2027          # a given academic year's dump
 *     npm run update-modules -- path/to/moduleInfo.json
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface InfoModule { moduleCode: string; title: string; moduleCredit?: string; faculty?: string; department?: string; semesterData?: { semester: number }[] }
/** [code, title, units, faculty (an index into `faculties`, -1 for a residence's module), semesters, residence (an index into `residences`)?] */
export type ModuleRow = [string, string, number, number, number[]] | [string, string, number, number, number[], number];
export interface ModuleList { year: string; faculties: string[]; residences: { id: string; name: string }[]; modules: ModuleRow[] }

/** NUSMods faculties that are residences, not faculties: their modules belong to the residence their
 * department names (residence ids as Home and the CCA directory use them). */
export const RESIDENCE_FACULTIES = new Set(['NUS College', 'Residential College', 'Yale-NUS College']);
export const RESIDENCES: Record<string, string> = {
  "NUS College Dean's Office": 'nus-college',
  'College of Alice and Peter Tan': 'capt',
  'Tembusu College': 'tembusu',
  'Residential College 4': 'rc4',
  'Ridge View Residential College': 'rvrc',
  'Acacia College': 'acacia',
  'Yale-NUS College': 'yale-nus',
};

/** NUSMods' short faculty names, as the degree files (and Explore's faculty filter) name them. */
export const FACULTY_NAMES: Record<string, string> = {
  'Arts and Social Science': 'Faculty of Arts & Social Sciences',
  Science: 'Faculty of Science',
  Law: 'Faculty of Law',
  Dentistry: 'Faculty of Dentistry',
  Computing: 'School of Computing',
  'Yong Loo Lin Sch of Medicine': 'Yong Loo Lin School of Medicine',
  'YST Conservatory of Music': 'Yong Siew Toh Conservatory of Music',
  'SSH School of Public Health': 'Saw Swee Hock School of Public Health',
  'LKY School of Public Policy': 'Lee Kuan Yew School of Public Policy',
  'Cont and Lifelong Education': 'NUS SCALE',
  'Center for Engl Lang Comms': 'Centre for English Language Communication',
  'Temasek Defence Sys. Institute': 'Temasek Defence Systems Institute',
  'Logistics Inst-Asia Pac': 'The Logistics Institute – Asia Pacific',
  'Multi-Disciplinary Prog (CEG)': 'College of Design and Engineering',
  'Mechanobiology Institute (MBI)': 'Mechanobiology Institute',
  'NUS-ISS': 'Institute of Systems Science',
  'Non-Faculty-based Departments': 'NUS',
};

const residenceOf = (m: InfoModule) => (RESIDENCE_FACULTIES.has(m.faculty ?? '') ? RESIDENCES[m.department ?? ''] ?? null : null);
const facultyOf = (m: InfoModule) => FACULTY_NAMES[m.faculty ?? ''] ?? m.faculty ?? 'NUS';

/** Every module offered in the dump's year (it runs in some semester), sorted by code. `names`: a
 * residence's name by id (as Home names it); a residence it lacks keeps its department's name. */
export const buildModuleList = (dump: InfoModule[], year: string, names: Record<string, string> = {}): ModuleList => {
  const offered = dump.filter((m) => m.semesterData?.length);
  const unplaced = offered.filter((m) => RESIDENCE_FACULTIES.has(m.faculty ?? '') && !residenceOf(m)).map((m) => `${m.moduleCode} (${m.department})`);
  if (unplaced.length) throw new Error(`No residence for these departments; add them to RESIDENCES: ${unplaced.join(', ')}`);
  const faculties = [...new Set(offered.filter((m) => !residenceOf(m)).map(facultyOf))].sort();
  const ids = [...new Set(offered.map(residenceOf).filter((r): r is string => !!r))].sort();
  const departments = Object.fromEntries(Object.entries(RESIDENCES).map(([d, id]) => [id, d]));
  const residences = ids.map((id) => ({ id, name: names[id] ?? departments[id] }));
  const fi = new Map(faculties.map((f, i) => [f, i]));
  const ri = new Map(ids.map((r, i) => [r, i]));
  const modules = offered
    .map((m): ModuleRow => {
      const sems = [...new Set(m.semesterData!.map((s) => s.semester))].sort();
      const row: [string, string, number] = [m.moduleCode, m.title.trim(), Number(m.moduleCredit ?? 4) || 0];
      const r = residenceOf(m);
      return r ? [...row, -1, sems, ri.get(r)!] : [...row, fi.get(facultyOf(m))!, sems];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
  return { year, faculties, residences, modules };
};

const thisYear = (d = new Date()) => { const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${y + 1}`; };

const main = async () => {
  const arg = process.argv[2] ?? thisYear();
  let dump: InfoModule[]; let year = arg;
  if (existsSync(arg)) { dump = JSON.parse(readFileSync(arg, 'utf8')); year = process.argv[3] ?? thisYear(); } else {
    if (!/^\d{4}-\d{4}$/.test(arg)) throw new Error(`Give a moduleInfo.json path or an academic year like 2026-2027, not "${arg}".`);
    const r = await fetch(`https://api.nusmods.com/v2/${arg}/moduleInfo.json`);
    if (!r.ok) throw new Error(`NUSMods answered ${r.status} for ${arg}: its data may not be published yet. Try the previous year.`);
    dump = await r.json() as InfoModule[];
  }
  const data = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'shared', 'data');
  // residence names as Home shows them: the colleges' files and the halls list
  const names: Record<string, string> = {};
  for (const f of readdirSync(resolve(data, 'colleges'))) { const c = JSON.parse(readFileSync(resolve(data, 'colleges', f), 'utf8')); names[c.id] = c.label; }
  const list = buildModuleList(dump, year, names);
  const target = resolve(data, 'modules.json');
  // one module a line, so a refresh reads as a short diff
  writeFileSync(target, `{"year":${JSON.stringify(list.year)},"faculties":${JSON.stringify(list.faculties)},"residences":${JSON.stringify(list.residences)},"modules":[\n${list.modules.map((m) => JSON.stringify(m)).join(',\n')}\n]}\n`);
  console.log(`${list.modules.length} modules in ${list.faculties.length} faculties and ${list.residences.length} residences (${year})`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e: Error) => { console.error(e.message); process.exit(1); });
}
