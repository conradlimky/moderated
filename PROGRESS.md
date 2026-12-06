# Progress

## Waiting for you
- **Residential houses as halls?** OSA lists four newer houses (Pioneer House, LightHouse, Helix House,
  Valour House; [OSA's 2025 student-group list](https://osa.nus.edu.sg/wp-content/uploads/2025/04/participating_student_groups.pdf),
  [ORL housing FAQ](https://uci.nus.edu.sg/resources/faqs/housing-student-and-faculty)). Should they appear
  under Halls in Home's Residence field (or a third "Houses" group)? Only the six halls are listed for now.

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
