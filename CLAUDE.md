# Moderated — project guide

Moderated is a planning site for NUS students. It has three parts today: **Home** (profile and degree setup), the **Grade Predictor** and the **Module Planner**. A fourth tab, **Timetable**, is being added. Until now it was delivered as one self-contained HTML file. It is being turned into a TypeScript + React app that runs on localhost. The new app lives at the top level of this folder.

## Folders

| Path | What it is | May you edit it? |
|---|---|---|
| `backup/moderated-nus.html` | The last working build, opened by double-clicking. Used as the reference for parity checks. | **Never.** Don't change it. It's deleted only in the final cleanup, after the user confirms. |
| `legacy/` | The exact source of that build. It's the reference for every port. | **Never.** Read it only. It's deleted only in the final cleanup, after the user confirms. |
| `legacy/shell.html` | Home and the tab bar: plain JS, about 450 lines | |
| `legacy/grade-predictor/moderated.html` | The Grade Predictor: plain JS, about 1,300 lines | |
| `legacy/planner/` | The Module Planner: Vite + React 19 + TypeScript + Tailwind 3. vitest has 1,178 passing tests. Has its own README. | |
| `legacy/planner/shared/data/` | All JSON data: 78 degree files, faculties, colleges, minors, second majors, double degrees, BBA majors, `rules/`, `courses.json`. Has its own README. | |
| `legacy/common.js`, `common.css` | Helpers and styles that Home and the Grade Predictor share (`$`, `esc`, `hash`, `FONTS`, `found()`, `ayStart`, `ayShort`, `.fl`) | |
| `legacy/shim.js` | Keeps data in memory when browser storage is blocked (only needed inside sandboxed viewers) | |
| `legacy/build.py` | Old build: embeds the apps into the shell as base64 iframes | |
| `legacy/tests-py/` | 26 Playwright (Python) browser checks of the old build. Their paths point at `/home/claude/...`. Treat them as a description of what to test. | |
| `legacy/tools/` | `unused.py` (finds unused exports), `dups.py` (finds duplicated code) | |
| Everything else at the top level (`src/`, `shared/`, `scripts/`, `e2e/`, configs, `package.json`) | **The new app.** Started as a copy of `legacy/planner/`, then grown. | Yes |

Until the final cleanup, `backup/` and `legacy/` must be excluded from the app's tools: vitest, `tsconfig`, Tailwind `content` and Playwright. Otherwise tests run twice and old files get scanned.

## The user's standing rules (apply them everywhere)
- Write general rules, not special cases: one rule that covers every case, not a list of if/else exceptions.
- **The user's action is final.** Never override it or go back to an earlier saved state. Save immediately after every user action.
- Never remove a detail or feature that exists in `legacy/` unless the user asks.
- If you are told the user's weekly usage is near its limit (95%), stop at a clean point, commit, and say where you stopped.

## Wording (glossary)
- Use **mod** / **mods** for modules. Write "module" only in the name **Module Planner**.
- Use **AU** (Academic Units), as in "4 AU". Use **GPA** (Grade Point Average).
- Never show the words **course**, **MC** or **CAP** in text the app shows. Text that comes from NUSMods (mod titles and descriptions) is left as NUS wrote it.
- Keep these names: **Moderated**, **Home**, **Grade Predictor**, **Module Planner**, **Timetable**.
- Internal code names (for example `CourseDialogs`, `waivedModules`) and saved-data keys do **not** have to follow the glossary. Don't rename saved-data keys.

## Saved data: never rename or drop these keys
- `moderated.profile`: the Home profile (`HOME_KEY` in `shared/host.ts`)
- `moderated.modules`: the Grade Predictor's mods and grades, synced with the planner by a three-way merge (`shared/moduleSync.ts`, and `syncModules` in the Grade Predictor)
- `moderated.generate`: a one-time, expiring request for a sample plan
- `moderated.migrated`, `moderated.appliedV…`, `moderated.autoWaived:<major>:<mod>`, `moderated.bridgeRemoved:<major>:<mod>`
- `studyplan:<majorId>`: one plan per major. Also `studyplan:lastMajorId` and `studyplan:profile`.

**Save links.** `moderated.list.*` keys hold cached NUSMods lists and are left out of save links. Home's "Copy save link" packs every other saved key (anything starting `moderated.` or `studyplan`) into `#preset=<data>`: `z` followed by deflate-raw + base64url, or `j` followed by plain base64url. The planner's own share link uses `#import=` / `#i=` (`shared/share.ts`). The new app must accept all three, so a link copied from the backup file opens on localhost with everything in it.

## How the planner works (key modules)
- `lib/compose.ts`: `catalogFrom(data)` takes mod names and AU from `courses.json`, cached in a WeakMap.
- `lib/rules.ts`: `RULES` comes from `rules/university.json`. It holds second major, minor, `maxMinors: 3`, the semester load (`underload 18, normal 20, max 26, firstSemesterMax 26`) and the double-degree rules.
- `lib/prereqs.ts`: `missingPrereqs`, `prereqBases`, `bridgingNeeds`, `isBridging`, `bridgingInfo`. This is the one source of prerequisite rules for the card warnings, the details dialog, highlighting and the Progress graph.
- `lib/specialisations.ts`: focus areas, business majors and elective tracks. Shown in `SpecialisationPanel`, inside `StatsSummary`.
- `lib/programmes.ts`: `startTerm`, `programmeRestriction`. `shared/host.ts`: `academicTerm()`, `GENERATE_KEY`. Legacy ids live in `rules/legacy-ids.json`.
- Components:
  - `Dialog.tsx` is the one dialog shell.
  - `CourseDialogs.tsx` holds the add and edit forms; the edit form also handles waived mods.
  - `SemesterBox` handles both the columns and rows layouts.
  - Others: `EmptyHint`, `WaivedCourses`, `BucketPanel`.
- Progress tab (`components/competency/`): order is spider → river → network.
  - The river's legend sits inside its box. Its toggle reads Semester / Discipline and sits at the bottom right.
  - Disciplines come from `getDiscipline()` in `competencyData.ts`.
- `tsconfig` has `noUnusedLocals: true`.

## Features that must survive (parity checklist)
**Home**
- Name, matric number and matriculated term
- Degree, with its sub-option; second degree; second major; up to 3 minors
- College, admission pathway, global pathways
- Programmes that can't be taken are disabled, with the reason shown
- "Generate sample plan", and the "Load it / Keep mine" prompt shown when a save link meets existing data
- Copy save link, with a manual-copy box as fallback
- The Moderated wordmark (label-maker style), the initials badge, and the `found()` full-stop logo styling, where `.` becomes `fl dot`
- The degree list is built from the planner's degree files (each has a `school`) plus `rules/home-only-degrees.json`

**Grade Predictor**
- Mods grouped by academic year and term, with drag and drop between terms
- Add a mod through NUSMods search with autocomplete, or as a custom mod; edit; remove
- Assessment scheme guessed from the NUSMods description (`guessScheme`), with "Reset scheme"
- Raw scores and weights
- Cohort mean and SD variables; predicted grade from the normal distribution (`erf` / `PhiInv`); target grade (what score is needed)
- S/U eligibility checks and warnings
- GPA per term and cumulative, with AU totals
- Syncs with the Home profile and with the planner's mods (three-way merge)
- "Go home" link
- Pencil and eraser controls on the board

**Module Planner**
- Plan grid in column and row layouts, drag and drop (`@dnd-kit`)
- Add and edit dialogs, including waived mods; bridging and automatic waivers, with remove flags
- Prerequisite warnings and highlighting; mod details dialog (prerequisites, corequisites, preclusions, offered in, faculty, description)
- Requirement buckets and allocation, double counting, double-degree panel
- Specialisation panel; suggestions; sample plan generator; import of shared plans; print view
- Semester load limits; programme restrictions; migration of legacy ids; mobile layout
- **Explore:** gallery of minors, second majors and global pathways (NOC, GEx, SEP, SIIP, regional IEx), with a detail dialog. SEP and SIIP have no faculty; the NOC card has no waiver line.
- **Progress:** spider, river and network graph. The network has zoom, node spread and cluster gravity sliders, search, a semester timeline scrubber, and "Unlocked in your plan".

## Open items that are NOT part of the current job (keep, don't do)
- **Disciplines rework.** The plan is to set disciplines per degree. For CS: Theory & Algorithms, Systems & Networks, Software & Craft, AI & Data Science, Mathematics & Science. College mods go to Inquiry & Society. UEs are decided later. "General & Electives" is to be removed.
- **Known wrong tags in `EXACT_DISCIPLINE`:**
  - CS4352 should be Systems
  - CS4235 and CS4261 should be Theory
  - CS4277 and CS4278 should be AI
  - CS4240 should be Software
  - ST2334 and ST2131 are split between disciplines
  - 8 retired codes are still listed
