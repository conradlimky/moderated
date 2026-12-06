I'm continuing work on my app "Moderated". This folder already holds everything: read `CLAUDE.md` first. It has the folder layout, my rules, the wording glossary, the saved-data keys that must not change, and the list of features that must survive.

## The job
Turn Moderated into one TypeScript + React app that I run on localhost. Everything should be TypeScript + React except the JSON data and the CSS. Then unify its look and wording, and add a Timetable tab.

## Hard limits
1. **Don't touch `backup/` or `legacy/` until the final cleanup.** `backup/moderated-nus.html` is the reference for parity checks, and `legacy/` is the source you port from. The new app is built at the top level of this folder, not in a subfolder.
2. **Build on what exists; don't start from scratch.** The app begins as a copy of `legacy/planner/`'s contents at the top level (without `node_modules`), keeping its code, data, 1,178 tests and configs. Port the Grade Predictor and Home faithfully from `legacy/`: same behaviour, same maths, same edge cases, same feature list. Don't redesign while porting.
3. **Don't drop features or details.** Check against the parity list in `CLAUDE.md` and against the backup file. Anything you can't carry over, tell me before removing it.
4. **Save my data the same way.** Keep every saved-data key. Save immediately after each user action.

## Working efficiently
- Trust `CLAUDE.md` and the two READMEs instead of re-exploring the whole codebase. Read the files you are about to change, and the legacy file you are porting.
- While working, run only the tests for what you changed. Run the full suite and the browser checks at the end of each phase.
- Keep a task list. Commit to git at the end of each phase.
- **At the end of each phase, stop and give me a short report:** what changed, what was checked, anything I need to decide. Wait for me to say "continue".
- Only ask me about decisions that can't be undone. For everything else, pick the sensible option and say so in the report.

## Phase 0: One app on localhost
1. Run `git init` and commit `backup/`, `legacy/`, `CLAUDE.md` and `PROMPT.md` as the first commit, so they stay in history after cleanup. Then copy the contents of `legacy/planner/` to the top level. Exclude `backup/` and `legacy/` from vitest, `tsconfig`, Tailwind `content` and (later) Playwright. Run `npm install` and `npm test` to confirm 1,178 tests pass before you change anything. Commit.
2. Set Vite's port to 5173 with `strictPort`. Browser storage is tied to the port, so it must never change. Remove `vite-plugin-singlefile`, `build.py`, the base64 iframes and `shim.js`. Replace `shim.js` with one small storage helper that catches errors.
3. **App shell in React:** four tabs (Home, Grade Predictor, Module Planner, Timetable) with hash addresses (`#home`, `#grades`, `#planner`, `#timetable`), so a refresh keeps you on the same tab.
   - The tab bar and the Moderated wordmark look exactly as they do in the backup.
   - Turn `common.js` and `common.css` into shared modules and styles.
4. **Home:** port `legacy/shell.html` to React components, keeping every field, rule and message.
5. **Grade Predictor:** port `legacy/grade-predictor/moderated.html` to React + TypeScript.
   - First, move its logic into pure functions in `src/lib/grades/`: terms and academic years, scheme guessing, statistics, `erf` / `PhiInv`, predictions, targets, S/U rules, GPA and AU totals, and the three-way merge with the planner.
   - Write vitest tests for each function. Check them against the legacy code's outputs on the same inputs.
   - Then build the UI, including drag and drop between terms. Use `@dnd-kit`, which the planner already uses.
6. **Mount the Module Planner directly**, with no iframe. Replace the `postMessage` refresh and tab messages with shared React state or a storage subscription, so all tabs update immediately when any of them saves.
7. **Bring my data across.** The app must accept `#preset=`, `#import=` and `#i=` links (see `CLAUDE.md`), so I can open a save link copied from the backup at `http://localhost:5173/`. Also add Home buttons **Download save file** and **Load save file**, a JSON file of every saved key.
8. **Tools in TypeScript:**
   - Rewrite `legacy/planner/scripts/courses.py` as `npm run update-data`, a Node script that produces the same `courses.json`.
   - Port the checks in `legacy/tests-py/` to `@playwright/test` in TypeScript (`npm run test:e2e`). Start with: combos, removal, waived, user_state, dialogs, explore, pathways, progress, homecheck, visual.
   - Port `legacy/tools/unused.py` as `npm run check-unused`.
   - After this step, the project needs no Python.
9. **Commands:** `npm run dev`, `npm run build`, `npm run preview`, `npm test`, `npm run test:e2e`, `npm run update-data`. Add a README with setup steps (Node 20+).
10. **Parity check:** load the same save link into `backup/moderated-nus.html` and into the new app. Compare screenshots of every tab and dialog. Report every difference.

## Phase 1: One look and one vocabulary
1. **One style file** for colours, fonts, radii, shadows and spacing, used by Tailwind and the app's CSS.
   - Settle the drifted values: the border is `#dfe3ec` in Home and the Grade Predictor but `#cdd4e4` in the planner, and the same colours have different names (`mute`/`muted`, `soft`/`canvas`, `pin`/`accent`).
   - The success and error colours exist only outside the planner; add them to the shared file.
   - Load the fonts once: IBM Plex Sans Condensed, IBM Plex Mono and Archivo Black.
2. **Shared controls** used in every tab: buttons, chips, toggles, tabs, dialogs (the planner's `Dialog.tsx`), inputs, empty states, and one icon set.
3. **Apply the glossary** in `CLAUDE.md` to every piece of text the app shows. Add `npm run check-terms`, which fails if "course", "MC" or "CAP" appear in the app's own text, ignoring text that comes from NUSMods. Make it part of `npm run build`.
4. Before and after screenshots of every tab. Run the full test suites.

## Phase 2: Timetable tab
1. **Data:** extend `shared/nusmods.ts` to load `api.nusmods.com/v2/<acadYear>/modules/<code>.json` and read `semesterData[].timetable` (lesson type, class number, day, start and end time, weeks, venue) and the exam date.
   - Keep the results in the browser and refresh them in the background once a day.
   - When offline, say so clearly.
   - Semesters whose timetable isn't published yet can use last year's, clearly labelled as an estimate.
2. **It shares the plan:** choose a semester and the mods placed there in the Module Planner appear. Adding or removing a mod in Timetable changes the plan, and the other way round. There is one list.
3. **Grid:** Monday to Friday, 8am to 10pm; Saturday only if needed. Each mod gets its own colour from the shared palette. On phones it shows a list per day.
4. **Choosing classes:**
   - One class per lesson type. All sessions of the same class number go together.
   - Clicking a lesson shows its alternatives faintly; clicking one switches to it.
   - Lessons can be locked and mods hidden.
5. **Clashes:** flag two sessions only when they overlap in time and share at least one week. Flag exam clashes too. Show total AU and weekly contact hours.
6. **Saving:** save after every change, and include the timetable in the save link and save file.
7. **Structure and tests:** put the logic in `src/lib/timetable.ts`: grouping, weeks, clashes. Give it vitest tests, plus a Playwright check.
   - NUSMods' open-source code (MIT licence) can be used as a reference for edge cases.
   - Credit any code you copy from it, the same way the planner credits its original source.

## Phase 3: Extras
1. **Auto-arrange:** find a clash-free set of classes that respects preferences (no 8am lessons, a free day, lessons kept together). It never moves locked lessons.
2. Calendar export (`.ics`) and an exam schedule view.
3. **Data freshness:**
   - `npm run dev` warns if `courses.json` is more than 7 days old.
   - Home warns when a degree file's `reviewedOn` / `batches` don't cover the current academic year.
   - The app tries the new academic year's NUSMods data automatically and falls back to the previous year until it's published.

## Final cleanup (only after I confirm)
When all phases are done, every parity check passes, and I've said the app is ready:
1. Delete `backup/` and `legacy/` with `git rm`, and remove their exclusions from the tool settings.
2. Remove `PROMPT.md`. Update `CLAUDE.md` so it describes the finished app instead of the migration: drop the legacy and backup rows and the porting notes, and keep the rules, glossary, saved-data keys, feature list and open items.
3. Make sure `npm run build`, `npm test`, `npm run test:e2e`, `check-terms` and `check-unused` all pass. Commit with a message naming the first commit, where the old files can be recovered.

Begin with Phase 0, step 1.
