# Optimize report: the 41 imported projects

| | Green | Blue | Yellow | Red |
|---|---|---|---|---|
| Before (9a11d56) | 29 | 3 | 6 | 3 |
| After (6081c56) | 33 | 3 | 2 | 3 |

Every project is optimized the way "Optimize all" does it, with the default options. The colour comes from
the RMS reprojection error: green under 0.5 px, blue under 1, yellow under 2, red from 2. No project got a
worse colour. The eight that are not green are explained below: three have a lock with the wrong sign, five
have clicks that don't agree with each other.

To repeat: `npx tsx scripts/optimize-report.ts <all.json>` (about 40 s).

## Solver fixes

| Fix | Commit | Effect |
|---|---|---|
| The solver gave up after ten damping increases, even when the damping was still too small to matter. It now continues until a step lowers the cost. | cd61db6 | Tower 1, 2 Img no longer ends in "Damping adjustment failed"; its residual goes from 10.018 to 1.509. |
| The search for a starting point stopped at the first residual under 10, which a small project can reach from a poor start. It now also needs an RMS under 0.5 px. | 811ae40 | Minimal 2 Image 2 Axis: 1.740 → 0.179 px. |
| In a cropped image the principal point was freed at once and could run far outside the image. The solver now holds it at the image center first, then frees it. | 6081c56 | The three copies of Tower 1, 1 Img: 1.459 → 0.281 px. |

`Minimal 2 Image 2 Axis.rotera` and `Tower 1, 1 Img.rotera` are now regression fixtures. Both tests fail on
the old solver. The damping loop has its own unit test.

The second fix has a cost: a project that can't reach 0.5 px now tries every initialization strategy, so it
takes longer. Battery Holder goes from 0.4 to 7 s, `test` from 0.4 to 4 s.

## Red: the up axis is locked with the wrong sign

These projects were made with the old left-handed camera. They lock the "up" point at Y = -10, which
describes a mirror image of the real scene, and no right-handed camera can fit that.

| Project | Now | Change this lock | Then |
|---|---|---|---|
| Calibration/Fixture With 2-1 Image 2 | 9.468 px | OU: Y from -10 to 10 | green 0.426 px |
| Calibration/Full Solve | 16.762 px | WP4: Y from -10 to 10 | green 0.273 px |
| Calibration/No Vanisining Lines | 7.778 px | Y: Y from -10 to 10 | green 0.314 px |

The "Then" column was measured on scratch copies with the world Y axis mirrored, in the locks and in the
stored positions. The repo's own fixtures with these names had the same fault and were converted earlier.
Corrected project files and the comparison with the old camera are in [bisect-report.md](bisect-report.md).

## Blue and yellow: the clicks don't agree

For these five, every starting point that converges ends in the same solution, so a better solver would not help.
To find the suspects, each project was solved again with one click left out at a time. A click whose removal
lowers the error a lot is suspect, but leaving out any click lowers it a little, so look at the image before
moving anything.

### Calibration/Fixture With 2 Images (blue, 0.721 px)

The click for OZ in image C2 is probably wrong. Without it the project is green at 0.474 px.
**To do:** click OZ in C2 again.

### Crossing (blue, 0.761 px)

WP7 and WP1 in image farnsworth-5 are the suspects. Without WP7 the error is 0.531 px, without WP1 0.602, and
without both the project is green at 0.326 px.
**To do:** click both points in farnsworth-5 again, WP7 first.

### Fansworth House (blue, 0.801 px)

WP22 is the main suspect: without it in either image the error is 0.62 to 0.64 px. WP1 in farnsworth-4 is next.
Leaving out both points (three clicks) gives 0.540 px, still blue, so the rest of the error is spread over
the other clicks.
**To do:** click WP22 again in both images and WP1 in farnsworth-4. If it stays blue, zoom in and refine the
other points, starting with WP7 in farnsworth-5.

### ArucoMarkers/Battery Holder (yellow, 1.118 px)

No single click explains this one. The marker corners TL and TR in image (3) are the worst, but without them the
error is still 0.918 px. The marker corners are clicked on whole pixels. Two other causes were tested:

- Unlocking WP1, in case its measured distance to the marker is wrong, only gives 1.030 px.
- Removing the axis directions from the holder's edges gives 0.726 px. So the clicks don't fit a holder
  that is perfectly square to the marker. Either the clicks are off, or the holder's edges are not exactly
  parallel to the marker's.

**To do:** zoom in and click the four marker corners again in all three images, starting with TL and TR in
image (3). If it stays yellow and the holder was not placed square to the marker, set its edges to free
direction.

### test (yellow, 1.286 px)

This uses the same three photos and the same marker clicks as Battery Holder, so the same advice applies. It also
has a click of its own that looks wrong: WP2 in image (2) is at v = 187.6, while Battery Holder has the same corner
at v = 196.1 (there it is called WP6). Without that click the error is 1.063 px.
**To do:** move WP2 in image (2) down about 8.5 px, then refine the marker corners as above.

## All projects

RMS reprojection error in px. Times are from one run with the projects solved in parallel, so small differences mean nothing.

| Project | Before | After | Seconds |
|---|---|---|---|
| ArucoMarkers/Battery Holder | yellow 1.118 | yellow 1.118 | 0.4 → 7.3 |
| Balcony Houses/1 Loose | green 0.000 | green 0.000 | 0.4 → 0.4 |
| Balcony Houses/2 Loose | green 0.072 | green 0.072 | 0.6 → 0.7 |
| Balcony Houses/3 Loose | green 0.170 | green 0.170 | 2.6 → 3.9 |
| Balcony Houses/Balcony House | green 0.390 | green 0.390 | 11.2 → 11.3 |
| Balcony Houses/Balcony House 2 With Balcony Points | green 0.160 | green 0.160 | 5.3 → 4.6 |
| Balcony Houses/Balcony House Full House | green 0.447 | green 0.447 | 22.4 → 22.1 |
| Balcony Houses/Balcony House Lines | green 0.111 | green 0.111 | 3.5 → 3.1 |
| Balcony Houses/Balcony House No Lines | green 0.093 | green 0.093 | 2.4 → 2.0 |
| Balcony Houses/Balcony House X Line | green 0.110 | green 0.110 | 2.7 → 2.7 |
| Balcony Houses/Balcony House X,Y and Z Lines | green 0.207 | green 0.207 | 0.6 → 0.6 |
| Balcony Houses/Balcony House Y and Z Line | green 0.097 | green 0.097 | 0.6 → 0.6 |
| Balcony Houses/Balcony House Y Line | green 0.480 | green 0.480 | 0.8 → 1.0 |
| Balcony Houses/Balcony House Z Line | green 0.091 | green 0.091 | 2.7 → 2.5 |
| Calibration/Eight Points, Fails In Analytical | green 0.435 | green 0.435 | 1.9 → 1.4 |
| Calibration/Eight Points, VL To Free Points | green 0.272 | green 0.272 | 3.8 → 4.8 |
| Calibration/Fixture With 2 Image 2 | green 0.387 | green 0.387 | 0.4 → 0.4 |
| Calibration/Fixture With 2 Images | blue 0.721 | blue 0.721 | 3.7 → 4.7 |
| Calibration/Fixture With 2-1 Image 2 | red 9.468 | red 9.468 | 0.2 → 0.2 |
| Calibration/Full Solve | red 16.762 | red 16.762 | 1.2 → 1.2 |
| Calibration/No Vanisining Lines | red 7.778 | red 7.778 | 20.6 → 18.6 |
| Calibration/No Vanisining Lines Now With VL | green 0.353 | green 0.353 | 11.8 → 10.9 |
| Calibration/No Vanisining Lines Now With VL - EXTRA POINT | green 0.392 | green 0.392 | 15.7 → 15.9 |
| Calibration/Six Points and VL | green 0.344 | green 0.344 | 0.2 → 0.2 |
| Crossing | blue 0.761 | blue 0.761 | 7.1 → 8.9 |
| Examples/Tower 1, 1 Img | yellow 1.459 | green 0.281 | 1.0 → 2.3 |
| Examples/Tower 1, 1 Img (2) | yellow 1.459 | green 0.281 | 1.0 → 2.3 |
| Fansworth House | blue 0.801 | blue 0.801 | 0.6 → 2.1 |
| Minimal/Minimal 1 Image | green 0.000 | green 0.000 | 0.4 → 0.5 |
| Minimal/Minimal 2 Image 1 Axis | green 0.127 | green 0.127 | 3.1 → 2.7 |
| Minimal/Minimal 2 Image 2 Axis | yellow 1.740 | green 0.179 | 1.7 → 2.1 |
| Minimal/Minimal 2 Image, 3 Axis,  8 Points | green 0.212 | green 0.212 | 0.8 → 0.7 |
| Minimal/Minimal 2 Image, 3 Axis,  9 Points | green 0.210 | green 0.210 | 1.6 → 1.6 |
| Minimal/Minimal 2 Image, 3 Axis, 15 Points | green 0.249 | green 0.249 | 4.4 → 4.0 |
| Minimal/Minimal VL | green 0.263 | green 0.263 | 0.2 → 0.2 |
| Minimal/VL And non VL | green 0.406 | green 0.406 | 0.6 → 0.7 |
| test | yellow 1.286 | yellow 1.286 | 0.4 → 4.3 |
| Tower 1/Tower 1, 1 Img | yellow 1.459 | green 0.281 | 1.0 → 2.2 |
| Tower 1/Tower 1, 2 Img | green 0.320 | green 0.320 | 14.9 → 12.4 |
| Tower 2/Tower 2 | green 0.442 | green 0.442 | 3.5 → 3.6 |
| Tower 2/Tower 2 With Roof | green 0.425 | green 0.425 | 3.3 → 3.6 |
