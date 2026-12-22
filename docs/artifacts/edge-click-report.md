# Edge clicks

A line can be marked by its visible edge when its ends are hidden or outside the photo. Select the line, press **G**,
and drag along the edge or click on it two or more times, in any image. The line's infinite extension is drawn over
each image, and the Lines list shows the number of clicks per image.

## How it works

- `CurveClick` (`src/entities/curve-click/`) is the circles' click, now shared by circles and lines. There is no
  separate edge entity.
- Each click is a hidden point on the line: one free parameter and an ordinary reprojection residual.
- The gradient comes from `src/optimization/residuals/gradients/line-point-dot.gs`. gradient-script generated the body
  of the TypeScript file, but the builds available here emit untyped JavaScript, so the typed header was written by
  hand. A test compares the result with numerical gradients.
- `src/optimization/edge-seed.ts` finds starting places for hidden ends. A camera and the clicks in its image span a
  plane that holds the line; those planes, known coordinates, axis directions and rays give a linear least squares
  problem.

## Accuracy

All of this is synthetic (`src/optimization/__tests__/edge-solve.test.ts`). No real photo has been tried yet.

| Case | Error in length |
|---|---|
| Room, two hidden floor corners, exact clicks | within 0.1 % |
| Same, 0.5 px noise, axis directions given | within 2 % |
| Same, 0.5 px noise, free directions | 2.4 % (test limit 4 %) |
| Line with both ends in one photo and only edge clicks in another, exact clicks | within 0.005 units |

The room is 5 by 2.5 with a 2 high door that sets the scale.

## Checks

- Corpus: 61 projects, the same results as before.
- `npm run robustness -- --seeds=9`: 70 projects, 3920 variants, 0 failures. None of these projects has edge clicks.
- The same script on four synthetic rooms with edge clicks (directions given or free, 0 and 0.5 px noise):
  224 variants, 0 failures. The first run crashed in 23 variants because the script paired clicks wrongly after
  dropping a line; the script is fixed, the solver was not involved.
- Jest: 574 passed, 2 skipped. Duplication: 1.97 % of lines.

## Limits

- A line needs clicks in two images, or in one image together with an axis direction and a known point.
- Clicks fix where the line runs, not where it ends. A hidden corner needs a second line or a constraint through it.

## Photos to shoot

1. A furnished room with two floor corners hidden behind furniture. Two photos from well separated places, both showing
   the visible parts of the floor edges. Measure two wall lengths and a door height for scale.
2. A building with the ends of the roof line cut off by the frame. Two photos. Measure a door.
