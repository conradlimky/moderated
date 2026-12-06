# Moderated: next phases

## Context
This file continues the job from the prompt I pasted at the start of this session (the "original prompt" below), in the same session.
- **When to start:** once the original prompt's work is done up to and including the Timetable extras: auto-arrange, calendar export, the exam view and the data freshness warnings.
- **The original prompt's final cleanup** now happens at the end of this file instead, after I've tested.

I'm an NUS student, and **Moderated** is my planning app for NUS students. By the time you start this file, it's a TypeScript + React app (Vite) that runs on localhost, with Home, the Grade Predictor, the Module Planner (with Explore and Progress inside it) and the Timetable. **Read `CLAUDE.md` before anything else.** It has my rules, the wording glossary, the saved-data keys that must not change, and the feature list.

`backup/` and `legacy/` still exist. Don't change them until the final cleanup at the end of this file.

This file:
1. **Restructures the tabs and renames things (Phase 0).** The tabs become, in this order: **Calculator, Planner, Timetable, Resume, Progress, Explore**. Home stays, reached through the Moderated wordmark.
2. **Adds commitments** (CCAs, committees and other activities), a CCA directory, workload and a semester journal, plan sharing with overlays, and points calculators (Phases 1–5).
3. **Adds a Resume tab** that builds a resume from the student's commitments, grades and modules, which they can then edit (Phase 6, the last phase).

## Ground rules
1. **Build on what exists.** Extend the current code, components, styles and tests. Don't rewrite working parts or start anything from scratch.
2. **Don't drop features or details.** Everything in `CLAUDE.md`'s feature list keeps working, even when it moves to a different tab. If something has to change in a way that removes a behaviour, log it for me (see "How to work").
3. **Keep my data safe.**
   - Keep every saved-data key; add new keys rather than repurposing old ones.
   - Save immediately after every user action.
   - Never override a user's action or go back to an earlier saved state.
   - Nothing a user entered is deleted unless they delete it.
4. **Write general rules, not special cases.** One rule that covers every case beats a list of exceptions.
5. **Follow the glossary and use the shared controls and styles** for everything new. `npm run check-terms` and `npm run check-unused` must pass.

## How to work
- Trust `CLAUDE.md` and the READMEs instead of re-exploring the whole codebase. Read only the files you're about to change.
- **If an item in this file turns out to be done already, check it works, note it in the report, and skip it.**
- While working, run only the tests for what you changed. Run `npm test`, `npm run test:e2e` and `npm run build` at the end of each phase.
- Keep a task list, and commit at the end of each phase.

**I'm leaving this to run overnight.** This replaces the original prompt's "stop after each phase and wait for continue" rule, for its remaining phases and for this whole file:
- **Don't stop between phases or wait for me.** Go straight on to the next phase.
- **At the end of each phase,** run the full checks and commit. Then add the phase's report to `PROGRESS.md`: what changed, what was checked, what you decided, and anything I should look at.
- **If something needs my decision,** or can't be undone, don't guess. Write it under a "Waiting for you" heading in `PROGRESS.md`, skip that item, and carry on with the rest.
- **If a check keeps failing after a few honest attempts,** undo that item's changes, log it in `PROGRESS.md`, and move on. Never leave the app broken at a commit.
- For everything else, pick the sensible option and record the choice in `PROGRESS.md`.
- If you're told my weekly usage is near its limit (95%), stop at a clean point, commit, and write in `PROGRESS.md` exactly where you stopped and what's next.

## Phase 0: Fixes to existing
1. **New names.**
   - "Grade Predictor" becomes **Calculator**.
   - "Module Planner" becomes **Planner**.
   - Update `CLAUDE.md`'s glossary:
     - The kept names are now Moderated, Home, Calculator, Planner, Timetable, Resume, Progress and Explore.
     - **Say "module" / "modules" in full everywhere the app shows text. Never say "mod" / "mods"** (this replaces the old rule), and still never "course", "MC" or "CAP".
   - Make `check-terms` follow the new glossary. Match "mod" and "mods" as whole words only, so "Moderated" and "NUSMods" are untouched. Text from NUSMods stays ignored.
   - Rewrite the app's existing text to match, including labels, buttons, messages and accessible labels. Code identifiers can stay as they are.
2. **New tab bar, in this order: Calculator, Planner, Timetable, Resume, Progress, Explore.**
   - **Progress and Explore move out of the Planner** and become top-level tabs, with everything they have today.
   - **Resume** is a placeholder until Phase 6.
   - **Home** stays, opened by clicking the Moderated wordmark.
   - **Hash addresses:** `#home`, `#calculator`, `#planner`, `#timetable`, `#resume`, `#progress`, `#explore`.
     - Old addresses (such as `#grades`, and any old addresses for the Planner's inner tabs) redirect to the new ones.
     - Save-link hashes (`#preset=`, `#import=`, `#i=`) keep working.
   - **Moving between tabs** still keeps everything in step. For example, Explore's "load a plan for this major" still loads into the Planner.
3. **"Generate sample plan" becomes "Generate Plan", and moves to the Planner.**
   - It sits at the top right of the Planner's header: a small but conspicuous button.
   - It's removed from Home. Everything it did there (including being disabled, with its reason, until a degree is entered) now happens on the Planner's button.
   - Everywhere else the app says "sample plan", it says "generated plan" instead: Explore's load buttons and their accessible labels, the "Load sample plan?" dialog and its message, and Home's replace prompt. Code comments can stay as they are.
4. **"College" becomes "Residence" on Home.**
   - The drop-down has two headed groups:
     - **Residential Colleges**: the colleges in `shared/data/colleges/`, alphabetical.
     - **Halls**: NUS's halls, alphabetical.
   - **Colleges keep driving academic requirements exactly as they do now.** Halls have no modules, so a hall never changes plan generation or requirements. It only decides which CCAs are listed first (Phase 2) and which points calculator is shown (Phase 5).
   - **Save a hall in a new profile field.** Leave the existing college field, and every piece of logic that reads it, untouched. An existing profile shows its college as its residence, with no data loss.
   - **Build the hall list** from NUS's Office of Student Affairs and the halls' own websites. Whether the newer residential "houses" count as halls goes under "Waiting for you"; add the clear halls meanwhile.
5. **Fix clear mistakes in the discipline tags** (`EXACT_DISCIPLINE` in `competencyData.ts`):
   - CS4352 → Systems
   - CS4235 and CS4261 → Theory
   - CS4277 and CS4278 → AI & Data
   - CS4240 → Software
   - Remove the 8 retired codes (CS1101, CS2109, MA1101R, MA1102R, MA3110, PC1141, PC1142, PC1221). Variant codes are already matched by their base code.
   - Update the tests that cover these tags.
6. **Auto-arrange can be pressed again** for a different arrangement.
   - Each press gives a different clash-free arrangement that also respects the preferences and locked lessons. It's never one already shown, until there are none left, and then it says how many it found.
   - Back and forward buttons move through the arrangements found so far.
   - An arrangement is only applied, and saved, when the student picks it.
   - This is how a student finds which class combinations of the same modules work, as backups for CourseReg.

## Phase 1: Academic calendar, commitments, and the Timetable
**Commitments** are one model shared by the Timetable and the Planner: CCAs, committees, work, personal plans, and so on. "Academics" is itself one commitment, filled in from the planned modules.

1. **Academic calendar data:** one hand-entered file per academic year, `shared/data/calendar/ay<YYYY>-<YYYY>.json`, taken from the Registrar's calendar PDFs on `nus.edu.sg/registrar`.
   - For every semester and special term, it holds each week's label and dates (W0 orientation, W1–W6, Recess, W7–W13, Reading, the exam weeks), plus vacations and university holidays.
   - Store the source URL and a `reviewedOn` date, as the degree files do.
   - Start with AY2026/27 and AY2027/28, which are both published.
   - Home warns when the current or next academic year has no calendar file.
   - If the Timetable already has week data, move it onto these files instead of keeping two sources.
2. **Commitment record:**
   - name; type: academics, CCA, committee, work/internship, competition / award, personal, break plans
   - organisation (from the CCA directory in Phase 2, or typed in) and role
   - the terms it runs in
   - optional hours per week; notes
   - schedule entries
   - Saved straight after every change, and included in the save link and save file.
3. **Every schedule entry is either one-time or recurring.**
   - **One-time:** a date, start and end time, and venue.
   - **Recurring:** weekly, on a day, with start and end time and venue. It runs in all teaching weeks (the default, W1–W13), odd weeks, even weeks, chosen weeks, or a start and end date (for vacations and special terms).
4. **Date input with two modes.** Everywhere a date is entered, a toggle switches between:
   - **Date:** type `DD/MM/YY` or pick it from a calendar.
   - **Week/Day:** pick or type a week and day, for example `W2 Thu`, `Recess Mon`, `Reading Fri`, `Exam1 Tue`.

   How the two modes behave:
   - **They always convert into each other,** using that semester's calendar file, and switching mode keeps the same day.
   - Dates are always shown in both forms, for example `W2 Thu · 21/01/27`.
   - Dates outside any semester's weeks (vacations) have no Week/Day form. Week/Day mode says so and keeps the date.
   - Wrong input gets a clear message (a date that doesn't exist, or a week the semester doesn't have).
   - The conversion is pure functions in `src/lib/calendar.ts`, with vitest tests: both directions, recess, reading and exam weeks, year boundaries, special terms.
5. **Two ways to add a commitment in the Timetable**, both opening the same form:
   - **The "Add commitment" button** next to adding modules.
   - **The grid itself.**
     - Each hour of the grid is a block (a period).
     - Hovering over an empty block shows a small "+ Add commitment" prompt. Clicking it opens the form with the day and that hour already filled in.
     - Dragging down across several empty blocks sets a longer time before the form opens.
     - In the typical-week view the form starts as **recurring**. In a chosen week it starts as **one-time** on that date. Either can be changed in the form.
     - On touch screens, where there is no hover, tapping an empty block shows the same prompt.
     - It can also be reached by keyboard: focus moves between blocks, and Enter opens the form.
     - Blocks already filled by a lesson or commitment don't show the prompt. The button still lets you add a commitment that overlaps, and the clash is flagged.
6. **Two Timetable views:**
   - **Typical week:** modules and recurring commitments.
   - **Week picker:** W0–W13, Recess, Reading, Exams, with today's week highlighted. One-time events appear only in their week.
7. **Past events are hidden, never deleted.** After its week ends, a one-time event is hidden, and "Show past" reveals it. It stays in saved data so past workload can still be counted.
8. **Clashes** cover lesson against commitment and commitment against commitment. Auto-arrange treats commitment sessions as fixed.
9. **Calendar export** includes commitments.

## Phase 2: Commitments in the Planner, the CCA directory, and CCAs in Explore
1. **Planner switch: Modules | Commitments.** Both use the same term-by-term grid.
   - Cards are grouped by type. Academics shows the term's AU and links to the Modules view.
   - "Continue next term" copies a commitment forward, and a commitment can span several terms.
2. **Commitments never count toward the AU load limits** (underload 18, normal 20, max 26). Those stay modules-only, as NUS defines them. Commitment hours appear only in the Load section (Phase 3).
3. **Break columns** for the December vacation, and for the May–July vacation with Special Terms 1 and 2. They hold internships, exchange or IEx trips, vacations, and special-term modules.
4. **CCA directory** in `shared/data/ccas/`:
   - **`nus.json`:** made by `npm run update-ccas` from NUSync's public directory (`nusync.nus.edu.sg/club_signup?view=all`), keeping NUSync's categories.
     - Sports groups get a varsity or recreational tag.
     - Groups on OSA's current list for the Residence Admission Scheme (RAS, the student groups that can recommend members for on-campus housing) get a RAS tag.
   - **One hand-kept file per residential college and per hall,** taken from its own website, with a source URL and `reviewedOn`.
   - **The picker** shows the user's residence first, then NUS-wide groups. It can search and filter by category. A custom organisation can always be typed in.
   - The directory is a saved copy, because the browser can't read these sites live. Home warns when it's older than one semester.
5. **Explore gets a Modules | CCAs switch.**
   - **Modules** is today's Explore, unchanged.
   - **CCAs** browses the directory with the same gallery and detail-dialog style. Its category tabs follow the directory's categories, plus a **Business clubs** category: a hand-kept, tagged list covering the Business School's clubs and other business, finance, consulting and entrepreneurship groups.
   - A CCA's detail dialog can add it straight to the user's commitments for a chosen term.

## Phase 3: Progress (load and journal), and deadlines
1. **New Load section in the Progress tab,** below the spider, river and network graphs. This is where workload lives; it isn't in the Planner.
   - **Semester load:** for each term, estimated hours per week from modules (AU × an adjustable hours-per-AU rate; check NUS's official workload guideline for the default) plus commitment hours. Shown separately from the AU limits.
   - **Week load:** for a chosen semester, one bar per week from W0 to the exams. It adds up lesson hours, commitment sessions (past ones included) and deadlines, so crunch weeks are visible.
2. **Semester journal in the Progress tab.**
   - Each term has its goals (for example "Aim: 4.5 GPA", "Keep tennis", "Apply for SEP") and dated journal entries beneath them, like a journal.
   - Goals can be marked done or dropped, and entries can be edited.
   - Past terms stay readable. Saved straight after every change.
   - The journal is private: it's never included in a link meant for sharing (Phase 4).
3. **Deadlines.** Each Calculator assessment gets an optional due date, using the same Date / Week-Day input. Deadlines appear in the Timetable week view, in a "Due soon" list, and in the week load.

## Phase 4: Sharing and plan overlays (free-time finder)
1. **Two kinds of save link, from Home's barcode.**
   - **Layout:** the barcode on Home's ID card is centred, now that Generate Plan has moved to the Planner. Under it are two buttons, **Backup** and **Share**, replacing the "Copy save link" caption.
   - **Backup** copies a full-backup link: everything, as the save link does now. Clicking the barcode itself still copies this link.
   - **Share** copies a share link: name, degree, plan, timetable and commitments only. No matric number, grades, journal or resume.
   - Each button confirms with the same "Link copied" style the caption uses now. If copying is blocked, the manual-copy box appears, as it does today.
   - The link records which kind it is. Old links still open as full backups.
   - The Download / Load save file buttons stay on Home.
2. **Opening any save link always asks what to do with it.** This replaces today's "Load it / Keep mine" prompt and still offers to keep things as they are:
   - **Load entire plan:** everything in the link, commitments included. Shown only for full backups.
   - **Load academic plan:** only the modules, waivers and academic setup. Your commitments, timetable and journal stay.
   - **Overlay plan:** keep your own data untouched, and save the other person's plan as an overlay.
   - Before anything of yours is replaced, say exactly what will be replaced.
3. **Overlays:**
   - Each overlay is saved under the other person's name. You can have several.
   - Each one can be turned on or off, renamed, or deleted.
   - In the **Timetable**, an overlay that's on shows that person's lessons and commitments translucent over yours. Slots where both of you are free are highlighted, and a list of the common free slots for the chosen week sits beside the grid.
   - In the **Planner**, an overlay that's on shows their modules translucent in each term, and marks modules you share.
   - Overlays are never edited by your actions, and never counted in your load, requirements or clashes.
   - An overlay can be refreshed by opening a newer link from the same person.

## Phase 5: Points calculators (in the Calculator)
1. **One general calculator engine** (`src/lib/points/`). Each points scheme is a data file in `shared/data/points/`, holding:
   - who it applies to (which residences or degrees)
   - its components, with weights, caps and counting rules (for example "best 4 CCAs only")
   - its source URL and `reviewedOn`
   - a status: **official** (published by NUS), **partial**, or **template** (the user fills in the weights)

   Inputs come from data the app already has: GPA from the Calculator, CCAs and roles from commitments. Anything else (achievements, events attended, talks) the user enters in the calculator.
2. **A calculator is shown only to students it applies to.**
   - **Hall points:** shown when the Residence is a hall.
     - Each hall runs its own points system for re-admission, and few publish the full rules.
     - Use what each hall publishes. Otherwise give a template the student fills in from their hall's handbook.
     - Halls and houses without a points system don't get one. For example, Helix House says it has none.
   - **BBA SEP points:** shown when the degree is in the Business School.
     - The composite is 60% GPA and 40% co-curricular parameters.
     - Take the current breakdown of the co-curricular part from the BBA "SEP Application Details" page and its grading-system document, which changed for AY2026/27.
   - **Computing SEP-CCA points:** shown when the degree is in the School of Computing.
     - It scores CCA commitment, achievement and leadership each academic year: up to two entries per category per year, from up to two years.
     - The point values aren't published, so it's a template.
3. **Check what's been found so far.** Before building, check these and look for other NUS points schemes. Log what you find in `PROGRESS.md`, with sources. Known so far:
   - Science's SEP application counts up to 10 CCA entries, one per CCA per year, with no published formula.
   - Engineering's SEP uses a weighted average of GPA and the personal statement.
   - Residential Colleges and the Residence Admission Scheme don't use points.
4. **Never show an estimate as official.** Every result shows its scheme's status and source, and a note that the official calculation may differ.

## Phase 6: Resume tab
The Resume tab builds a resume from what the student has already entered in Moderated, and shows it as a finished, clean resume. The student can then edit it directly. There's no file to import and no AI: everything comes from the app's own data plus the student's edits.

1. **Where each section comes from:**
   - **Header:** name from Home. Contact details (email, phone, LinkedIn or website) are entered once in the Resume tab and saved with the resume. The matric number never appears.
   - **Education:**
     - NUS, the degree (with second major, minors and residential college where they exist), and the start term and expected graduation, worked out from the matriculation term and the degree's length.
     - **GPA** from the Calculator, shown only if the student switches it on (off by default).
     - An optional **Relevant modules** line, picked from the student's completed and current modules.
   - **Experience:** commitments of type work/internship.
   - **Leadership & Activities:** CCAs and committees, with their roles and terms turned into date ranges (for example "Aug 2026 – Present") using the calendar files.
   - **Awards & Competitions:** add a **competition / award** type to commitments (Phase 1's list). Those commitments fill this section.
   - **Skills:** suggested from the student's completed and current modules, such as a module's subject area or key title terms ("Machine Learning", "Financial Modelling"). A suggestion only appears on the resume once the student picks it. They can add their own skills too.
   - **Projects:** not in Moderated's data, so the student adds them in the Resume tab.
   - **Only completed and current terms count by default.** Planned future modules and commitments are left out unless the student switches them on, because a resume describes what's been done.
2. **The resume stays in step with the app.**
   - When commitments, grades or modules change, the resume updates.
   - **But any text the student has edited in the Resume tab is kept,** and never overwritten by an update (the user's action is final).
     - Edited text shows a small "edited" mark.
     - A **Reset to Moderated data** option on that item brings back the generated text, only when the student chooses it.
   - New commitments of a resume type show up automatically as new entries, which the student can switch off.
3. **Content and layout are kept apart.**
   - **Content:** every entry has a stable id and an array of bullet points.
   - **Layout:** for each section, an `order` array and an `enabled` array of ids, plus the order of the sections themselves.
   - Reordering and switching entries on or off never touches the content.
   - All of it is saved straight after every change, included in the save file and the full-backup link, and **never in a share link**.
4. **Editing, in a clean format.**
   - The main view is the resume itself, on an A4 page: a clean, single-column layout in the style of Jake's Resume (MIT licence; credit it the way the app credits its other sources). There's a header, then the sections.
   - Click any text on the page to edit it in place. That covers every field and bullet.
   - A side panel (stacked below the page on phones) lists the sections and entries, so the student can:
     - drag to reorder, using `@dnd-kit`, which the app already uses
     - tick entries on and off
     - add and delete entries and bullets
     - switch GPA, relevant modules, planned items and suggested skills on or off
   - Everything uses the shared controls, styles and glossary.
5. **Download.**
   - **Download PDF** prints the page through a print stylesheet set up for A4, so the PDF looks exactly like the page. It needs no LaTeX and no server, so it also works on a future Vercel deployment.
   - **Download .tex** writes the same resume as a LaTeX file in the Jake's Resume style, for anyone who wants to compile it themselves.
   - Text is escaped correctly for each format.
6. **Tests:**
   - pure functions that build the resume from the app's data
   - keeping edited text when the source changes, and reset
   - order and enabled lists
   - date ranges from terms
   - escaping for the `.tex` export
   - a Playwright check that edits text, reorders, switches an entry off and downloads.

## When every phase is done: my testing, then the final cleanup
1. **Stop here and don't start the cleanup.** Write a testing checklist at the top of `PROGRESS.md`, and show it to me:
   - how to start the app
   - what to try for each phase of the original prompt and this file
   - how to compare it with `backup/moderated-nus.html` using a save link
   - everything still under "Waiting for you"
2. **Wait for me to test.** Fix what I report, and re-run the checks after each fix.
3. **Only when I say testing is done and the app is ready,** do the final cleanup:
   1. Delete `backup/` and `legacy/` with `git rm`, and remove their exclusions from the tool settings (vitest, `tsconfig`, Tailwind `content`, Playwright).
   2. Move anything unresolved from `PROGRESS.md`, and the "Later" list below, into `CLAUDE.md`. Then remove `PROGRESS.md`, this file, and `PROMPT.md` if it exists.
   3. Rewrite `CLAUDE.md` to describe the finished app. Drop the legacy and backup rows and the porting notes. Keep the rules, glossary, saved-data keys (with the new ones added), the full feature list (with everything new added) and the open items.
   4. Make sure `npm run build`, `npm test`, `npm run test:e2e`, `check-terms` and `check-unused` all pass.
   5. Commit with a message naming the first commit, where the old files can be recovered.

## Later (not scheduled; add to `CLAUDE.md` if it isn't there)
- **Disciplines rework:** set the Progress tab's disciplines per degree instead of from one CS-based list. Open questions: where theses and projects go, hand-tagging the most common degrees first, how second majors and minors are treated, and the line between faculty core modules and general education.

Start this file's Phase 0 once the original prompt's work is done up to and including the Timetable extras.
