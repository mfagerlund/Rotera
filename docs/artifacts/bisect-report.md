# Bisect: did the right-handed camera break saved projects?

No. Of the 41 imported projects, three were green at e1461ee and are worse on main, and in all three the saved
data describes a mirror image of the scene. With the up axis corrected, all three are green with every lock held.
The solver code needed no change.

| | Green | Blue | Yellow | Red |
|---|---|---|---|---|
| e1461ee (before the change) | 31 | 6 | 3 | 1 |
| b439c35 (right-handed camera) | 29 | 3 | 6 | 3 |
| main (5823635) | 33 | 3 | 2 | 3 |
| main, three corrected copies | 36 | 3 | 2 | 0 |

Ten projects were not green at e1461ee either. Main has the same or a better colour on every project except the three.

## Cause

The three projects lock X = +10, Y = -10 (up) and Z = +10. Up to e1461ee the camera was left-handed, and a step
after the solve flipped an axis to make the result look right-handed. In these projects it moved the point locked
at Z = +10 to Z = -10, so the green colour hid a broken lock. b439c35 made the camera right-handed and removed that
step. No right-handed camera can fit these locks, so the projects now show red.

The code should not reinterpret them. The same camera change left the other 38 projects as good as before or
better, and mirroring every saved project on load would break those that are right today. The fault is in three
projects' locks, so that is where it is corrected.

## Corrected copies

In `F:/scratch/rotera-bisect/fixed/`, not uploaded. Each has one lock changed, then was solved on main and saved, so
the stored points and cameras match the new lock. Clicks, lines and image references are unchanged.

| File | Lock changed | Before → after |
|---|---|---|
| Full Solve.rotera | WP4: Y -10 → 10 | red 16.762 → green 0.273 |
| Fixture With 2-1 Image 2.rotera | OU: Y -10 → 10 | red 9.468 → green 0.426 |
| No Vanisining Lines.rotera | Y: Y -10 → 10 | red 7.778 → green 0.314 |

The repo's fixtures with these names already have the corrected axis and are regression tests.

Three other projects also have up at negative Y: Minimal VL and VL And non VL (locked at Y = -10) and Fixture With 2
Image 2 (stored at Y = -10, not locked). They are green with all locks held, because one axis sign is free in each. They
need no correction.

Inbox entry applied: 2026-12-22 09:00 orchestrator, "Owner: some projects may have been authored…".

## Brittleness

Every project was solved with three sets of random seeds, and once more with the candidate order reversed. 39 of 41
gave the same RMS to within 0.02 px and the same colour each time. Two did not:

| Project | What varies | Why |
|---|---|---|
| Minimal/Minimal 2 Image 1 Axis | Green (0.127 to 0.129) with 8 of 10 seed sets, yellow (1.622 and 1.868) with 2. The default seeds give green. | Two images and a single axis line, so the cameras start from a random essential-matrix estimate. A poor start already has a residual under 10, and the search then skips the remaining seeds. |
| Balcony Houses/Balcony House X Line | 0.090 to 0.111 with every seed set, 0.480 with the order reversed. Always green. | Only one line has a direction. The search stops at the first start under 0.5 px, so the order decides which one that is. |

The app always uses the same seeds and order, so neither project varies from one run to the next. Trying every seed
until one is green was tested: the two yellow results became blue (0.541 and 0.550), not green, and projects that
can't reach green took up to 5 s longer. It was not adopted.

## All projects

RMS reprojection error in px. "Lock broken" means a solved point ended up away from its locked coordinate.

| Project | e1461ee | b439c35 | main | Final |
|---|---|---|---|---|
| ArucoMarkers/Battery Holder | yellow 1.118 | yellow 1.118 | yellow 1.118 | yellow 1.118 |
| Balcony Houses/1 Loose | green 0.000 | green 0.000 | green 0.000 | green 0.000 |
| Balcony Houses/2 Loose | green 0.072 | green 0.072 | green 0.072 | green 0.072 |
| Balcony Houses/3 Loose | green 0.170 | green 0.170 | green 0.170 | green 0.170 |
| Balcony Houses/Balcony House | green 0.390 | green 0.390 | green 0.390 | green 0.390 |
| Balcony Houses/Balcony House 2 With Balcony Points | green 0.161 | green 0.160 | green 0.160 | green 0.160 |
| Balcony Houses/Balcony House Full House | green 0.447 | green 0.447 | green 0.447 | green 0.447 |
| Balcony Houses/Balcony House Lines | green 0.111 | green 0.111 | green 0.111 | green 0.111 |
| Balcony Houses/Balcony House No Lines | green 0.093 | green 0.093 | green 0.093 | green 0.093 |
| Balcony Houses/Balcony House X Line | green 0.111 | green 0.110 | green 0.110 | green 0.110 |
| Balcony Houses/Balcony House X,Y and Z Lines | red 12.413 | green 0.207 | green 0.207 | green 0.207 |
| Balcony Houses/Balcony House Y and Z Line | green 0.097 | green 0.097 | green 0.097 | green 0.097 |
| Balcony Houses/Balcony House Y Line | green 0.480 | green 0.480 | green 0.480 | green 0.480 |
| Balcony Houses/Balcony House Z Line | green 0.091 | green 0.091 | green 0.091 | green 0.091 |
| Calibration/Eight Points, Fails In Analytical | green 0.435 | green 0.435 | green 0.435 | green 0.435 |
| Calibration/Eight Points, VL To Free Points | green 0.272 | green 0.272 | green 0.272 | green 0.272 |
| Calibration/Fixture With 2 Image 2 | green 0.387 (lock broken) | green 0.387 | green 0.387 | green 0.387 |
| Calibration/Fixture With 2 Images | blue 0.721 | blue 0.721 | blue 0.721 | blue 0.721 |
| Calibration/Fixture With 2-1 Image 2 | green 0.426 (lock broken) | red 9.468 | red 9.468 | green 0.426 |
| Calibration/Full Solve | green 0.273 (lock broken) | red 16.762 | red 16.762 | green 0.273 |
| Calibration/No Vanisining Lines | green 0.314 (lock broken) | red 7.778 | red 7.778 | green 0.314 |
| Calibration/No Vanisining Lines Now With VL | green 0.406 | green 0.353 | green 0.353 | green 0.353 |
| Calibration/No Vanisining Lines Now With VL - EXTRA POINT | green 0.469 | green 0.392 | green 0.392 | green 0.392 |
| Calibration/Six Points and VL | green 0.344 | green 0.344 | green 0.344 | green 0.344 |
| Crossing | blue 0.797 | blue 0.761 | blue 0.761 | blue 0.761 |
| Examples/Tower 1, 1 Img | blue 0.959 | yellow 1.459 | green 0.281 | green 0.281 |
| Examples/Tower 1, 1 Img (2) | blue 0.959 | yellow 1.459 | green 0.281 | green 0.281 |
| Fansworth House | blue 0.843 | blue 0.801 | blue 0.801 | blue 0.801 |
| Minimal/Minimal 1 Image | green 0.000 | green 0.000 | green 0.000 | green 0.000 |
| Minimal/Minimal 2 Image 1 Axis | yellow 1.622 | green 0.127 | green 0.127 | green 0.127 |
| Minimal/Minimal 2 Image 2 Axis | green 0.179 | yellow 1.740 | green 0.179 | green 0.179 |
| Minimal/Minimal 2 Image, 3 Axis,  8 Points | green 0.212 | green 0.212 | green 0.212 | green 0.212 |
| Minimal/Minimal 2 Image, 3 Axis,  9 Points | green 0.210 | green 0.210 | green 0.210 | green 0.210 |
| Minimal/Minimal 2 Image, 3 Axis, 15 Points | green 0.249 | green 0.249 | green 0.249 | green 0.249 |
| Minimal/Minimal VL | green 0.263 | green 0.263 | green 0.263 | green 0.263 |
| Minimal/VL And non VL | green 0.406 | green 0.406 | green 0.406 | green 0.406 |
| test | yellow 1.286 | yellow 1.286 | yellow 1.286 | yellow 1.286 |
| Tower 1/Tower 1, 1 Img | blue 0.959 | yellow 1.459 | green 0.281 | green 0.281 |
| Tower 1/Tower 1, 2 Img | green 0.320 | green 0.320 | green 0.320 | green 0.320 |
| Tower 2/Tower 2 | green 0.442 | green 0.442 | green 0.442 | green 0.442 |
| Tower 2/Tower 2 With Roof | green 0.425 | green 0.425 | green 0.425 | green 0.425 |
