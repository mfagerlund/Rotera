# Entity parity

Every kind of entity has one definition in `src/components/entities/entity-kinds.tsx`. The Entities menu, the bottom bar,
the lists, hover and click in the photo, the Delete key and the selection counts all read it. One component,
`EntityListWindow.tsx`, draws every list.

![A rectangle selected as a unit in the photo, the list and the bottom bar](parity-rectangle.png)

## Audit

"no > yes" means missing before and present now. The before values come from reading the code, the after values from
`npm run entity-check` and the tests.

| Entity | Shown in photo | Hover | Click selects | List in menu and bar, with count | Select in list | Rename | Delete in list | Delete key | Edit |
|---|---|---|---|---|---|---|---|---|---|
| World point | yes | yes | yes | yes | yes | editor only > yes | yes | yes | yes |
| Line | yes | yes | yes | yes | yes | editor only > yes | yes | yes | yes |
| Vanishing line | yes | no > yes | yes | no > yes | no > yes | derived name | no > yes | yes | axis, drag the ends |
| Marker | yes | no > yes | no > yes | yes | yes | yes | yes | yes | size |
| Circle | yes | no > yes | no > yes | yes | yes | yes | yes | yes | yes |
| Rectangle | sides only > yes | no > yes | no > yes | no > yes | no > yes | no > yes | no > yes | no > yes | no > width and height |
| Edge (E and G) | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Image point | as its world point | from the list | its world point | yes | no > yes | derived name | yes | no > yes | no > opens its world point |
| Coplanar constraint | highlights its points | from the list | no mark to click | yes | yes | editor only > yes | yes | yes | yes |
| Other constraints | highlights their points | from the list | no mark to click | yes | no > yes | no > yes | yes | no > yes | no |

What is still not the same everywhere:

- Constraints and image points have no mark of their own in the photo, so they are selected in their list.
- Image points and vanishing lines have no name of their own to change.
- Constraints other than coplanar have no editor. Their values are set on the line or points they belong to.

The edge row shows `rotera-edgeux`'s work. Its separate list is now the shared one. The vanishing line merge belongs to
`rotera-vlmerge`.

## What else changed

- A deleted entity leaves the selection and the hover, whichever way it was deleted.
- Ctrl and Shift select several rows in every list. Pointing at a row highlights the entity in the photo, and the other
  way round.
- The hover ring of a point is blue, like every other entity. It was amber.
- Lines open in the right panel from the list as well. The Edit Line popup is gone.
- The Vanishing tool opens the vanishing line list, with the vanishing point quality above it. Clicking a vanishing line
  no longer opens a window.
- Clicking a point or line that lies on a vanishing line no longer starts dragging the vanishing line.
- Selecting an edge in the list shows its image.
- The bottom bar shortens the image name when it is full, so the new entries still fit 1280 pixels. The Entities and File menus also stay inside a window that wide.
- Removed: the unused planes list, `EntityListPopup`, `EdgesManager` and the other separate list windows,
  `entity-summaries.ts` and `known-rectangles`.

## Overlap with existing entities

| Entity | Overlap |
|---|---|
| Rectangle | It is not saved. `src/entities/rectangle` recognises it from four sides with known lengths and one right angle, and replaces `known-rectangles`, which the solver used for the same thing |
| Marker | A square with a fixed placement. It shares the type `Sheet` with Rectangle |
| Edge and vanishing line | Same meaning. The owner has decided to merge them |

A rectangle disappears from the list when someone edits one side line so that opposite sides differ. The lines stay.

## Adding a kind of entity

Add its type to `SelectableType`. The build then fails until `entity-kinds.tsx` has a definition, and that gives it the
menu row, the bar entry and the list. `entity-parity.test.tsx` fails when a selectable class has no definition, or when a
kind cannot be listed, selected, renamed or deleted. `npm run entity-check` fails when a kind has no scene.

## Checks

| Check | Result |
|---|---|
| `bash check.sh` | passes, 688 tests, 2 skipped |
| `npm run entity-check` | 85 of 85, about 20 s |
| `npm run edge-check` | 114 of 114 |
| `npm run robustness` | 1400 variants, 0 failures |
| `npm run duplication` | 1.84 % of lines |

## Inbox entries applied

- 2026-12-23 10:45, "Read the new "New or changed entities" rule": the parity table, the overlap table and the test.
- 2026-12-23 11:17, "rotera-edgeux is merged on main": merged, edges use the shared list, and deleting clears the
  selection for every entity. Vanishing lines got the shared list before this entry arrived and have not been changed
  since.
