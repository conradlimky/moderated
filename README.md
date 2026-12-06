# Module Planner

The Module Planner of the Moderated site: React 19 + TypeScript + Vite + Tailwind, no backend.
A plan is saved in the browser (`localStorage`); old `#i=` share links still open.

- `src/lib/`: the planner's rules, no UI. `compose.ts` builds a degree from the data layers,
  `generate.ts` makes sample plans, `prereqs.ts` holds the prerequisite and bridging rules,
  `requirementAllocation.ts` decides which row each course fills, `specialisations.ts` the
  focus areas / business majors / elective tracks, `studyPlan.ts` the plan utilities.
- `src/hooks/useStudyPlan.ts`: the plan's state and every action on it, saved as it changes.
- `src/components/`: the screens. `Dialog.tsx` is the one dialog shell, `CourseDialogs.tsx` the
  add and edit course forms, `SemesterGrid.tsx` the semesters, `StatsSummary.tsx` the cards.
- `shared/`: types, the NUSMods client, the sync with the Grade Predictor, and `data/`
  (see `shared/data/README.md` for how degrees and programmes are written).
- `scripts/update-data.ts` (`npm run update-data`): rebuilds `shared/data/courses.json` from an NUSMods dump.

```bash
npm install
npm run dev      # local development
npm test         # every degree, college and programme is checked end to end
npm run build    # the site in dist/; `npm run preview` serves it on port 5173
```
