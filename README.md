# Moderated

A planning site for NUS students, run on your own computer: **Home** (profile and degree),
the **Calculator**, the **Planner** (with Progress and Explore), the **Timetable** and the
**Resume**. React 19 + TypeScript + Vite + Tailwind, no backend: everything is saved in
the browser's storage.

## Setup

You need [Node.js](https://nodejs.org) 20 or newer (`node -v` to check).

```bash
npm install
npm run dev
```

Then open <http://localhost:5173/>.

The site always runs on port **5173**. The browser keeps saved data per address, so the
port never changes: if 5173 is taken, `npm run dev` stops with an error instead of
opening on another port with nothing saved. Close whatever else is using it and run it again.

To move your data to another browser or computer, use the **Backup** link under Home's barcode or
**Download save file**, and open the link or **Load save file** there. **Share** copies a link for a
friend (name, degree, plan, timetable and commitments only); they can load your academic plan or keep
it beside theirs as an overlay. Links copied from the old
single-file build (`#preset=`) and the planner's share links (`#i=`, `#import=`) open too.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | The site at http://localhost:5173/, reloading as files change |
| `npm run build` | Checks the wording (`check-terms`), type-checks, then builds the site into `dist/` |
| `npm run preview` | Serves the built `dist/` at http://localhost:5173/ (stop `npm run dev` first) |
| `npm test` | The unit tests (vitest): every degree, college and programme is checked end to end |
| `npm run test:e2e` | The browser checks (Playwright), on their own server at port 5181 |
| `npm run update-data` | Rebuilds `shared/data/courses.json` from NUSMods (see below) |
| `npm run update-travel` | Rebuilds `shared/data/travel.json`: venue places (NUSMods), shuttle bus stops (OpenStreetMap) and services, for the Timetable's far-apart warning |
| `npm run check-unused` | Fails on dead code: a file nothing imports, or an export used nowhere |
| `npm run check-terms` | Fails if the app's own text says "course", "MC", "CAP", or "module" outside the name Module Planner (the glossary in `CLAUDE.md`). Text from NUSMods is left as NUS wrote it |

### Browser checks

`npm run test:e2e` uses Google Chrome if it is installed. Without Chrome, install
Playwright's own browser once:

```bash
npx playwright install chromium
```

The checks answer NUSMods requests from `courses.json`, so they run offline.

### Updating the mod data

`npm run update-data` downloads this academic year's mod list from NUSMods and rewrites
`shared/data/courses.json` (titles, units, semesters, prerequisites, bridging mods). It
reports any code the data files name that NUSMods doesn't have. To pick the year, or to use a
dump you already have:

```bash
npm run update-data -- 2025-2026
npm run update-data -- path/to/moduleInfo.json
```

`npm run dev` warns when `courses.json` is more than a week old. In the browser, the app asks
NUSMods for the next academic year's data first and falls back to earlier years until it is
published (`nusmodsYears` in `shared/nusmods.ts`). Home warns when a degree's requirements are
for other cohorts (`batches`) or weren't checked since the academic year began (`reviewedOn`).
Week dates come from the NUS calendar files in `shared/data/calendar/`. A year with no file is built
from the nearest one by NUS's usual pattern, so a new year needs no file to work; add NUS's own when
it is published to replace the estimate.

## Layout

- `src/styles/`: `tokens.css` is the one style file (colours, fonts, radii, shadows, spacing),
  read by Tailwind and every tab's CSS; `controls.css` styles the shared controls.
- `src/ui/`: the shared controls every tab uses (buttons, icon buttons, toggles, segmented
  choices, chips, fields, empty states), the one icon set (`Icon.tsx`) and the dialog.
- `src/shell/`: the tab bar and hash addresses (`#home`, `#grades`, `#planner`,
  `#timetable`, `#progress`, `#explore`), so a refresh keeps you on the same tab.
- `src/home/`, `src/lib/home/`: Home and its rules.
- `src/grades/`, `src/lib/grades/`: the Grade Predictor; its maths (curve, predictions,
  targets, S/U, GPA) are pure functions in `src/lib/grades/`.
- `src/timetable/`, `src/lib/timetable.ts`: the Timetable. It shows the plan's mods for one
  term (adding or removing a mod there changes the plan) with their NUSMods lessons, kept in
  the browser for a day (`shared/nusmods.ts`; last year's lessons, marked as an estimate, when
  a term isn't published yet). Weeks, classes, clashes, contact hours and colours are pure
  functions in `src/lib/timetable.ts`, with Auto-arrange (a branch-and-bound search for
  clash-free classes that meets the preferences and never moves locked lessons), the calendar
  file (.ics, also sent to the Dateline app as a link) and the exam schedule; the choices (classes, locks, hidden mods) are saved
  under `moderated.timetable`, so they travel in save links and save files.
- `src/lib/saveLink.ts`, `src/lib/overlays.ts`: backup and share links, what each choice loads, and
  overlays (other people's plans, drawn in the Planner by `PlanOverlay.tsx` and in the Timetable).
- `src/lib/points/`, `shared/data/points/`: the Calculator's points calculators. One engine
  (`engine.ts`: parts with weights, caps, best-N, per-year and latest-years rules) reads each scheme's
  data file, with its status, source and `reviewedOn`; `inputs.ts` turns commitments into entries.
- `src/resume/`, `src/lib/resume.ts`: the Resume tab. Pure functions build each entry from the app's
  data, lay the student's edits over it and keep the layout apart from the content; `toTex` writes the
  .tex file. Skill suggestions come from `shared/data/resume/skills.json`.
- `src/lib/calendar.ts`, `shared/data/calendar/`: NUS's academic calendar, one file per year from
  the Registrar's PDFs, and the rule that turns a date into a week and day (`W2 Thu`) and back.
  `src/ui/DateInput.tsx` is the one date field, in either form.
- `src/lib/commitments.ts`, `src/components/CommitmentForm.tsx`: commitments (CCAs, committees,
  work, personal plans) with one-time and recurring times, saved under `moderated.commitments`.
  The Timetable shows them as sessions beside the lessons, for clashes, Auto-arrange and the
  calendar file.
  The Planner's Commitments view (`src/components/CommitmentPlan.tsx`) shows them term by term,
  with a December and a May–July break column; they never count toward the AU limits.
- `src/lib/coursereg.ts`, `shared/data/coursereg/demand.json`: the CourseReg Simulator's rules and
  NUS's Course Class Demand and Allocation Reports (each class's vacancy, demand, allocated and
  turned away for quota, per term and Select Courses round). NUS's site turns scripts away, so save
  the undergraduate reports from nus.edu.sg/coursereg/resources.html and run
  `npm run update-demand -- ~/Downloads/DemandAllocationRptUG_R*.pdf` (`scripts/update-demand.ts`).
- `src/lib/ccas.ts`, `shared/data/ccas/`: the CCA directory. `nus.json` is made by
  `npm run update-ccas` (`scripts/update-ccas.ts`) from OSA's RAS list (`ras.json`), the sports
  groups (`varsity.json`) and the business clubs (`business.json`), plus NUSync's directory when a
  copy of its group list, saved while signed in, is given: `npm run update-ccas -- ~/Downloads/nusync.html`.
  NUSync files each group as "Parent - Category, …"; residences, offices and test groups are left
  out (`isCca`), and a group with no category goes under Other. `residences/<id>.json` are
  hand-kept from each college's and hall's website (their committees under Committees; houses are
  residences, not groups). Explore (`Explore.tsx`, `CcaGallery.tsx`) and the commitment form's
  Organisation list read them.
- `src/App.tsx`, `src/components/`, `src/hooks/useStudyPlan.ts`, `src/lib/`: the Module
  Planner. `compose.ts` builds a degree from the data layers, `generate.ts` makes sample
  plans, `prereqs.ts` holds the prerequisite and bridging rules, `requirementAllocation.ts`
  decides which row each mod fills, `specialisations.ts` the focus areas / business majors /
  elective tracks, `studyPlan.ts` the plan utilities. `Dialog.tsx` is the one dialog shell.
- `shared/`: types, the storage helper (`storage.ts`, which keeps data in memory when the
  browser blocks storage), the NUSMods client, the sync between the planner and the Grade
  Predictor (`moduleSync.ts`), save links (`share.ts`), and `data/` (see
  `shared/data/README.md` for how degrees and programmes are written).
- `scripts/`: `update-data.ts`, `check-unused.ts`, `check-terms.ts`, and `data-age.ts` (the
  dev server's warning about old data).
- `e2e/`: the Playwright checks.

## Credits

Shuttle bus stop locations in `shared/data/travel.json` are © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, under the Open Database Licence. Venue locations come from [NUSMods](https://github.com/nusmodifications/nusmods); bus routes and frequencies from NUS University Campus Infrastructure.
