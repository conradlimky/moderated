/**
 * Builds shared/data/modules.json, Explore's list of every module NUS offers this academic year, from
 * an NUSMods moduleInfo dump: code, title, units, faculty (named as the degree files name it) and the
 * semesters it runs in.
 *
 *     npm run update-modules                       # downloads this academic year's dump from NUSMods
 *     npm run update-modules -- 2026-2027          # a given academic year's dump
 *     npm run update-modules -- path/to/moduleInfo.json
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface InfoModule { moduleCode: string; title: string; moduleCredit?: string; faculty?: string; semesterData?: { semester: number }[] }
/** [code, title, units, faculty (an index into `faculties`), semesters] */
export type ModuleRow = [string, string, number, number, number[]];
export interface ModuleList { year: string; faculties: string[]; modules: ModuleRow[] }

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
  'Residential College': 'Residential Colleges',
  'Temasek Defence Sys. Institute': 'Temasek Defence Systems Institute',
  'Logistics Inst-Asia Pac': 'The Logistics Institute – Asia Pacific',
  'Multi-Disciplinary Prog (CEG)': 'College of Design and Engineering',
  'Mechanobiology Institute (MBI)': 'Mechanobiology Institute',
  'NUS-ISS': 'Institute of Systems Science',
  'Non-Faculty-based Departments': 'NUS',
};

/** Every module offered in the dump's year (it runs in some semester), sorted by code. */
export const buildModuleList = (dump: InfoModule[], year: string): ModuleList => {
  const offered = dump.filter((m) => m.semesterData?.length);
  const faculties = [...new Set(offered.map((m) => FACULTY_NAMES[m.faculty ?? ''] ?? m.faculty ?? 'NUS'))].sort();
  const index = new Map(faculties.map((f, i) => [f, i]));
  const modules = offered
    .map((m): ModuleRow => [m.moduleCode, m.title.trim(), Number(m.moduleCredit ?? 4) || 0,
      index.get(FACULTY_NAMES[m.faculty ?? ''] ?? m.faculty ?? 'NUS')!, [...new Set(m.semesterData!.map((s) => s.semester))].sort()])
    .sort((a, b) => a[0].localeCompare(b[0]));
  return { year, faculties, modules };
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
  const list = buildModuleList(dump, year);
  const target = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'shared', 'data', 'modules.json');
  // one module a line, so a refresh reads as a short diff
  writeFileSync(target, `{"year":${JSON.stringify(list.year)},"faculties":${JSON.stringify(list.faculties)},"modules":[\n${list.modules.map((m) => JSON.stringify(m)).join(',\n')}\n]}\n`);
  console.log(`${list.modules.length} modules in ${list.faculties.length} faculties (${year})`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e: Error) => { console.error(e.message); process.exit(1); });
}
