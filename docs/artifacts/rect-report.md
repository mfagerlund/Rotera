# Rectangles of known size

Item 3 of `primitives-study.md`. The Rectangle tool (R) takes four clicked corners and a size, and adds four world
points, four lines with lengths and four constraints (coplanar, two parallel, one right angle).

## A macro, not a new solver entity

A rectangle is made of entities the solver already has. Nothing in the project records that they belong together, so
every part can be edited or deleted. A rigid template was not needed: with the corners locked, one photo already gives
the exact answer.

The solver does need a start for a rectangle that is not locked. `findFreeRectangles` recognises one by its lines and
right angle, and gives it the same start positions and tilt correction as a marker.

- In a project where nothing is placed yet, the corners are locked with the bottom left one at the origin, on the floor
  or the wall. In any other project they are free.
- The corners are always new points. The tool does not reuse points that already exist at the same place.
- `isWorldPlaced` decides for markers too. Before, the first marker was always locked at the origin, even in a project
  whose origin was already in use.

## Results

One photo of an A4 sheet, 40 random views in each of m, cm and mm:

| Clicks | Wrong solves | Median focal length error |
|---|---|---|
| exact | 0 of 120 | 0 |
| ±0.5 px | 0 of 120 | 0.27 to 0.49 % |

A sheet beside something else that fixes the world, 1 to 3 photos, flat and tilted, exact clicks and 8 noise draws. A
solve is wrong when a camera about 95 cm away ends more than 8 cm off:

| Scene | Wrong solves |
|---|---|
| marker + A4 | 0 of 54 |
| credit card + A4 | 0 of 54 |
| A4 + marker | 0 of 54 |
| can with two circles + A4 | 0 of 54 |
| can with two circles + marker | 0 of 54 |

Corpus: the 88 example and fixture projects give the same convergence, error, focal lengths and camera positions as
main. None contains a free rectangle. `npm run robustness -- --seeds=9`: 3920 variants, 0 failures.

## Circles place the first camera beside a free sheet

With a can as the only anchor, the first camera used to be fitted to guessed corners of the free sheet or marker. That
gave it a frame that disagreed with the circles. The circles now place it, and the sheet follows.

## Known limit

A photo marked as possibly cropped has a free optical center. When everything known in it is nearly flat and the clicks
are noisy, the center can leave the image and the focal length runs to its upper limit, because that fits the noise
slightly better (0.129 against 0.273 in one case). A marker as anchor does the same, so it is not specific to
rectangles. The table of mixed scenes uses uncropped photos.

Inbox entries applied: 2026-12-23 00:46 "main now has edge clicks (key G) and canperf2".
