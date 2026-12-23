# Edge tools: placement, zoom and selection

The edge tools did ignore zoom and precision. Both now place marks where the magnifier shows them, at every zoom. Edges
can also be selected in the photo, and they have a list of their own.

`npm run edge-check` drives the real app headlessly on Tower 2 With Roof at 1x, 4x, and 4x panned. Before the fixes, 42
of its 78 placement checks were right. Now all 78 are, and so are 36 new checks of selecting, listing and deleting (114
of 114).

## What was wrong

Distances are in image pixels, from where the mark should have landed.

| Defect | Before | After |
|---|---|---|
| Edge (G) with Shift: the click landed under the mouse, not where the magnifier pointed | 78.27 at 1x, 17.03 at 4x | 0.36, 0.08 |
| Corner (E) with Shift: the stroke ended in the wrong place | 324 at 1x, no edges stored at 4x | 0.59, 0.75 |
| Edge (G) at 4x: a short stroke lost its second click | 1 click | 2 clicks |
| Corner (E): moving the view with Ctrl between the two ends ended the stroke | stroke lost | stroke continues |
| Magnifier stayed at three times, so at 4x it showed less detail than the photo | fixed at 3x | follows the zoom |

The corner found by E is 1.48 (1x) and 1.21 (4x) from the reference corner. Wheel zoom and panning work while either tool
is active.

Edge (G) with Shift at 4x, before and after. The dashed line should follow the green edge:

![Before: the click lands far from the edge. After: it lands beside it](edgeux-g-precise.png)

Corner (E) stroke with Shift at 1x, before and after:

![Before: the stroke swings away from the edge. After: it follows the edge](edgeux-e-stroke.png)

## What changed in how it works

- **Same precision rules as points.** Hold or tap Shift, and both edge tools slow down with the magnifier, as W does. A
  separate rule for edges was the cause of the largest errors.
- **Edges can be selected.** Before, nothing in the photo or the lists reacted to them. An edge now turns blue under the
  pointer and yellow when selected, and right-click opens its tool.
- **One Edges list** for both kinds, from the bottom bar and the Entities menu.
- **Deleting an edge removes its marks in that image only.** A line is deleted with its last edge if nothing else places
  it. A corner point stays where it is.

An E stroke released outside the photo still waits for its other end, and the next click finishes it. I kept this, so a
slip past the border does not lose the stroke.

![An edge under the pointer, and the same edge selected in the photo and the list](edgeux-select.png)

Two older faults turned up and are fixed: the bottom bar was wider than a 1280 pixel window, which let the page slide
sideways, and the question asked by the Delete key was drawn twice.

## Overlap with existing entities

`Edge` stores nothing. It is a selectable view of data that already existed, one per line or image point and image.

| Existing entity | Overlap |
|---|---|
| Line | Owns the clicks made with G. One line can have an edge in each image |
| Image point | Owns the two strokes made with E |
| Vanishing line | Same meaning as an edge along an axis-aligned line without named ends. The owner has decided to merge them |
| Circle | Uses the same kind of clicks, but for an outline. No overlap in meaning |

For the merge, vanishing lines can become another source of `Edge` in `src/entities/edge/Edge.ts`. The list, selection,
hover and Delete key then need no second version.

## Parity

| Capability | Edge | World point | Line | Vanishing line |
|---|---|---|---|---|
| Shown in the photo | yes | yes | yes | yes |
| Highlight under the pointer | yes | yes | yes | no |
| Click to select in the photo | yes | yes | yes | yes |
| Selection shown in the photo | yes | yes | yes | yes |
| Selection shown in a list | yes | yes | yes | no |
| Own list, from the bottom bar and the Entities menu, with count | yes | yes | yes | no: the menu row opens the quality window |
| Select from the list | yes | yes | yes | no |
| Rename | yes, renames its line or point | yes | yes | no, it has no name |
| Delete from the list, with a question first | yes | yes | yes | no |
| Delete key | yes | yes | yes | yes |
| Edit | yes, opens its tool | yes | yes | axis, and drag the ends |

Vanishing lines are left as they are because the merge replaces them. Circles, markers and rectangles belong to
`rotera-parity`, which had not been pushed when this was written.

Deleting from a list does not clear the selection for any entity, so the bottom bar can keep counting a deleted item as
selected until the next click.

## Inbox entries applied

- 2026-12-23 10:35, "OWNER, ANGRY, TOP PRIORITY: Selecting edges doesn't work": selection, list, delete and Delete key.
- 2026-12-23 10:45, "Owner decision: vanishing lines and edge observations become ONE entity": one list and one
  selection path, ready for the merge, and the parity table above.
