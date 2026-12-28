# Moderated — project guide

Moderated is a planning site for NUS students: **Home** and the tabs **Calculator**, **Planner**, **Timetable**, **Resume**, **Progress** and **Explore**. It is one TypeScript + React app (Vite, React 19, Tailwind 3, vitest, Playwright) that runs on localhost; `README.md` says how to run and check it.

## Folders

| Path | What it is |
|---|---|
| `src/` | The app: `shell/` (frame and tabs), `home/`, `grades/` (Calculator), `components/` (Planner, Progress, Explore, shared dialogs), `timetable/`, `resume/`, `ui/` (shared controls), `lib/` (the rules, as pure functions with tests), `styles/` |
| `shared/` | Code the tabs share (`host.ts`, `storage.ts`, `moduleSync.ts`, `share.ts`, `glossary.ts`) and `shared/data/`: every JSON file (degrees, faculties, colleges, halls, minors, second majors, double degrees, BBA majors, `rules/`, `courses.json`, `modules.json`, `calendar/`, `ccas/`, `points/`, `resume/`, `reviews.json`). Has its own README. |
| `scripts/` | `update-data`, `update-modules`, `update-ccas`, `check-terms`, `check-unused`, with their tests |
| `e2e/` | Playwright checks; `screens.spec.ts` takes before-and-after pictures of every screen into `shots/` |

## The user's standing rules (apply them everywhere)
- No earmarks, notes, disclaimers, sources, "how it is calculated" text or long instructions anywhere the app shows text. Labels, values and controls only. The one exception is a **warning** about something the student entered (a clash, a CCA under the minimum length, an entry that isn't counted). Show it next to that thing, in a few words.
- Every design element (the stationery headers, icons, buttons, accents) uses the site's colours: ink black, paper white and the orange `--pin`, on the blue page, as a guideline.
- Write general rules, not special cases: one rule that covers every case, not a list of if/else exceptions.
- **The user's action is final.** Never override it or go back to an earlier saved state. Save immediately after every user action.
- Never remove an existing detail or feature unless the user asks.
- If you are told the user's weekly usage is near its limit (95%), stop at a clean point, commit, and say where you stopped.

## Wording (glossary)
- An add button reads "Add <thing>" ("Add commitment", "Add module", "Add time"), never "Add to …" or "Add a …".
- Say **module** / **modules** in full everywhere the app shows text. Never "mod" / "mods" (as whole words: "Moderated" and "NUSMods" are other words).
- Use **AU** (Academic Units), as in "4 AU". Use **GPA** (Grade Point Average).
- Never show the words **course**, **MC** (or "Modular Credits") or **CAP** in text the app shows. Text that comes from NUSMods (module titles and descriptions) is left as NUS wrote it.
- Keep these names: **Moderated**, **Home**, **Calculator** (was Grade Predictor), **Planner** (was Module Planner), **Timetable**, **Resume**, **Progress**, **Explore**.
- `npm run check-terms` enforces this (part of `npm run build`); `npm run check-terms -- --fix` rewrites the flagged strings with `inGlossaryWords` (`shared/glossary.ts`).
- Internal code names (for example `CourseDialogs`, `waivedModules`, `GradesApp`) and saved-data keys do **not** have to follow the glossary. Don't rename saved-data keys.

## Saved data: never rename or drop these keys
- `moderated.profile`: the Home profile (`HOME_KEY` in `shared/host.ts`). `college` drives requirements; `hall` (a Hall of Residence id) has no academic effect.
- `moderated.modules`: the Calculator's modules and grades, synced with the planner by a three-way merge (`shared/moduleSync.ts`, and `syncModules` in the Grade Predictor); a term change or an AU edit in one tab reaches the other, a module before the matriculation year is published as year 1, a module added in another tab goes in the plan even if it was waived there, and a module over several semesters (NEP3002) is listed once, where it starts, with its AU over the whole span
- `moderated.generate`: a one-time, expiring request for a generated plan
- `moderated.commitments`: commitments (CCAs, committees, work, personal plans) and their one-time and recurring times (`src/lib/commitments.ts`), shared by the Timetable and the Planner
- `moderated.journal`: the semester journal (goals and dated entries per term; no longer shown); private, never in a share link
- `moderated.studyHours`: study hours a week the student set per term (term id → hours) on the Commitment View's Academics card; Workload uses them over the AU estimate (`src/lib/load.ts`); private
- `moderated.load`: the hours-per-AU rate Progress once let the student set (no longer read)
- `moderated.resume`: the Resume's contact details (`email`, `phone`, then `extra` fields: LinkedIn, Website, GitHub or the student's own; an older `links` text is split into them; the lines' `order` and the `hidden` ones), edited text (`edits`, `added`), removed generated points (`removed`; an older save marked them with empty text), the order of generated entries' points (`points`), sections the student added (`custom`: `x:<id>` and title), new titles of the built-in sections (`titles`), own entries, layout (`sections`, sections switched off (`hidden`), folded ones (`collapsed`), and per section `order`, `enabled`, `seen`), options, relevant modules, skills and the group (line) of each of the student's own skills (`skillGroups`) (`src/lib/resume.ts`); private
- `moderated.points`: the points calculators' choices per scheme (own GPA figure, entries added by hand, levels, entries switched off, names given to entries from commitments (`labels`), counts, filled-in values) and which scheme each card shows (`picks`; `src/lib/points/inputs.ts`); private
- `moderated.overlays`: other people's plans opened as overlays (`src/lib/overlays.ts`): name, on/off, their link's data; private, never in a share link
- `moderated.planGoals`: Generate Plan's criteria (`load`, `share`, `lightTerm`, `lightFinal`; `goalsOf` in `src/lib/generate.ts`)
- `moderated.planner`: the Planner's own view settings (`layout`: columns or rows)
- `moderated.coursereg`: the CourseReg Simulator's round and term, and per term the substitutes added (`extra`), the student's order of modules and what is allocated already (`allocated`: a code, or `code:lesson type` for a tutorial or lab; `src/lib/coursereg.ts`)
- `moderated.timetable`: the Timetable's classes, locks, hidden modules, own lesson times (per module and term, `own`), Auto-arrange preferences, view and week-1 dates (`src/timetable/state.ts`)
- `moderated.migrated`, `moderated.appliedV…`, `moderated.autoWaived:<major>:<mod>`, `moderated.bridgeRemoved:<major>:<mod>`
- `studyplan:<majorId>`: one plan per major. Also `studyplan:lastMajorId` and `studyplan:profile`.

**Save links.** `moderated.list.*` keys hold cached NUSMods lists and are left out of save links. Home's barcode copies a **Backup** link, which packs every other saved key (anything starting `moderated.` or `studyplan`) into `#preset=<data>`: `z` followed by deflate-raw + base64url, or `j` followed by plain base64url. Home's **Share** link packs only the name, academic setup, plan, timetable and commitments (no matric number, grades, journal, load rate, resume or overlays) and records `"$kind":"share"`; a link without it is a backup (`keyGroup`, `shareSnapshot` in `src/lib/saveLink.ts`). The planner's own share link uses `#import=` / `#i=` (`shared/share.ts`). The app accepts all three, so a link copied from the old single-file build opens with everything in it.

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
  - Others: `WaivedCourses`, `BucketPanel`.
- Progress tab (`components/competency/`): order is spider → river → network.
  - The river's legend sits inside its box. Its toggle reads Semester / Discipline and sits at the bottom right.
  - Disciplines come from `getDiscipline()` in `competencyData.ts`. Every ST module is Mathematics & Science.
- `tsconfig` has `noUnusedLocals: true`.

## Features that must survive
**Home**
- Name, matric number and matriculated term
- Degree, with its sub-option; second degree; second major; up to 3 minors
- Residence (Residential Colleges, Halls and Houses, in three groups; a hall or house is saved as `hall`), admission pathway, global pathways
- Programmes that can't be taken are disabled, with the reason shown
- Opening any save link or file asks: Load entire plan (backups only), Load academic plan, Overlay plan, Keep mine, each saying what it replaces
- Overlays: kept by the person's name, refreshed by their newer link, renamed, turned on or off, deleted on Home; faint in the Planner (shared modules marked) and the Timetable (free hours and a free-hours list); never counted
- A note under the degree when its requirements may not cover the student's cohort or this academic year
- Backup, Share, Download save file and Load save file as icon buttons under the barcode (clicking the barcode copies the backup), each saying on hover what it does (`data-tip`, drawn by the page); a manual-copy box as fallback
- The Moderated wordmark (label-maker style), the initials badge, and the `found()` full-stop logo styling, where `.` becomes `fl dot`
- The degree list is built from the planner's degree files (each has a `school`) plus `rules/home-only-degrees.json`

**Calculator** (was the Grade Predictor)
- Modules grouped by academic year and term, with drag and drop between terms
- Add a module through NUSMods search with autocomplete, or as a custom module; edit; remove
- Assessment scheme guessed from the NUSMods description (`guessScheme`), with "Reset scheme"
- Raw scores and weights
- Cohort mean and SD variables; predicted grade from the normal distribution (`erf` / `PhiInv`); target grade (what score is needed)
- S/U eligibility checks and warnings
- GPA per term and cumulative, with AU totals
- Syncs with the Home profile and with the planner's modules (three-way merge)
- "Go home" link
- Pencil and eraser controls on the board
- Points calculators under the board (`src/lib/points/`, schemes in `shared/data/points/`): a Hall card (highlighter header) then a SEP card (binder-clip header), shown only when a scheme applies (hall or degree's school). The total is big in the middle, with "<Hall> Points" or "<Degree> SEP Points" under it; a double degree in two schools switches between its two SEP schemes at the card's top right. A house (Helix, LightHouse, Pioneer, Valour) gets the halls' scheme as "<House> Points" (`house-template.json`; no house publishes one). Every value is filled in: where NUS publishes none (SoC's SEP, halls, houses), Moderated's estimate on the Business School's scale. Computing SEP: pre-S/U GPA as 85 points (GPA ÷ 5 × 85), then Commitment, Achievement and Leadership at most 5 each (SoC's 2 a category a year, latest 2 years), out of 100. No notes. Each entry is a card: a box to count it or not, its name, year and level, opening to edit them (Delete entry for one added by hand). Commitments of the same type, name and role are one appointment (Continue next term saves a new one), counted once (`appointments` in `src/lib/commitments.ts`)
- An optional due date on each assessment (Date or Week/Day); deadlines show in the Timetable week view, its Due soon list and Progress's week load

**Planner** (was the Module Planner)
- Plan grid in column and row layouts, drag and drop (`@dnd-kit`)
- **Generate Plan** at the top right of the header (disabled, with the reason, until Home has a degree; replaces the plan at once, no prompt), an orange `GenerateBlock` (`src/ui/controls.tsx`) like Generate Timetable's: Undo inside it steps back one generated plan at a time (a press that changes nothing adds no step), Add criteria opens a dialog (aim for N AU a semester, most double counting, a lighter semester such as Y3S1, lighter final year)
- NUS College's Impact Experience Project is NEP3002 by default: a NEP module is 8 AU over four semesters, 2 AU in each (`spanOf`, `termUnits` in `lib/studyPlan.ts`)
- Add and edit dialogs, including waived modules; bridging and automatic waivers, with remove flags
- Prerequisite warnings and highlighting; module details dialog (prerequisites, corequisites, preclusions, offered in, faculty, description)
- Requirement buckets and allocation, double counting, double-degree panel
- Specialisation panel; suggestions; plan generator; import of shared plans; print view
- A CourseReg Simulator button (as wide as Generate Plan, under Commitment View): pick a term and Round 1, 2, 3 or TutReg 1, 2, 3, and it ranks up to 20 bids from the term's planned modules and the substitutes the student adds, in the order the student drags them (`rankBids` in `src/lib/coursereg.ts`): each module's (or each tutorial's and lab's) best class first, then their alternatives, every section of a module included; the Timetable's class first when one was picked there; nothing clashing with a class already held. Each module shows its NUS requirement category (College, Major core, Major, Faculty requirement, Second major, Minor, Elective, `tierOf`); Round 1 leaves out Electives. Allocated marks a module (in TutReg, a tutorial or lab) as had: left out of the bids, its classes held
- Semester load limits (no semester above 26 AU: a generated plan that can't keep to that in four years, such as a double degree or a heavy second major, takes a fifth or sixth year, `generatePlan` in `lib/generate.ts`); programme restrictions; migration of legacy ids; mobile layout
- A Commitment View button (eye icon, as wide as Generate Plan, under it): commitments by term, with the December (`Y1ST1`) and May–July (`Y1ST2`) break columns, each holding the plan's special term of that name, cards by type, Academics as an orange card with an Edit button that sets only the term's study hours a week (for Workload; empty goes back to AU × 2.5), Continue next term; in that view the big number is the count of non-academic commitments, with a card per type; commitments never count toward the AU limits

**Explore** (its own tab, drawn by the Planner)
- One list of everything: degrees (primary majors, each with an orange Generate plan, second majors, minors, global pathways: NOC, GEx, SEP, SIIP, regional IEx), every module NUS offers this year and CCAs, each with a detail dialog. SEP and SIIP have no faculty; the NOC card has no waiver line.
- A full-width search box ("Explore degrees, modules and extracurriculars") and filter button, then three centred buttons, Degrees, Modules and Extracurriculars (any number pressed; no cards until one is). A search with none pressed looks in all three and presses the ones it finds something in (cleared: lets them go), until the student presses one themself. The filter button works only once one is pressed (pressing none closes the panel). The panel, top down: Faculty and Residence, one list each for all three kinds (a kind with none in a faculty or residence picked shows no cards; NUS College, the residential colleges and Yale-NUS College are residences, not faculties; houses are residences; programmes are NUS-wide; a residence's own modules are its, the rest NUS-wide; "BizAd Club" right after NUS Business School is the BizAd Club's groups, so it shows no degrees or modules), then each shown kind's own filters (Degree type; Module type (1000 to 5000+, Bridging, Common curriculum), Semester and Degree; CCA type).
- Modules: `shared/data/modules.json` (code, title, AU, faculty, semesters, and for a residence's own modules that residence in place of a faculty, by NUSMods' department (`RESIDENCES` in `scripts/update-modules.ts`); regenerate with `npm run update-modules`, loaded only when wanted), searched by code or title; a module's lettered sections (ACC1701A–E, ACC1701XA–XD) are one card under the code before the letter (`moduleEntries` in `ModuleGallery.tsx`); "In your plan" when planned; View details opens `CourseDetailModal` with its reviews.
- Every kind shows 60 cards at a time, then Show more degrees / modules / extracurriculars (`ShowMore.tsx`; a new search or filter starts from one page).
- Module tags (`src/lib/moduleTags.ts`), on each card (the first four, then +N) and filtered by (Module type chips; Degree: one programme): Bridging (courses.json "b"), Common curriculum (a rule in a `-common` category), then every primary major, second major ("X second major") and minor ("X minor") whose own requirements name the module, by code or pattern (`EC3*`, less the rule's excluded codes). A CCA's tags: its faculty, then Varsity / Recreational / BizAd Club (no Business or RAS tags). The student's residence comes first; a CCA's dialog adds it to commitments for a term
- Every module code in a programme's details opens that module's details (`ModuleText`); a module's details (`CourseDetailModal`, in the Planner too) show its **Reviews** (`ModuleReviews`): About, Assessment, Workload and Difficulty out of 5 (five boxes, each with why), Expected grade (letter-graded only), Tips, the newest term reviewed and how many reviews, and at the bottom a link to each page they were read from (BizAd Club, NUS College's NUSC Course Review site, NUSMods). Summaries of the newest reviews live in `shared/data/reviews.json` (loaded only when a module's details open; a section such as NGN2001A has its module's, `reviewIn` in `src/lib/reviews.ts`)
- The CCA directory (`shared/data/ccas/`, each college's, hall's and house's own groups in `ccas/residences/<id>.json`, read from its own site) holds only groups a student joins: no halls, houses, colleges, faculties or offices (`isCca` in `scripts/update-ccas.ts`). Names say NUS, never the full name (`shortName`: "X of NUS" is "NUS X"). Faculties and the BizAd Club's groups are hand-kept in `ccas/faculties.json` (NUS publishes no list of clubs under the BizAd Club). Regenerate with `npm run update-ccas -- <saved NUSync page>`

**Progress** (its own tab, drawn by the Planner)
- Spider, river and network graph. The network has zoom, node spread and cluster gravity sliders, search, a semester timeline scrubber, and "Unlocked in your plan".
- Workload (orange note header), Semester | Weekly, centred, no legend: each term's hours a week (the study hours set on the Commitment View's Academics card, else AU × NUS's 2.5 hours per AU, plus commitments), or one chosen term's weeks W0 to the exams (lessons, commitments, deadlines), drawn as Jenga towers; busy ones lean
- The journal was removed at the user's request; its saved key stays so old saves load

**Timetable**
- The plan's modules for one term (terms listed Y1S1, Y1ST1, Y1S2, Y1ST2, Y2S1…, a special term only when used), with NUSMods lessons (kept a day; last year's as a labelled estimate; offline said plainly)
- One class per lesson type, other classes faint on click; lock lessons, hide modules; clashes by shared weeks; exam clashes; AU and contact hours; a list per day on phones
- A module's lettered sections (ACC1701 → ACC1701A, B…; NGN2001A…M) picked per module: a run of letters from A with the same title (`catalogueSections`, `isSectionCode` in `src/lib/variants.ts`); a lettered code outside such a run (ACC1701X, CS1010E, CS1231S) is a module of its own. The grid names the section the lessons come from. A clicked lesson shows faintly the same lesson type in every section and in every other module of its family (a college pattern such as `NTW*`, `familyOf`); clicking one takes that section, or puts that module in the plan in its place
- Generate Timetable (orange, top right; each press applies a new arrangement; Add criteria and Undo as small buttons inside it; Undo steps back one arrangement at a time), and an Exam View button under it. Criteria dialog: no lessons before / after a time, days off, any one weekday free, keep-free times (a day or every day), at most N hours a day, at most N hours in a row, free time (N hours free between two times on every day with lessons), fewer days, lessons close together (gaps up to two hours are fine), and lesson types watched recorded. A recorded lesson, or one at an E-Learn or E-Hybrid venue, is held to no day or time but still never clashes (`isOnline`). No clashes always comes first; every section of a module (ACC1701A, B…) is tried
- A lesson dragged on the grid takes the class of its own type whose lesson starts nearest where it was let go, from any variant: a section, or a module of its family (`dropClass` in `lib/timetable.ts`); a variant change picks the other types' nearest classes (`variantClasses`). Clashing lessons are drawn full size, overlapping, never squeezed; the one pointed at comes to the front
- Every module card has an Edit button for the student's own lesson times, in a dialog titled by the module code, laid out like a commitment's times (a card per time: kind (Lecture, Tutorial, Laboratory…), a day or Every day (Mon–Fri), from, to, venue, weeks: all teaching weeks, odd, even or Select weeks…; `ownLessons`). With none yet, one blank time is ready, saved only once changed; Add time sits beside Done. An own time is dragged on the grid like a lesson (by quarter hours). A module with own times uses them in place of its NUSMods classes (`moduleLessons`), and they count like lessons (grid, clashes, hours, calendar file, Workload)
- A grid timeslot, with commitments saved, first asks which of this term's commitments the time is for (none this term: the blank form), or Add commitment for a new one; the Add commitment button always opens the blank form. Add module is a popup
- The side list: a small "Modules" heading over the module cards, then a "Commitments" heading over a card per commitment
- Columns / Rows layout at the left of the tools; calendar file (.ics) with week 1's date; Send to Dateline beside it opens the same file as a `dateline://` link in the student's own calendar app, once every shown module's lessons have loaded (Dateline takes it as the whole term and removes what is missing); Add module and Add commitment side by side under the grid; the module cards below, all one height, from the left; warnings as their top line
- Commitments: added from the "Add commitment" button or the grid (hover, drag, tap, keyboard); one-time and recurring times, set by a time's Weeks list (All teaching weeks, Odd, Even, Select weeks…, Select dates…, One date; no separate toggle); a date is picked from the calendar or typed as a week and day; Weekly and a week picker (today's week marked); past one-time events hidden with "Show past"; clashes with lessons; fixed for Auto-arrange; in the calendar file
- Dates picked from a calendar (Date) or typed as a week and day (`W2 Thu`), from NUS's calendar files in `shared/data/calendar/` (`src/lib/calendar.ts`); a year with no file is built from the nearest one by NUS's usual pattern (week 1: 2nd Monday of August, 2nd Monday of January, 2nd Monday of May, six weeks later; `buildCalendar`)

**Resume**
- Built from Home, the plan, released grades and commitments (commitments of the same type, name and role are one entry over all their terms, as in the points cards; work → Experience; CCAs and committees → Leadership & Activities, whose place is always National University of Singapore, added entries too; competitions → Awards); Projects and skills added by the student; the matric number never appears
- Education: NUS once with its place, then each degree in full on its own line ("Bachelor of Business Administration in Applied Business Analytics") with its dates and the relevant modules its own requirements name; the home degree carries the GPA, second major, minors and college
- An A4 page in the Jake's Resume style (MIT, credited), edited in place; edited text is kept over the app's data, unmarked (no Reset)
- Download PDF and .tex under the page; the side panel (below on phones) starts level with the page: a Contact card (not dragged; the name in the page's type, then a row per line, each dragged into order and shown or not by its box: Mobile no., Email, then Add field rows whose kind is picked from Website, LinkedIn, GitHub or Other (Other turns that box into one the student types the line's name in), each removable; each shown on the page with a small black line icon, and in the .tex with fontawesome5), then the sections, dragged into order (no arrow buttons), each shown or not by its box, renamed in the panel or on the page (empty: its usual title), folded shut or open with its chevron (kept in `layout.collapsed`) and showing how many of its entries are on ("2/3"); each entry is a card (handle and on/off box at its left; title, organisation and dates) that opens to its fields (Title or Institution, Organisation or Degree, Place, Dates) and its points (dragged into order, shown bold as bold with no marks, B for bold (the word at the cursor when nothing is selected), removed with X), "+ Add bullet", and Delete entry for the student's own; everything is edited there or on the page alike. Education holds the GPA and Relevant modules toggles, with no heading (both on by default; chips from every module in the plan; changing either brings its point back fresh); commitments show once they have begun; Skills holds only the suggested and own skills (no entry row; an own skill is added with a group); on the page and in the .tex, a line per group ("Computing: Programming, Databases & SQL"; a suggested skill's group from `shared/data/resume/skills.json`, none given: "Skills"); ⌘B / Ctrl+B makes the selected words of a point bold, on the page or in the panel (saved as `**…**`, `\textbf` in the .tex); Add section under the last card adds a section of the student's own (titled in the panel, like Volunteering, deleted with its X)
- The page shown as A4 sheets: a block (the heading, an entry, a skills line; a section heading with its first block) that would cross the foot of a sheet starts on the next (`paginate`); print does the same with 13 mm × 14 mm margins
- Download PDF (print stylesheet, A4) and .tex (escaped, curly quotes, ellipses and < > included)

## Open items (keep, don't do unless asked)
- **CourseReg Simulator: Run simulation.** A Run simulation button that shows the student's chance of getting each module (and class) in their bids. Needs demand and vacancy figures per round (NUS publishes CourseReg vacancy and demand reports), seniority and the requirement category's weight.
- **Disciplines rework.** The plan is to set the Progress tab's disciplines per degree instead of from one CS-based list. For CS: Theory & Algorithms, Systems & Networks, Software & Craft, AI & Data Science, Mathematics & Science. College modules go to Inquiry & Society. UEs are decided later. "General & Electives" is to be removed. Open questions: where theses and projects go, hand-tagging the most common degrees first, how second majors and minors are treated, and the line between faculty core modules and general education.
- **AI tailor for the Resume.** Paste a job description and get suggestions: entries to show or hide and their order (ticked by default), and rewrites of points with keywords in bold (unticked by default, each shown before and after and editable). Nothing changes until Apply; Undo reverts the last Apply. Rules for the model: never invent experience, tools, numbers or outcomes; keep a rewrite about as long as the original; flag a rewrite that adds a number; skip a rewrite of a point edited since. Moderated has no server, so it needs the student's own API key, typed into the app and kept private. Modelled on the AI tailor in `~/Desktop/projects/resume-generator` (`server/tailor.js`, `client/src/TailorPanel.jsx`).
