# Sub-pixel ArUco corners on Battery Holder

**Do sub-pixel marker corners make the project green (RMS < 0.5 px)? No.** Battery Holder goes from 1.085 to
1.101 px and `test` from 1.286 to 1.267 px. Both stay yellow.

The most likely limit is the hand-clicked holder corners, at roughly 1 to 1.5 px each. That is not proven.

## Solves with different marker corners

RMS / max residual in px, app solver, all other clicks unchanged.

| Marker corners | Battery Holder | test |
|---|---|---|
| Current clicks | 1.085 / 2.21 | 1.286 / 2.73 |
| Raw detector | 1.118 / 2.37 | 1.286 / 2.73 |
| Raw detector + 0.5 px | 1.137 / 2.44 | 1.283 / 2.79 |
| Refined | 1.101 / 2.06 | 1.267 / 2.37 |

The clicks in `test` are the raw detector corners. In Battery Holder they were nudged by hand, by up to 1.8 px.

## Refined corners

The refinement finds the half-brightness crossing (linear light) along each side, fits a line per side and
intersects neighbours. On synthetic markers it is within 0.1 px. On these photos the sides themselves bend by 0.3
to 0.4 px from the fitted line, up to 0.7 px near a corner, so the real accuracy is worse than 0.1 px. The true
corner positions in the photos are not known independently.

Refined position, and Battery Holder click minus refined, px:

| Image | TL | TR | BR | BL |
|---|---|---|---|---|
| 1 | 968.83, 1195.13 (0.96, -0.70) | 383.72, 857.39 (0.69, -0.08) | 615.20, 539.19 (0.07, -0.04) | 1103.23, 756.93 (-0.31, 0.84) |
| 2 | 68.48, 1273.03 (0.89, -1.76) | 188.47, 693.77 (-0.19, 0.88) | 724.80, 688.02 (-0.30, 0.65) | 789.59, 1246.79 (-0.54, 0.98) |
| 3 | 17.25, 475.91 (-0.09, -0.31) | 479.17, 273.29 (-0.10, 0.57) | 738.57, 519.07 (-1.16, -0.69) | 216.67, 817.08 (0.53, 0.32) |

## What does lower the error

Standalone fit with exact constraints, 29 clicks, refined corners. Its base is 1.22 px where the app gets 1.10;
the app's constraints are soft, which is probably why, but I did not check.

| Case | RMS / max px |
|---|---|
| Base | 1.22 / 2.51 |
| k1 per camera | 1.10 / 2.02 |
| k1 + k2 per camera | 1.03 / 1.97 |
| No holder edge directions | 0.85 / 1.60 |
| No directions, no coplanar | 0.735 / 1.23 |
| k1 + k2, no directions | 0.66 / 1.41 |

Five largest residuals in the last case: WP3 image 1 (1.41), WP2 image 1 (1.14), WP4 image 2 (1.11), WP2 image 3
(1.08), WP4 image 1 (1.03).

Removing the directions helps most, but it is probably overfitting: the principal points move by up to 200 px and
the vertical edges tilt 1.5 to 2.3 degrees. No case is green.

### Distortion per camera

Model: r' = r(1 + k1 r^2 + k2 r^4), r in focal lengths. f, cx and cy in px.

| Case (RMS / max px) | Camera | k1 | k2 | f | cx, cy |
|---|---|---|---|---|---|
| Base (1.22 / 2.51) | 1 | 0 | 0 | 1328 | 222, 652 |
| | 2 | 0 | 0 | 1283 | 620, 672 |
| | 3 | 0 | 0 | 1356 | 933, 633 |
| k1 per camera (1.10 / 2.02) | 1 | -0.003 | 0 | 1336 | 220, 651 |
| | 2 | 0.020 | 0 | 1306 | 611, 662 |
| | 3 | 0.018 | 0 | 1362 | 919, 617 |
| k1+k2 per camera (1.03 / 1.97) | 1 | 0.114 | -0.235 | 1338 | 224, 617 |
| | 2 | 0.003 | 0.044 | 1311 | 608, 659 |
| | 3 | 0.069 | -0.095 | 1348 | 924, 627 |
| k1 shared (1.15 / 2.18) | 1, 2, 3 | 0.011 | 0 | 1331, 1297, 1358 | 228,651; 615,664; 925,622 |
| k1+k2 shared (1.105 / 2.12) | 1, 2, 3 | 0.054 | -0.087 | 1337, 1307, 1385 | 226,631; 621,652; 930,606 |
| k1 per camera, no directions (0.80 / 1.43) | 1 | -0.021 | 0 | 1474 | 208, 484 |
| | 2 | -0.006 | 0 | 1431 | 629, 536 |
| | 3 | 0.020 | 0 | 1506 | 896, 468 |
| k1+k2 per camera, no directions (0.66 / 1.41) | 1 | 0.179 | -0.298 | 1436 | 297, 552 |
| | 2 | 0.117 | -0.150 | 1386 | 620, 622 |
| | 3 | 0.313 | -0.619 | 1462 | 852, 513 |
| k1 shared, no directions (0.83 / 1.45) | 1, 2, 3 | 0.033 | 0 | 1539, 1493, 1491 | 259,463; 617,515; 881,482 |

These values are not a lens calibration. k1 changes sign and size between cases and trades off against k2.
k1 = 0.02 is not negligible in pixels: it moves a point about 3 px at r = 0.5 and 1 px at r = 0.35.

## Marker as a rigid square

The solver gives a marker one pose (6 degrees of freedom) and derives the corners from its size. RMS / max px, time.
"Free" means the marker corners are unlocked.

| Project | Before | After |
|---|---|---|
| Battery Holder | 1.085 / 2.21, 0.2 s | same |
| Fixture `Battery Holder 3 Cam` | 1.153 / 2.24, 0.2 s | same |
| test | 1.286 / 2.73, 0.3 s | same |
| Battery Holder, free | rejected: no scale | 1.025 / 2.34, 0.4 s |
| Fixture, free | rejected: no scale | 1.028 / 2.03, 0.2 s |
| test, free | 0.961 / 2.05, 0.3 s, sides 4.96 to 4.97 cm | 1.099 / 2.35, 0.4 s, sides 5.00 cm |

A locked marker is the world anchor and solves as before. A free one now sets the scale by itself. `test` free has
a higher RMS because the square can no longer deform. With nothing locked to say which way is up, the free solutions
of Battery Holder and `test` come out turned 180 degrees about x. They are not mirrored.

`npx tsx scripts/optimize-report.ts <out.json>` reproduces the "after" column.

## Landing

Projects on the server are format 2 and must be converted with `scripts/convert-project-format.ts`; the app
refuses older formats.

## Inbox

Applied, all 2026-12-22: 11:11 marker outline and thumbnail badge; 11:12 marker entity and list; 11:14 same or
new marker, rigid square; 11:14 distortion diagnosis; 11:17 rigid pose, fixed-placement rule; 11:19 distortion
values; 11:30 Markers row in the Entities menu; 11:49 shared edge helpers.
