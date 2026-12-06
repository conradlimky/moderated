# Programme data

Rules go from general to specific. Each layer only states what the layer below it doesn't.
`src/lib/compose.ts` reads these files and builds what the planner shows.

| Layer | Files | What it holds |
|---|---|---|
| Courses | `courses.json` (built by `npm run update-data` from NUSMods) | Title, units (`mcs` when not 4), single semester (`sem`), not offered (`x`), prerequisites (`pre`), bridging course (`b`: NUSMods precludes it for holders of an A-level maths/science subject or the English test; a planned course needing "the qualification or the bridging course" lists it as waived) |
| Other rules | `rules/legacy-ids.json`, `rules/home-only-degrees.json` | Ids older saved data may hold; the degrees Home lists that the planner has no requirements for (Medicine, Dentistry) |
| University | `rules/university.json` | 160 units, the six GE pillars and their GE course lists, the double degree framework (40% double counting, pillars read once, one common curriculum per faculty), second major and minor units and sharing limits, the minor limit, semester loads |
| Faculty | `faculties/<id>.json` | The faculty's common curriculum as rows. A pillar row (`slot` = a pillar id, or `pillar`) takes its course from the degree |
| Degree | `degrees/<id>.json` | One plain profile per degree: programme buckets, their rows, the courses it names for pillars (`pillars`), sample plan. No college content |
| College | `colleges/<id>.json` | A modifier for students in a college: which common-curriculum slots its courses replace (per faculty), courses it waives, its own rows, programme-with-waiver rule, college sample plans |
| Double degree | `double-degrees/<id>.json` | Only what an official pairing adds to the general rules: cap, double-count list, exemptions, substitutes, extra course lists |
| Second major / minor | `second-majors/<id>.json`, `minors/<id>.json` | Written like a degree's programme: `categories` (one bucket, 40 or 20 units) and `requirements` rows with `categoryId`. Names and units come from `courses.json`. A programme whose course rules aren't written yet is listed with `"requirementStatus": "review-needed"` and no `requirements`: students can add it and file courses to its card, and sample plans leave it alone |

Every programme added to a degree (a second degree, a second major, a minor) goes through one parts builder (`programmeParts` in `compose.ts`): each bucket becomes a part with its own card, rows and DBL count (`src/lib/parts.ts`). A course counts on one card; any other part whose rows use it shows it as DBL. Pathways (NOC, `shared/pathways.ts`) apply on top, in `buildPlanMajor`.

## General rules (in `compose.ts`)

- Unrestricted electives are whatever 160 units leaves after every other bucket.
- A college replaces the slots its faculty table lists. A slot the degree fills with its own course (BT1101 for Data Literacy) stays, and the college row accepts that course instead (Reasoning with Data), so the college reads one course fewer.
- A double degree, or a cross-disciplinary programme (`"xdp": true`), is a programme with waiver at NUS College: 3 fewer Making Connections.
- Any two degrees can form a double degree. The second degree keeps its programme buckets and, if its faculty differs, its common curriculum without the GE pillars. A course the degree names for a pillar (DAO1704) stays unless the official pairing exempts it. Without an official pairing, up to 40% of the second degree (whole courses) may double count, and the courses both degrees require are the ones that can. The pairing is labelled unofficial.

## Adding a degree, second major or minor

1. If its faculty is new, write `faculties/<id>.json`: the common curriculum as rows. A row whose `slot` is a GE pillar id reads that pillar unless the row or the degree names courses for it. Colleges use their `default` overlay for a faculty they don't list.
2. Write `degrees/<id>.json` (or `second-majors/<id>.json`, `minors/<id>.json`): `categories` with their units and `requirements` rows with `categoryId`. Name each required course in its own row; level rules and electives are `minUnits` rows with patterns (`EC4*`). In a degree, rows may overlap (a total row "60 units of EC courses" counts the cores too). In a second major or minor, a course fills one row unless one row includes the other. Write names in the app's words ("20 units of EC mods", never "courses" or "MCs"): `npm run check-terms` reads them. A row's name is also its key (a double degree's `rowExtras` and `rowEquivalents`, students' saved mappings), so rename a row only with its keys. A degree whose major leaves no room for NUS College gets `"pww": true` (a programme with waiver).
3. Home lists every degree file on its own (label, `degree`, `school`); a degree the planner has no requirements for goes in `rules/home-only-degrees.json` instead. An official double degree programme goes in `rules/double-degree-programmes.json`; a pairing with its own rules (cap, exemptions) also gets `double-degrees/<id>.json`.
4. Rebuild the course list from NUSMods: `npm run update-data` (this academic year's dump; or `npm run update-data -- 2025-2026`, or a path to a `moduleInfo.json`). It reports any code NUSMods doesn't have.
5. Run `npx vitest run src/lib/catalogue.test.ts src/lib/compose.test.ts`: every degree with every college must add up, its generated plan must meet every row and fill every bucket, no semester over 26 units, and every second major and minor must be met in full when added to a degree.

Course titles and units are never written in these files: they come from `courses.json`. A degree file gives its `degree` (BComp (Hons)) and `school` (the faculty students know it by); Home's degree list is built from these files.
