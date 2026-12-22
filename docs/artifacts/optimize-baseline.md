# Optimize baseline

All 41 imported projects, optimized as the project browser's "Optimize all" does, on commit 9a11d56 (before any solver change).
Made by `npx tsx scripts/optimize-report.ts <all.json>`. Colour comes from the RMS reprojection error:
green < 0.5 px, blue < 1 px, yellow < 2 px, red from 2 px.

| Project | Colour | Quality | RMS px | Max px | Worst point | Residual | Outliers | Seconds | Error |
|---|---|---|---|---|---|---|---|---|---|
| ArucoMarkers/Battery Holder | yellow | Acceptable | 1.118 | 2.37 | Marker_1_TR@BattryHolder (3) | 6.254 | 0 | 0.4 |  |
| Balcony Houses/1 Loose | green | Survey-Grade | 0.000 | 0.00 | WP3@2 | 0.000 | 0 | 0.4 |  |
| Balcony Houses/2 Loose | green | Survey-Grade | 0.072 | 0.12 | WP6@2 | 0.248 | 0 | 0.6 |  |
| Balcony Houses/3 Loose | green | Survey-Grade | 0.170 | 0.28 | WP1@3 | 0.723 | 0 | 2.6 |  |
| Balcony Houses/Balcony House | green | Excellent | 0.390 | 0.91 | WP1@1 | 2.179 | 0 | 11.2 |  |
| Balcony Houses/Balcony House 2 With Balcony Points | green | Survey-Grade | 0.160 | 0.31 | WP8@2 | 0.784 | 0 | 5.3 |  |
| Balcony Houses/Balcony House Full House | green | Excellent | 0.447 | 1.07 | WP14@1 | 3.179 | 0 | 22.4 |  |
| Balcony Houses/Balcony House Lines | green | Survey-Grade | 0.111 | 0.23 | WP1@2 | 0.445 | 0 | 3.5 | Max iterations reached |
| Balcony Houses/Balcony House No Lines | green | Survey-Grade | 0.093 | 0.20 | WP1@2 | 0.383 | 0 | 2.4 | Max iterations reached |
| Balcony Houses/Balcony House X Line | green | Survey-Grade | 0.110 | 0.23 | WP1@2 | 0.441 | 0 | 2.7 | Max iterations reached |
| Balcony Houses/Balcony House X,Y and Z Lines | green | Survey-Grade | 0.207 | 0.44 | WP1@1 | 0.829 | 0 | 0.6 |  |
| Balcony Houses/Balcony House Y and Z Line | green | Survey-Grade | 0.097 | 0.20 | WP1@2 | 0.389 | 0 | 0.6 |  |
| Balcony Houses/Balcony House Y Line | green | Excellent | 0.480 | 0.82 | WP8@2 | 1.960 | 0 | 0.8 |  |
| Balcony Houses/Balcony House Z Line | green | Survey-Grade | 0.091 | 0.19 | WP1@2 | 0.363 | 0 | 2.7 | Max iterations reached |
| Calibration/Eight Points, Fails In Analytical | green | Excellent | 0.435 | 0.56 | O@C3 | 1.231 | 0 | 1.9 |  |
| Calibration/Eight Points, VL To Free Points | green | Survey-Grade | 0.272 | 0.56 | O@C3 | 1.088 | 0 | 3.8 |  |
| Calibration/Fixture With 2 Image 2 | green | Excellent | 0.387 | 0.68 | WP5@C1 | 1.548 | 0 | 0.4 |  |
| Calibration/Fixture With 2 Images | blue | Good | 0.721 | 1.73 | OZ@C2 | 2.884 | 0 | 3.7 |  |
| Calibration/Fixture With 2-1 Image 2 | red | Poor | 9.468 | 15.09 | o@C1 | 26.781 | 0 | 0.2 |  |
| Calibration/Full Solve | red | Poor | 16.762 | 42.89 | WP4@C1 | 64.919 | 0 | 1.2 | Max iterations reached |
| Calibration/No Vanisining Lines | red | Poor | 7.778 | 18.84 | Y@Working ViewPoint 2 | 47.947 | 0 | 20.6 |  |
| Calibration/No Vanisining Lines Now With VL | green | Excellent | 0.353 | 0.62 | WP4@C2 | 1.729 | 0 | 11.8 |  |
| Calibration/No Vanisining Lines Now With VL - EXTRA POINT | green | Excellent | 0.392 | 0.65 | OY@C2 | 2.035 | 0 | 15.7 |  |
| Calibration/Six Points and VL | green | Excellent | 0.344 | 0.54 | O@C3 | 0.842 | 0 | 0.2 |  |
| Crossing | blue | Good | 0.761 | 2.10 | WP7@farnsworth-5 | 4.174 | 0 | 7.1 |  |
| Examples/Tower 1, 1 Img | yellow | Acceptable | 1.459 | 2.89 | WP5@1 | 9.490 | 0 | 1.0 | Damping adjustment failed |
| Examples/Tower 1, 1 Img (2) | yellow | Acceptable | 1.459 | 2.89 | WP5@1 | 9.490 | 0 | 1.0 | Damping adjustment failed |
| Fansworth House | blue | Good | 0.801 | 1.67 | WP1@farnsworth-4 | 4.402 | 0 | 0.6 |  |
| Minimal/Minimal 1 Image | green | Survey-Grade | 0.000 | 0.00 | O@C1 | 0.000 | 0 | 0.4 |  |
| Minimal/Minimal 2 Image 1 Axis | green | Survey-Grade | 0.127 | 0.21 | WP7@C1 | 0.540 | 0 | 3.1 | Max iterations reached |
| Minimal/Minimal 2 Image 2 Axis | yellow | Acceptable | 1.740 | 3.24 | WP6@C1 | 7.382 | 0 | 1.7 |  |
| Minimal/Minimal 2 Image, 3 Axis,  8 Points | green | Survey-Grade | 0.212 | 0.41 | Y@C1 | 0.848 | 0 | 0.8 |  |
| Minimal/Minimal 2 Image, 3 Axis,  9 Points | green | Survey-Grade | 0.210 | 0.39 | Y@C1 | 0.890 | 0 | 1.6 |  |
| Minimal/Minimal 2 Image, 3 Axis, 15 Points | green | Survey-Grade | 0.249 | 0.57 | WP8@C1 | 1.363 | 0 | 4.4 |  |
| Minimal/Minimal VL | green | Survey-Grade | 0.263 | 0.37 | o@C1 | 0.526 | 0 | 0.2 |  |
| Minimal/VL And non VL | green | Excellent | 0.406 | 0.62 | WP4@C1 | 1.406 | 0 | 0.6 |  |
| test | yellow | Acceptable | 1.286 | 2.73 | WP2@BattryHolder (2) | 7.021 | 0 | 0.4 |  |
| Tower 1/Tower 1, 1 Img | yellow | Acceptable | 1.459 | 2.89 | WP5@1 | 9.490 | 0 | 1.0 | Damping adjustment failed |
| Tower 1/Tower 1, 2 Img | green | Excellent | 0.320 | 0.73 | WP1@1 | 10.018 | 0 | 14.9 | Damping adjustment failed |
| Tower 2/Tower 2 | green | Excellent | 0.442 | 0.99 | WP8@house3 | 2.821 | 0 | 3.5 |  |
| Tower 2/Tower 2 With Roof | green | Excellent | 0.425 | 0.98 | WP8@house3 | 2.904 | 0 | 3.3 |  |

41 projects: 6 yellow, 29 green, 3 blue, 3 red
