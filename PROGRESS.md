# Progress

## Waiting for you
Nothing yet.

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
