# Vanishing lines are edges along an axis

`VanishingLine` is gone. An edge drawn with V is now an `Edge`, with the same list, selection, rename and Delete key as
the edges drawn with E and G. The solver gives the same results as before on all 88 projects.

![An edge along X, selected in the photo and in the Edges list](vlmerge-axis-edge.png)

## The decision

`Edge` was already the one selectable view of an edge in an image, and stores nothing itself. It had two sources: the
clicks along a line (G) and the two strokes of a corner (E). It now has a third, `AxisStroke`, which is a name, an axis
and two ends. The image holds its strokes in `Viewpoint.axisStrokes`, the way a line holds its clicks. An `AxisStroke`
has no id and cannot be selected.

The alternative was to turn each vanishing line into a real `Line` with two unnamed end points. I rejected it because
the solver would then have two extra unknown points per stroke, and the results had to stay the same.

- **V and G stay as two tools.** V needs an axis and two ends. G needs a line, and any number of clicks along it.
- **Names.** New edges are called X1, X2, Y1 and so on in each image. An automatic name follows a change of axis, a name
  you typed does not.
- **"Vanishing line" remains in the solver's code** as the name of the geometry in the residual and the camera start.
  It is no longer an entity there.

## Overlap with existing entities

| Entity | Overlap |
|---|---|
| Edge | Same meaning. Merged |
| Line | A line with an axis direction also helps find the vanishing point, as before. It has end points, an axis edge has none |
| Image point | Holds the strokes of a corner. No change |
| Circle | Uses clicks on an outline. No overlap in meaning |

## Parity

`npm run entity-check` tests hover, selection, rename and delete in the real app, with a run of its own for axis edges.

| Capability | Axis edge (V) | Edge on a line (G) | Corner strokes (E) |
|---|---|---|---|
| Shown in the photo | yes | yes | yes |
| Hover highlight, photo and list | yes | yes | yes |
| Click selects in the photo | yes | yes | yes |
| Selected in photo and list together | yes | yes | yes |
| List from the bottom bar and Entities menu, with count | yes | yes | yes |
| Rename in the list | yes | yes | yes |
| Delete in the list | yes | yes | yes |
| Delete key | yes | yes | yes |
| Edit | axis in the list, drag an end or the whole edge | opens its tool | opens its tool |

## Solver results

`scripts/optimize-report.ts` over `public/examples` and the fixtures. I compared every project row by row, and all
columns except solve time are identical.

| 88 projects | Before | After |
|---|---|---|
| Green / blue / yellow | 73 / 10 / 5 | 73 / 10 / 5 |
| Sum of RMS, px | 31.598 | 31.598 |
| Largest error, px | 3.18 | 3.18 |
| Sum of residuals | 172.332 | 172.332 |
| Outliers | 16 | 16 |
| Failed solves | 0 | 0 |

## Project format 6

Each image now has `axisStrokes`, a list of `{name, axis, from, to}`. The project's `vanishingLines` and the image's
`vanishingLineIds` are removed. The view settings for vanishing lines are now called `edges`, and still show, hide and
lock only edges along axes.

I converted the examples and fixtures. The owner's cloud projects are not converted, and I wrote nothing to the server:

    npx tsx scripts/convert-project-format.ts [--dry-run] <file or folder>

## Checks

| Check | Result |
|---|---|
| `bash check.sh` | passes, 697 tests, 2 skipped |
| `npm run robustness -- --seeds=9` | 3920 variants, 0 failures |
| `npm run entity-check` | 86 of 86 |
| `npm run edge-check` | 114 of 114 |
| `npm run duplication` | 1.85 % of lines |
| `npm run docs:screenshots` | remade, all 14 pictures in About load |

The solver table, robustness, edge-check and duplication ran before the last merge of main, which changed no solver
files.

The list also got a small fix: the colour dot stood on a line of its own above the name, and is now beside it.

`edge-check`, `entity-check` and `docs:screenshots` share ports, so `docs:screenshots` can fail with "Port 5291 is already in
use" when run at the same time as another.

## Inbox entries applied

- 2026-12-23 11:19, "IMPORTANT: rotera-parity commit 1792540": merged, and the axis edges are built on its registry.
- 2026-12-23 11:48, "rotera-parity is merged on main (2404c83)": origin/main is merged into the branch.
