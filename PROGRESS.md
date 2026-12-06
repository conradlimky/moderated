# Progress

## Testing checklist (start here)
Every phase of the original prompt and of NEXT.md is done and committed. Nothing of the final cleanup
has been started: `backup/` and `legacy/` are untouched. Tell me what you find; I'll fix it and re-run
the checks after each fix. When you say testing is done, I'll do the final cleanup.

**Start the app**
1. `npm install` (once), then `npm run dev`, and open http://localhost:5173/.
2. Checks: `npm test`, `npm run test:e2e`, `npm run build` (all pass now: vitest 1,364; Playwright 100
   passed, 2 skipped).

**Compare with the old build using a save link**
1. Open `backup/moderated-nus.html` (double-click) and set up a student there, or use your own data.
2. On its Home, click the barcode ("Copy save link").
3. Paste the link's `#preset=…` part after http://localhost:5173/ and open it. The app now always asks:
   choose **Load entire plan**. Everything should be there: profile, plan, grades, timetable.
4. Go through each tab side by side with the old file.

**Original prompt**
- Home: name, matric number, matriculated term; degree with sub-option, second degree, second major, up
  to 3 minors; Residence (colleges and halls); admission; global pathways; disabled programmes with
  reasons; the cohort note under the degree; the wordmark and initials badge.
- Calculator: add from NUSMods search or custom; edit; drag between terms; assessments with weights and
  scores; cohort mean/SD; predicted and target grades; S/U checks; GPA per term and cumulative.
- Planner: Generate Plan (top right, disabled until Home has a degree); columns and rows; drag and drop;
  add/edit/waived dialogs; prerequisite warnings; details dialog; requirement buckets; specialisations;
  print view; phone layout.
- Timetable: the plan's modules for a term with NUSMods lessons; pick classes; lock; hide; clashes;
  exams view; Auto-arrange (press again for another arrangement, Back/Forward, Use, Undo); calendar file.
- Progress (spider, river, network) and Explore (minors, second majors, pathways).

**NEXT.md**
- Phase 0: "Calculator", "Planner", "module" wording everywhere; Halls in Residence; Auto-arrange
  repeats; the discipline tag fixes.
- Phase 1: Home warns when a year has no NUS calendar. In the Timetable: "Add commitment"; hover, drag,
  tap or keyboard on empty hours; Date vs Week/Day entry (try "W2 Thu", "Recess Mon", a date in a
  vacation, "W14 Mon"); Typical week vs a week (today's marked); "Show past"; clashes with lessons;
  commitments in the calendar file.
- Phase 2: Planner's Modules | Commitments switch (December and May–Jul columns, Continue next term,
  never counted in AU). Explore's Modules | CCAs (your residence first, Business clubs, add to a term).
  The CCA directory button in the commitment form.
- Phase 3: Progress's Load (semester bars, hours per AU, week by week with busy weeks) and Journal (goals
  done/dropped/reopened, dated entries). "+ Due date" under Calculator assessments; due dates on the
  Timetable's days and in Due soon.
- Phase 4: under Home's barcode, **Backup** and **Share**. Open a share link in another browser profile:
  it offers Load academic plan / Overlay plan / Keep mine, saying what each replaces. Overlay: faint
  modules under each Planner term (shared ones marked); in the Timetable, striped lessons and commitments,
  green free hours and the "Free for you and …" list; rename, hide or delete overlays on Home. Open a
  newer link from the same person: the overlay updates.
- Phase 5: Calculator → Points under the board. Business School degree: the SEP points (partly
  published); Computing degree: the SEP-CCA template; a hall as Residence: the hall template. Other
  students see none. Change levels, add entries, fill in template values.
- Phase 6: Resume tab. Check each section against your data; click text on the page to edit it; change
  the underlying commitment and see the edit kept ("edited", then Reset); reorder (drag or ↑ ↓); switch
  entries off; GPA, relevant modules, planned items and skills toggles; Download PDF (print to PDF) and
  Download .tex.

**Still waiting for you:** the list below.

## Waiting for you
- **NUSync's directory needs your sign-in.** NUSync lists groups only to signed-in students (anonymous visits show "Groups (0)"), so `npm run update-ccas` can't fetch it. To add NUSync's groups and categories: sign in at nusync.nus.edu.sg, open the group list (club_signup?view=all, every group shown), save it (File → Save Page As…, HTML only), then run `npm run update-ccas -- <saved file>`. The reader is tested on sample markup only; if it finds no groups, send me the saved page.
- **Points (Phase 5):** the Business School GPA-to-points rule is assumed (GPA ÷ 5 × 60); the FASS seniority rule is Moderated's estimate (see below).

## Original prompt, Phase 2: Timetable (commit 70899ef)
Reported in the session. In short: the Timetable tab (between Module Planner and Progress) shows
the plan's mods for one term with NUSMods lessons, kept for a day; estimates from last year;
offline messages; classes, faint alternatives, locks, hiding; clashes by shared weeks; exam
clashes; AU and contact hours; a list per day on phones; saved under `moderated.timetable`.

## Original prompt, Phase 3: Extras
**What changed**
- **Auto-arrange** (Timetable side panel): three preferences, saved at once (no lessons before
  9am, keep a weekday free, keep lessons close together), the Auto-arrange button, a sentence on
  what it did, and Undo. `arrange()` in `src/lib/timetable.ts` is a branch-and-bound search:
  clashes cost most, then the free day, then early lessons, then gaps, then each class changed
  (so it changes as little as it can). Locked lesson types and hidden mods never move. Classes
  at the same times are tried once, and a step budget keeps it fast on big mods.
- **Calendar file (.ics)**: "Calendar file" opens a dialog with week 1's Monday (from
  `shared/data/rules/academic-calendar.json`, or estimated by rule and labelled so). Editing it
  is saved per term. Every meeting of each chosen lesson (recess week skipped in semesters) and
  each exam become events in Singapore time. Hidden mods are left out.
- **Exam schedule**: a Week / Exams switch on the grid card (saved), exams by day in date order,
  clashes named on both exams, and mods without a final exam listed.
- **Data freshness**:
  - `npm run dev` warns when `courses.json` is over 7 days old (`scripts/data-age.ts`, a Vite plugin).
  - Home shows a note under the degree (and second degree) when its file's `batches` leave out the
    student's matriculation year, or `reviewedOn` is before this academic year began.
  - One rule for which NUSMods years to try (`nusmodsYears`): next academic year first, then the
    years before it, for search, mod pages, the Calculator's lists and the Timetable.
- One download helper (`src/lib/download.ts`) used by Home's save file and the calendar file.
- "Modular Credits" in the Progress graph now reads "Units"; check-terms bans that spelling too.

**Checked**: vitest 1,307 passed; Playwright 84 passed (2 skipped, as before); check-terms,
check-unused and build pass. Auto-arrange, the exams view and the export dialog were also tried
by hand on real NUSMods data.

**Decided**
- NUS's week-1 dates are listed for AY2023/24 to AY2025/26 only. Later years use a rule
  (2nd Monday of August / January; special terms 2nd Monday of May, 4th Monday of June) and the
  dialog says it's an estimate. Please add AY2026/27's dates when NUS confirms them.
- The Home note shows for most degrees today, because most degree files list older cohorts.
  That's the rule as written; it's a note, not an error.
- Asking NUSMods for next year's data costs one "not found" request per session until it's published.

**Look at**: the Home note's wording, and whether Auto-arrange's priorities (free day over
no-early over compact) match what you want.

## NEXT.md Phase 0: Fixes to existing
**What changed**
1. **Names and glossary.** Grade Predictor → Calculator, Module Planner → Planner. The app now says
   "module" / "modules" everywhere (this reverses the earlier "mod" rule, as NEXT.md asks).
   `check-terms` bans "mod(s)" as whole words (not "Moderated" or "NUSMods"), "course", "MC",
   "Modular Credits", "CAP" and the old tab names. New: `npm run check-terms -- --fix` rewrites the
   flagged strings with one rule (`inGlossaryWords` in `shared/glossary.ts`); it reworded about 375
   places in code and data. File names and paths (`courses.json`, `/modules/`) are left alone.
   Saved requirement mappings under older row names ("…courses", "…mods") are read under the new names.
2. **Tab bar:** Calculator, Planner, Timetable, Resume, Progress, Explore. Home opens from the wordmark.
   Addresses `#home #calculator #planner #timetable #resume #progress #explore`; `#grades`, `#visualise`
   and `#plan` are rewritten to the new ones; save-link hashes still work. Progress and Explore have
   their own panes, drawn by the Planner (one plan state, so Explore's "Load generated plan" still
   loads into the Planner). Resume is a placeholder.
3. **Generate Plan** is at the top right of the Planner's header, disabled with "Enter your degree on
   Home first" until Home has a degree; it asks before replacing a plan with modules in it (a dialog
   instead of the browser's confirm box). Removed from Home. "Sample plan" now reads "generated plan"
   (Explore's buttons and labels, the load dialog).
4. **Residence** replaces College on Home: two groups, Residential Colleges (from
   `shared/data/colleges/`) and Halls (`shared/data/halls/halls.json`, six halls from OSA's
   [2026/27 hall rates](https://osa.nus.edu.sg/wp-content/uploads/2026/07/Halls-of-Residence-Hostel-Rates-for-Undergraduates-as-at-17-July-2026-2.pdf)).
   A hall is saved in a new profile field `hall`; `college` and everything that reads it are unchanged.
   Picking one clears the other (a student lives in one place).
5. **Discipline tags:** CS4352 Systems; CS4235, CS4261 Theory; CS4277, CS4278 AI & Data; CS4240 Software;
   the 8 retired codes removed. Tests cover each.
6. **Auto-arrange again:** each press finds a different clash-free arrangement that is as good on
   clashes and preferences as the first, never one already shown; Back / Forward go through them;
   it says how many there were when none are left. The arrangement on show is previewed on the grid,
   and only applied (and saved) with "Use this" (Undo afterwards).

**Checked:** vitest 1,318 passed; Playwright 87 passed (2 skipped, as before), with a new
`e2e/shell.spec.ts` (tab order, old addresses, Residence, Generate Plan); check-terms, check-unused, build.

**Decided**
- Arrangements count as different when their lesson *times* differ; classes at the same times are one
  arrangement (otherwise a module with 20 identical tutorial slots would give 20 "different" answers).
- The phone tab bar uses short labels (Calc, Time, Prog) so six tabs fit.

**Look at:** the Planner header's Generate Plan button, and the wording now that it says "module".

## NEXT.md Phase 1: Academic calendar, commitments, and the Timetable
**What changed**
1. **Calendar files:** `shared/data/calendar/ay2026-2027.json` and `ay2027-2028.json`, entered by hand
   from the Registrar's PDFs ([AY26/27](https://nus.edu.sg/registrar/docs/default-source/calendar/ay2026-2027.pdf),
   [AY27/28](https://nus.edu.sg/registrar/docs/default-source/calendar/ay2027-2028.pdf), version 30/07/2026),
   with `sourceUrl` and `reviewedOn`: every period of both semesters and special terms, vacations and
   public holidays. One rule makes the weeks (`src/lib/calendar.ts`): a week runs Monday to Sunday; a
   printed period is the week of each Monday it covers, numbered when it covers several (Exam1, Exam2).
   The Timetable's old week-1 list (`rules/academic-calendar.json`) is gone: week 1 now comes from these
   files, with the old rule as an estimate for other years. Home says when this or next academic year
   has no file (today both exist, so nothing shows).
2. **Commitments** (`src/lib/commitments.ts`, saved under the new key `moderated.commitments`, so in save
   links and files): name, type (Academics, CCA, Committee, Work / internship, Competition / award,
   Personal, Break plans), organisation, role, terms, hours a week, notes, and times. A time is one-time
   (date, from, to, venue) or every week (day, from, to, venue) in all teaching weeks, odd or even teaching
   weeks, chosen weeks (any of the term's weeks, W0 and Recess included), or between two dates.
3. **Date field** (`src/ui/DateInput.tsx`): Date (type DD/MM/YY or pick from the browser's calendar) or
   Week/Day (type or pick `W2 Thu`, `Recess Mon`, `Exam1 Tue`); switching keeps the day; the date shows in
   both forms (`W2 Thu · 21/01/27`); a vacation date says it has no week; wrong input says why.
4. **Adding:** an "Add commitment" button under the module search, and the grid: each empty hour is a block
   that shows "+ Add commitment" on hover; click or drag down for longer; tap twice on touch screens (the
   first tap shows the prompt); arrow keys move between blocks and Enter opens the form. The typical week
   starts a weekly time, a chosen week a one-time event on that date.
5. **Views:** a row of week pills, Typical week then W0–Exam2, today's week underlined; a chosen week shows
   the dates on the day headings. Lessons are placed by date there too (recess has none).
6. **Past one-time events** are hidden in week views and struck out in the side list behind "Show past (n)";
   nothing is deleted. 7. **Clashes** now count lesson–commitment and commitment–commitment, compared by
   date; Auto-arrange gets recurring commitments as fixed classes. 8. **Calendar file** includes every
   commitment time in the term.

**Checked:** vitest 1,333 (new: calendar 6, commitments 9 including save links); Playwright 93
(new `e2e/commitments.spec.ts`: drag to add, clash, .ics count; Week/Day entry, week view, Show past;
keyboard); check-terms, check-unused, build.

**Decisions**
- Terms in a commitment are stored by academic year (`2026-2027:1`), not as "Year 2", so they stay right
  if the matriculation year on Home changes.
- An edit to a saved commitment is saved at once when it is complete; while it isn't (no name, end before
  start) the form says "Not saved until this is fixed". A new one is saved by "Add commitment".
- When the student sets week 1's Monday for the calendar file, the term's weeks follow it (same pattern).
- One-time events only appear in a chosen week (the typical week is for what repeats), as NEXT.md says.
- Phones keep the list per day (no grid to drag on); the button adds commitments there.

**To look at:** the grid's drag and hover prompt; the week pills on narrow screens; the form's layout.

## NEXT.md Phase 2: Commitments in the Planner, the CCA directory, and CCAs in Explore
**What changed**
1. **Planner: Modules | Commitments.** Commitments shows the same term columns with a December break after
   each Semester 1 and a May–July break after each Semester 2 (holding that year's special-term modules).
   Cards are grouped by type; Academics shows the term's modules and AU with "Open Modules view";
   "Continue next term" copies a commitment (details and weekly times) to the next term of the same kind;
   a commitment spans several terms through its terms list. Breaks are new term ids (`2026-2027:dec`,
   `2026-2027:mayjul`) in the same `moderated.commitments` key.
2. **No AU effect:** the semester load rules still read modules only; commitment hours show on the cards
   and column heads ("6 h a week"), and in Progress from Phase 3.
3. **CCA directory** (`shared/data/ccas/`): `nus.json` (91 groups) made by `npm run update-ccas` from OSA's
   RAS list for AY26/27 Semester 1 (82 groups, `ras.json`) and the business clubs (11, `business.json`);
   `residences/<id>.json` for all 6 colleges and 6 halls (25–82 groups each) from their own websites,
   with notes where a site's list was incomplete. Categories are NUSync's.
4. **Picker** in the commitment form ("CCA directory"): your residence first, then NUS-wide, then other
   residences; search and category filter; typing a custom organisation still works.
5. **Explore: Modules | CCAs.** CCAs uses the gallery and detail-dialog style, with category tabs
   (All, Business clubs, then the directory's categories). A CCA's dialog adds it to your commitments
   for a chosen term.
6. **Home** warns when the CCA directory is older than one semester (26 weeks).
7. Kent Ridge Hall's address in `halls.json` corrected to kentridge.nus.edu.sg (the old one doesn't resolve).

**Checked:** vitest 1,340 (new: `ccas.test.ts`, `update-ccas.test.ts`, terms and breaks); Playwright 92 passed,
2 skipped (new `e2e/planner-commitments.spec.ts`); check-terms, check-unused, build.

**Decisions**
- NUSync can't be read without signing in, so the script merges NUSync (when given a saved page) with the
  public lists; without one, the directory is the public lists. See "Waiting for you".
- "Continue next term" makes a copy (roles change between terms); one-time events stay with the original.
- The Planner remembers Modules / Commitments only while the page is open, like Columns / Rows.
- Tembusu's list says it includes past groups; CAPT's names come from its student site captlife.com.
- The hall websites were read in the built-in browser (they block plain downloads). At first two of them
  (KEVII and Temasek) showed a CAPTCHA; it was not attempted, and both pages loaded normally on a later visit.

**To look at:** the Commitments columns; Explore's CCA tabs (many categories); the picker in the form.

## NEXT.md Phase 3: Progress (load and journal), and deadlines
**What changed**
1. **Load** in Progress, below the graphs (`src/components/progress/LoadSection.tsx`, `src/lib/load.ts`):
   - Semester load: a bar per term (and per break with commitments), modules at AU × hours per AU plus
     commitment hours. The rate defaults to NUS's guideline, 2.5 h per AU (about 10 h a week for a 4-AU
     module; `shared/data/rules/workload.json`, from the Registrar's grade legend), and can be changed
     (saved under the new key `moderated.load`). The AU limits are untouched.
   - Week by week: for a chosen term, a bar for each week W0 to Exam2: lesson hours (the Timetable's
     classes, from NUSMods), commitment sessions (past ones included) and a count of deadlines.
     A week is outlined as busy when it has two or more deadlines or a quarter more hours than the
     term's usual teaching week.
2. **Journal** in Progress (`src/components/progress/Journal.tsx`, `src/lib/journal.ts`, new key
   `moderated.journal`): pick a term; goals can be added, edited, marked done, dropped, reopened or
   deleted; dated entries (Date or Week/Day) are listed newest first and edited in place. Past terms stay
   readable. Marked private; Phase 4 keeps it out of share links.
3. **Deadlines:** each Calculator assessment has "+ Due date" (the same Date / Week-Day field), shown under
   the row as "Due W3 Wed · 26/08/26". The Timetable shows them on the day headings of the week on show
   (and in the phone list), and lists the next two weeks' under "Due soon"; the week load counts them.

**Checked:** vitest 1,344 (new `load.test.ts`: rate, deadlines, week sums, journal); Playwright 94 passed,
2 skipped (new `e2e/load-journal.spec.ts`); check-terms, check-unused, build. Fixed a race in the date field:
switching Date ↔ Week/Day could clear the first thing typed (seen once under load).

**Decisions**
- Deadlines count in the week load as a number and in the busy-week rule, not as hours: an hour estimate
  per assessment would double-count the module's study hours.
- Commitment hours in the semester load are the hours the student gave, else their weekly times.
- Entries and goals can be deleted by the student (nothing is deleted otherwise).

**To look at:** the Load bars' colours; the journal's layout; "+ Due date" under each assessment row.


## NEXT.md Phase 4: Save links for sharing, and overlays (commit c30c839)
**What changed**
1. **Two links from Home's barcode.** The barcode is centred with **Backup** and **Share** under it (the
   "Copy save link" caption is gone); clicking the barcode copies the backup link. The pressed button turns
   into "Link copied" in the old style; the manual-copy box is the fallback for both.
   - A share link holds the name and academic setup from the profile, the plan, timetable and commitments.
     It never holds the matric number, hall, grades, journal, load rate, resume or overlays. It records
     `"$kind":"share"`; a link without that (every link made before) opens as a full backup.
   - Every saved key falls in one group by its name (`keyGroup` in `src/lib/saveLink.ts`): profile,
     academic, timetable, commitments, site, or private. Any new key is private until it is given a group.
2. **Opening any link or save file always asks** (even on a blank device):
   - **Load entire plan** (backups only), **Load academic plan** (modules, waivers, degree, majors, minors,
     matriculation term; your name, matric number, residence, commitments, timetable, grades and journal
     stay), **Overlay plan**, **Keep mine**.
   - Each load says exactly what it replaces ("Replaces your plan (1 module) and waivers, your Home
     profile, your timetable, your journal.").
   - The same link can be opened again in the same tab and is asked about again.
3. **Overlays** (`src/lib/overlays.ts`, new key `moderated.overlays`):
   - Saved under the person's name; several allowed. A newer link with the same name refreshes the
     overlay and keeps your name for it and whether it is on.
   - Home lists them: rename, Show on/off, delete.
   - Timetable: an Overlays row of on/off chips; their chosen classes and commitments for the week on show
     drawn striped and faint behind yours (by academic year, so a friend in another year lines up);
     hours everyone is free are tinted, with a "Free for you and …" list (weekdays 08:00–22:00).
   - Planner: under each term, each overlay's modules in that academic year, with shared ones marked.
   - Overlays are only drawn: never in clashes, Auto-arrange, contact hours, AU, requirements or load.

**Checked:** vitest 1,349 (new `overlays.test.ts`: key groups, share contents, academic load, refresh,
free hours); Playwright 96 passed, 2 skipped (new `e2e/share-overlay.spec.ts`; `savedata.spec.ts` now
clicks "Load entire plan"); check-terms, check-unused, build. Looked at the prompt, both overlays and the
Home list in screenshots.

**Decisions**
- "Always asks" replaced the old automatic load on a blank device, as NEXT.md says; save files ask too.
- Load academic plan keeps the profile's name, matric number and residence; everything academic in the
  profile (including minors and pathways) comes from the link, so nothing from the old plan lingers.
- A share link keeps the matriculation term (needed to line overlays up by academic year) and the
  planner profile's name and year, with its matric number blanked.
- Overlay commitments show their names, since the friend chose to share them.
- The phone Timetable shows the free-hours list but not the striped overlay blocks.
- The Planner's term columns no longer force full height (`h-full`), so the overlay box sits under the
  term instead of being clipped; the columns still stretch to the tallest.

**To look at:** the prompt's wording; the striped overlay blocks and green free-hour tint; the overlay box
under each Planner term.

## NEXT.md Phase 5: Points calculators (commit bfe4c92)
**What changed**
- **One engine** (`src/lib/points/engine.ts`). A scheme is a data file in `shared/data/points/` holding:
  - who it applies to (halls, or the degree's school), its status (official / partial / template), source
    and `reviewedOn`;
  - its parts: GPA (scaled to points), entries at levels (counted by best N, at most N a year, the latest N
    academic years, a cap; one entry per commitment or per commitment per year), and counts × points each;
  - a total that is a sum of points, or weighted out of 100.
  A value the scheme doesn't publish is `null`: the student fills it in, and until then the total says
  what is still needed.
- **Inputs** (`src/lib/points/inputs.ts`): GPA from the Calculator (or the student's own figure); entries
  made from commitments (a role's words suggest the level: "President" → EXCO); entries added by hand;
  every choice saved at once under the new key `moderated.points` (private: never in a share link).
- **In the Calculator**, under the board: a Points card shows only the schemes that apply, each with a
  status badge, its source link and date, and "The official calculation may differ."
- **Schemes:**
  - `bba-sep.json`, Business School SEP, **partial**: GPA 60 + CCA participation 10 (best 2 CCAs, 1/2/3/5)
    + leadership 5 (3 sub-committee, 5 EXCO/director/chair/head) + Caring for Community 10 (1 per
    activity; 3 for a semester with one organisation, from AY26/27) + entrepreneurship 5 + achievements 5
    (3 finalist, 5 top three) + bonus 5. Partial because how GPA becomes 60 points isn't published
    (Moderated assumes GPA ÷ 5 × 60), and the bonus is "up to 5" (Moderated counts 5).
  - `soc-sep-cca.json`, Computing SEP-CCA, **template**: commitment, achievement and leadership, at most 2
    entries a category a year from the latest 2 years; values not published.
  - `hall-template.json`, **template** for the six halls: hall CCAs at three levels and major events.

**Research** (2026-12-07; the bba.nus.edu.sg, hall and house web pages are behind a bot check, so the
PDFs and search results were read instead; no CAPTCHA was attempted):
- BBA: "SEP Allocation Grading System for BIZ Undergraduate Students", effective 15 Oct 2025,
  https://bba.nus.edu.sg/wp-content/uploads/sites/51/2025/10/SEP_Allocation-Grading-Criteria.pdf, and
  Appendix C (22 Oct 2025). Minimum GPA 3.0. Supersedes the 2023 version.
- Computing: https://www.comp.nus.edu.sg/programmes/ug/beyond/global-new/ (categories and limits) and the
  FAQ (selection is holistic; minimum GPA 3.00, no grade below C; no point values).
- Halls: OSA's Residence Admission Scheme (15 Sep 2025,
  https://osa.nus.edu.sg/wp-content/uploads/2025/09/residence_admission_scheme.pdf): returning residents
  are Category C, endorsed by the Hall Master and JCRC; RAS has no points formula and excludes colleges.
  No hall publishes values. Raffles and Sheares describe points for hall CCAs and major events in prose;
  Temasek's bursary needs 25 hall CCA points. Houses: Helix House says it has no CCA point system;
  LightHouse uses endorsements and a ballot; Pioneer House a leadership role and a portfolio; Valour House a
  holistic review. So the houses get no calculator (they aren't in the hall list yet either).
- Confirmed: Science SEP counts up to 10 CCA entries, one per CCA per year (AY24/25–AY26/27), with no
  formula (Annex A, 2 Sep 2026); Engineering (CDE) SEP uses a weighted average of GPA and the personal
  statement, weights not published; colleges and RAS use no points.
- New: FASS SEP ranks by 50% GPA, 30% seniority and 20% personal statement
  (https://fass.nus.edu.sg/wp-content/uploads/2026/09/SEP-application-flow.pdf); seniority's scoring and
  the statement's marking aren't published, so no calculator was made (it would be mostly guesswork).
  NOC has no points scheme.

**Checked:** vitest 1,357 (new `engine.test.ts`: applies-to, role levels, year/per-year/best/cap rules,
weighted and summed totals, templates, choices per part, the BBA file, every scheme file well formed);
Playwright 98 passed, 2 skipped (new `e2e/points.spec.ts`); check-terms, check-unused, build.

**Decisions**
- Level choices and switched-off entries are kept per part, so one CCA can be "2+ long-term" for
  participation and "EXCO" for leadership.
- The BBA scheme counts each CCA once (not per year); the Computing and hall schemes count per year.

**To look at:** the BBA levels' wording; whether a FASS calculator (GPA and seniority only) is wanted.

## NEXT.md Phase 6: Resume tab (commit c2a3f1d)
**What changed**
- **The Resume tab** (`src/resume/ResumeApp.tsx`, `src/lib/resume.ts`), in its place between Timetable and
  Progress. Each section comes from the app's data:
  - Header: the name from Home; phone, email and a link entered once in the tab. No matric number.
  - Education: NUS, "BComp (Hons) in Computer Science, Second Major in …, Minors in … and …; college",
    start term to expected graduation (the plan's last term, but never before the degree's usual four
    years; "(expected)" until it has passed). GPA (released grades only) and a Relevant modules line are
    opt-in; the modules are picked from completed and current ones.
  - Experience ← work commitments; Leadership & Activities ← CCAs and committees; Awards & Competitions ←
    competition commitments. Role as the title, organisation under it, terms as "Aug 2025 – Present"
    (from the calendar files), notes as bullet points.
  - Projects: added by the student. Skills: suggested from module titles
    (`shared/data/resume/skills.json`), on the page only once picked; own skills too.
  - Only terms that have begun count unless "Planned modules and commitments" is on.
- **Edits are kept.** Text edited on the page wins over the app's data and is marked "edited"; "Reset to
  Moderated data" brings that entry's text back. New commitments show up as new entries (on).
- **Content and layout apart:** content per entry (stable id, fields, bullets); layout is the order of
  sections and, per section, `order`, `enabled` and `seen` (so a new entry is on until switched off).
- **Editing:** click any text on the A4 page; the side panel (below the page on phones) drags or moves
  (↑ ↓) sections and entries, ticks entries on and off, adds and deletes entries and points, and holds the
  options and skills. Saved at every keystroke under the new key `moderated.resume` (private).
- **Downloads:** Download PDF prints the page through an A4 print stylesheet (only the page, no empty
  placeholders); Download .tex writes the same resume in the Jake's Resume structure, escaped.
  Jake's Resume (MIT) is credited under the panel and in the .tex file.

**Checked:** vitest 1,364 (new `resume.test.ts`: building from data, planned items, date ranges, edits
kept and reset, order/enabled, skills, saved-data reading, LaTeX escaping and structure); Playwright 100
passed, 2 skipped (new `e2e/resume.spec.ts`: edit in place, a source change keeping the edit, reset,
moving and switching, a skill, a project, PDF and .tex downloads, and dragging an entry); check-terms,
check-unused, build. Printed the page to PDF: one clean A4 page.

**Decisions**
- GPA on the resume uses released grades only, not the Calculator's predictions.
- The Skills section is one line ("Skills: …"); the .tex has the same line.
- Editing happens on the page itself (no separate form); single-line fields finish on Enter.
- Expected graduation follows the plan when it runs longer than four years (or a double degree).

**To look at:** the page's typeface (a serif close to Computer Modern, falling back to Georgia); the
skill suggestion list; the panel's look on phones.

## After your first look (commit 74f7c2b and the next)
- **Houses** are a third group in Home's Residence: Helix House, LightHouse, Pioneer House, Valour House.
  Saved in the profile's `hall` field like a hall: no academic effect, and no points calculator (none of
  them runs a points system).
- **FASS exchange ranking** (`shared/data/points/fass-sep.json`, partly published): 50% GPA (÷ 5), 30%
  seniority, 20% personal statement. Seniority is Moderated's estimate: a sixth of the 30% for each
  semester completed since matriculating (Semesters 1 and 2 whose exams are over), full at six; the
  student can type their own count. The statement is the student's own rating out of 10. The engine
  gained a `seniority` part.
- **Varsity teams** (`shared/data/ccas/varsity.json`, then `npm run update-ccas`: 106 groups now): no
  current official roster can be read, so a sport is listed when recent results show an NUS team:
  Badminton, Basketball, Bowling, Floorball, Football, Handball, Netball, Road Race, Swimming, Table
  Tennis, Tennis, Touch Football, Track and Field, Ultimate Frisbee, Volleyball (NTU's IVP 2023/24 results,
  https://www.ntu.edu.sg/life-at-ntu/student-life/sports/sports-excellence/ivp; NUS News on SUniG 2019,
  https://news.nus.edu.sg/teamnus-champions-again/). Sports only in NUS's 2019–20 welcome guide (Dragon
  Boat, Rugby, Sailing, Squash, Water Polo, Wushu…) are left out. Recreational tag: only the three groups
  OSA names recreational (Cross-Country, Floorball, Football).

**Checked:** vitest 1,365; Playwright 101 passed, 2 skipped; check-terms, check-unused, build.
- **Business clubs:** NUS Management Consulting Club, 180 Degrees Consulting NUS and NUS Real Estate Fund
  Management Club added at your request (their descriptions say they weren't confirmed on an official page).

## Fix round after testing (commits deca6ac to the Explore commit)
- **Design rules** (README, CLAUDE.md): no notes, disclaimers, sources or long instructions in the product,
  only short warnings about what the student entered; every design element black, white and orange.
- **Home:** Backup, Share, Download and Load save file are icon buttons under the barcode, each saying on
  hover what it does. Notes removed.
- **Calculator:** S/U card full width (eraser flush left, no blue ring); Hall points (orange highlighter)
  and SEP points (binder clip) as separate cards, the total big at the top; GPA input beside its label;
  a CCA warning only when it runs under 2 weeks or isn't counted. Same margins as the other tabs.
- **Planner:** bigger Generate Plan with the Modules | Commitments switch under it; break columns read
  Y1ST1 (December) and Y1ST2 (May–July); the commitments view counts commitments by type; the form lost
  Term, Notes, the name warning and Break plans, gained Recurs weekly and the CCA list in Organisation.
- **Timetable:** lettered sections (ACC1701A, B…); Weekly / Modules / Exams; Columns | Rows; full-width
  grid with tools and warnings below; Auto-arrange orange at the top right with Add criteria.
- **Resume:** orange folder-tab header; margins like the other tabs, the sheet at the left.
- **Progress:** Workload (Semester | Weekly, Jenga towers); the journal removed (its key kept). The
  Progress title, which the Workload header's class had knocked out of place, is back.
- **Explore:** one list of programmes and CCAs with a search and a filter panel (Show, then programme
  type and faculty, or CCA category and residence); Generate plan in orange. The NUSync page is read by
  its "Parent - Category" line (the "x1…x5" were badge counts): 283 NUS-wide groups in 31 categories, no
  halls, houses, colleges, faculties or offices; houses dropped from the residence lists. Kindle showed in
  every category because Kindle and Kindle+ shared an id; every id is unique now.

## Second fix round
- **Calculator:** the points total sits big in the middle, "<Degree> SEP Points" (or "<Hall> Points") under
  it; a double degree in two schools switches between its two SEP schemes. SoC's SEP-CCA values and hall
  points aren't published, so Moderated now fills them in with its own estimates on the Business School's
  published scale (one semester 2, a full year 3; NUS 2, national 3, international 5; committee 3, head 5;
  hall member 2, committee 3, head 5, events 1 each) and the "Points for…" boxes are gone.
- **Add buttons** read "Add <thing>" everywhere (Add commitment, Add module, Add time, Add skill…).
- **Planner:** Commitment View, an eye button as wide as Generate Plan, under it.
- **Timetable:** Generate Timetable with Add criteria (and Undo) inside it, Exam View under it; Columns /
  Rows at the left; Add module and Add commitment side by side under the grid; cards one height, from the left.
- **Resume:** downloads under the page; the side panel starts level with the page.
- **Workload:** centred, no legend, NUS's 2.5 hours per AU with no setting.

## Third fix round
- **Generate Timetable:** every section of a module (ACC1701A, B, C…) is tried, not only the one loaded;
  no clashes always comes first, so criteria can't cause one; clashes among lessons that can't move are
  counted. Clashing lessons are drawn full size and overlapping (they used to be squeezed side by side,
  which looked like lessons shrinking). The criteria are a dialog: no lessons before / after, days off,
  any one weekday free, keep-free times, at most N hours a day, fewer days, lessons close together.
  Undo steps back through every arrangement, not just the last one.
- **Timetable dragging:** drag a lesson anywhere; it takes the class of its own type that starts nearest
  where it was let go, from any section; a section change moves the other lesson types to their nearest
  classes in that section. The cards under the grid fill its width, equal widths.
- **Generate Plan:** an orange block like Generate Timetable's, with Undo (back through every generated
  plan) and Add criteria: aim for N AU a semester, most double counting (fewer modules when a minor or
  second major can share them: Business + Economics minor 32 → 29), lighter final year.
- **NUS College:** NEP3002 is the default Impact Experience Project; a NEP module is 8 AU split 2 AU over
  its four semesters, wherever it is added (saved plans are corrected on load).
- **Home:** the icon buttons' hover text is drawn by the page (the browser's own tooltip wasn't showing).
- **Calculator:** a double degree's SEP switch sits at the card's top right.

## Fourth fix round
- **CCAs:** names say NUS ("The National University of Singapore History Society" → "NUS History Society",
  "… of NUS" → "NUS …"), which also merged groups NUSync listed under both spellings (271 groups). The
  Business and RAS tags and the Business clubs filter are gone. Each group tied to a faculty has it as a
  tag (CDE -, FoS -, FASS - prefixes, and a hand-kept list in `faculties.json`); the Business School has
  BizAd Club, MINT, NUS Women in Business, the consulting and finance clubs and more. NUS publishes no
  list of clubs under the BizAd Club, so the BizAd Club tag is on the club itself and its own bodies
  (BizCare, BREN).
- **Explore:** Faculty is chips like the other filters, shown for programmes and CCAs alike, with BizAd
  Club right after NUS Business School.
- **Generate Plan:** no "Replace your plan?" prompt (Undo brings a plan back); a "Lighter" criterion
  with a semester (Y3S1 by default).
- **Undo (both):** a Generate press that changes nothing no longer adds a step, so Undo goes once every
  real change is undone.
- **Module variants (Timetable):** a section is a run of lettered codes from A with the same title
  (NGN2001A…M, FIN3101A–C; 45 such modules in the catalogue, plus those NUSMods alone lists, like
  ACC1701A–D); a lettered code outside a run (ACC1701X, CS1010E, CS1231S) is a module of its own. The
  grid names the section. A clicked lesson shows the same lesson type in every section and in every
  module of its family (the pattern a college row names: NTW*, NHS*, NST*, UTC11*, RVX*…); clicking
  one takes that section, or swaps that module into the plan. Dragging does the same by nearest time.

## Review round (before the redesign)
A sweep of 1,300 generated plans (every degree × college × plain / minor / second major / double
degree) and two code audits (wording and design rules; logic and data flow). What was fixed:
- **Generate Plan:** a plan that can't keep every semester at or under 26 AU in four years, or
  would place a module before its prerequisite, takes a fifth or sixth year (127 five-year and 6
  six-year plans in the sweep, such as Data Science + Law). College modules keep their early place.
- **Module sync:** moving the matriculation year later no longer deletes the Calculator's modules
  from the plan (a term before matriculation is published as year 1); an AU edit in either tab
  reaches the other and the Timetable's total; a module added in the Calculator or the Timetable goes
  in the plan even if the Planner had it waived; NEP3002 is listed with its 8 AU and shown in each of
  its four semesters in the Timetable (2 AU each).
- **Save links:** "Load academic plan" keeps the Calculator's grades (the sync starts afresh, so its
  modules join the loaded plan instead of reading as removed); "Overlay plan" keeps only what a share
  link holds of the other person (never their matric number, grades or resume).
- **Timetable:** Generate Timetable applies to the term and choices as they are after its loads, not
  as they were at the click; Undo restores classes and sections only (locks, hidden modules and
  colours changed since stay); a section change drops locks made on the old section; the calendar
  file dates lessons as the grid does (from NUS's calendar or the student's week 1); a family module
  planned in another term isn't offered as a variant.
- **Commitments:** one `termWeeksOf` for every tab (Timetable, Planner, Progress), reading the
  student's week 1 and NUS's calendar alike; a one-time commitment with no term still counts for
  points; odd/even weeks count as half a term.
- **Calculator:** points fields take decimals as typed ("4.25"); a double degree's SEP scheme pick is
  saved (`picks` in `moderated.points`).
- **Planner:** the Columns / Rows layout is saved (`moderated.planner`); removing a special term asks
  in a dialog, not the browser's prompt.
- **Home:** the degree-data warning ("Check with your faculty…") and the missing-calendar warning
  are shown (they were computed but never drawn).
- **Wording:** AU everywhere ("units", "u", "Credits", "AUs" are gone); notes, disclaimers, source
  links and instructions removed from Explore, the Planner's dialogs and cards, Progress, the
  Calculator's module page and the calendar-file dialog, per the design rules; "Remove" for taking
  things out, "Done" to close; sentence case for labels.

## The redesign: the plotted sheet
Run with the antialgorithm skill: the start point was rolled from outside (a seed over method,
colour, region and voice), the obvious answer (the cut-paper stationery on felt the site had, and
the dark-mode dashboard it would otherwise become) was named and set aside, and the look was
taken from the subject instead: a plan is a drawing to scale, so the site is a plotted survey
sheet. The version before it is the git tag `pre-redesign` and
`backup/moderated-pre-redesign-2026-12-07.zip`; `git checkout pre-redesign` brings it back.
- **The ground:** the blue page carries a fine coordinate grid (a line every 24px, a heavier one
  every fifth), fixed while the page scrolls (`src/shell/shell.css`); the tab bar's tabs are set
  in the wide survey capitals, the open one underlined in orange.
- **Titles:** every tab opens with its name as one very wide word (Archivo at 125% width) on an
  orange datum line, the tab's main controls (Generate Plan, Generate Timetable, Commitment view,
  Exam view) standing at the line's right end (`Title`, `src/ui/Title.tsx`). Home's lanyard hangs
  from the line. The bookmark, sticky note, ship tag, folder tab, time card, pencil, eraser,
  highlighter and binder clip are gone.
- **Sheets:** white, a one-pixel ink rule, square corners everywhere (every radius token is 0,
  Tailwind's `rounded-*` included), no drop shadows (`.svy-sheet`, `--shadow-*`). A sheet's heading
  is a black title box at its top-left corner (`SheetHead`); the orange rule under it can carry a
  share (the S/U sheet's rule is as long as the Year 1 allowance used).
- **Fills instead of hues:** categories, requirement parts, Timetable modules and the Progress
  disciplines are told apart by ten fills in black, white and orange only: solid white, orange
  tints, ink and orange hatching, stippling, horizontal rules and cross-hatching
  (`--hatch-o`, `--hatch-k`, `--lines-k`, `--dots-o`, `--dots-k`, `--cross-o` in `tokens.css`;
  `fillFor` / `swatch` in `src/lib/swatch.ts` hash a category's colour to a fill, so a category
  keeps its fill wherever it is drawn: module cards, waived cards, the stats sheets' bands, the
  print view's legend, the details dialog's pill). The `--mod-*` palette is the same set.
- **Data in the method:** each semester column has a load gauge up its left edge, filled to the
  share of the normal 20 AU; a stat card's left band is its category's fill; the S/U heading's
  rule is the allowance used; a Timetable lesson's fill is its module's, faint for alternatives.
- **States:** `--ok` is ink and `--bad` the dark orange, so a warning is orange and a figure in
  order needs no colour. The greens, reds, blues, yellows, ambers and greys that were hard-coded
  (dialog pills, the double-count warning, the review chips, the edited-resume highlight, the
  Progress disciplines, the Calculator's bell curve and ruler) are now tokens or white alphas.
- **Checks:** vitest 1389, `npm run build` (with `check-terms`), `check-unused`, Playwright 109
  (the title selectors in `e2e/` now read `.svy-title` and `.svy-head`). The drawing parity test
  compares geometry and text, not fills, strokes or radii.
