# Progress

## Waiting for you
- **Residential houses as halls?** OSA lists four newer houses (Pioneer House, LightHouse, Helix House,
  Valour House; [OSA's 2025 student-group list](https://osa.nus.edu.sg/wp-content/uploads/2025/04/participating_student_groups.pdf),
  [ORL housing FAQ](https://uci.nus.edu.sg/resources/faqs/housing-student-and-faculty)). Should they appear
  under Halls in Home's Residence field (or a third "Houses" group)? Only the six halls are listed for now.
- **NUSync's directory needs your sign-in.** NUSync lists groups only to signed-in students (anonymous visits show "Groups (0)"), so `npm run update-ccas` can't fetch it. To add NUSync's groups and categories: sign in at nusync.nus.edu.sg, open the group list (club_signup?view=all, every group shown), save it (File → Save Page As…, HTML only), then run `npm run update-ccas -- <saved file>`. The reader is tested on sample markup only; if it finds no groups, send me the saved page.
- **Varsity / recreational tags are empty.** NUS's sports pages block automated reading, so `shared/data/ccas/varsity.json` has no teams. Paste the team list from the OSA Sports page (or tell me where it is) and I'll fill it; the two "(Recreational)" groups on the RAS list are tagged RAS already.
- **Business clubs to confirm:** NUS Management Consulting Club, 180 Degrees Consulting NUS and NUS Real Estate Fund Management Club were seen only in search snippets, so they're left out. Say if they should go in.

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
