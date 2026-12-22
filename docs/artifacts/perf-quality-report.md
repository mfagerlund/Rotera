# Solver quality and performance report

Corpus: the owner's 41 projects, three of them with corrected up-axis data. Colours come from the final RMS:
green below 0.5 px, blue below 1, yellow below 2.

| | Before | After |
|---|---|---|
| Solve time, summed over projects | 111.0 s | 9.4 s |
| Slowest project | 19.9 s (Balcony House Full House) | 0.8 s (Fixture With 2 Images) |
| Corpus run, wall time | 30.9 s | 5.8-7.2 s |
| Sum of RMS | 13.987 | 13.501 |
| Green / blue / yellow | 36 / 3 / 2 | 36 / 3 / 2 |
| `Minimal 2 Image 1 Axis` green, of 20 seed sets | 11 | 20 |

Before is one run; after is the best of three per project. Load on the machine moves times by up to a factor of two.

No project changed colour. All five that are not green have clicks that disagree with the rest of the project; the solver
now names them. Without them two projects would be green and three would still not be.

## What each commit bought

Times are summed over the corpus. Each row was measured on its own, so a row's start can differ from the previous
row's end.

| Commit | Change | Result |
|---|---|---|
| `af91bed` | One dense Cholesky instead of sparse conjugate gradient | 111.0 → 30.8 s, Full House 19.9 → 2.9 s, RMS unchanged |
| `b67dde5` | Free every camera's intrinsics at the end of the final solve | RMS sum 13.987 → 13.496, none worse; Y Line 0.480 → 0.095 |
| `934ceb0` | Try further seeds until two starts agree | 11 → 20 of 20 seed sets green; costs time, 18.3 → 21.7 s |
| `d5d0544` | Name the clicks that do not fit | No change in RMS; time within noise |
| `8f4bf29` | Factor each row from its first nonzero column | 24.4 → 21.2 s |
| `70f6c65` | Analytic focal length and principal point gradients | 21.2 → 15.7 s; RMS sum 13.496 → 13.501 |
| `134cf19` | Set the seed again in every solve phase | Solves running at the same time no longer change each other |
| `d6bf932` | Stop the first candidate pass at a finished green start group | 15.7 → 11.8 s, slowest 1.6 → 1.1 s |

The message of `af91bed` gives Full House 3.6 s after the change. That was EXTRA POINT; Full House took 2.9 s.

## Clicks to check

Each is written point@image. The RMS without them is from a trial solve; the solver itself still uses every click.

| Project | RMS | Clicks | RMS without them |
|---|---|---|---|
| Fixture With 2 Images | 0.717 | OZ@C2 | 0.474 |
| Crossing | 0.761 | WP7@farnsworth-5, WP1@farnsworth-5 | 0.326 |
| Fansworth House | 0.801 | WP22 in both images, WP1@farnsworth-4, WP7@farnsworth-5 | 0.540 |
| Battery Holder | 1.118 | Marker_1_TL@image 3 | 0.918 |
| test | 1.286 | WP2@image 2, WP6@image 3 | 1.063 |

No green project has a click flagged.

## Tried and dropped

- Freeing the focal length with a centred principal point: Battery Holder went to 7.2 px and test to 7.6 px.
- Trying every seed without stopping at agreement: 30.8 → 56.8 s.

## Per project

| Project | RMS (px) | Colour | Time (s) |
|---|---|---|---|
| ArucoMarkers/Battery Holder | 1.118 → 1.118 | yellow | 5.0 → 0.5 |
| Balcony Houses/1 Loose | 0.000 → 0.000 | green | 0.3 → 0.1 |
| Balcony Houses/2 Loose | 0.072 → 0.072 | green | 0.5 → 0.1 |
| Balcony Houses/3 Loose | 0.170 → 0.170 | green | 2.3 → 0.3 |
| Balcony Houses/Balcony House | 0.390 → 0.390 | green | 7.6 → 0.3 |
| Balcony Houses/Balcony House 2 With Balcony Points | 0.160 → 0.161 | green | 3.3 → 0.2 |
| Balcony Houses/Balcony House Full House | 0.447 → 0.447 | green | 19.9 → 0.4 |
| Balcony Houses/Balcony House Lines | 0.111 → 0.115 | green | 2.0 → 0.2 |
| Balcony Houses/Balcony House No Lines | 0.093 → 0.093 | green | 1.4 → 0.1 |
| Balcony Houses/Balcony House X Line | 0.110 → 0.110 | green | 1.7 → 0.2 |
| Balcony Houses/Balcony House X,Y and Z Lines | 0.207 → 0.207 | green | 0.4 → 0.1 |
| Balcony Houses/Balcony House Y and Z Line | 0.097 → 0.097 | green | 0.4 → 0.1 |
| Balcony Houses/Balcony House Y Line | 0.480 → 0.095 | green | 0.5 → 0.2 |
| Balcony Houses/Balcony House Z Line | 0.091 → 0.091 | green | 1.7 → 0.2 |
| Calibration/Eight Points, Fails In Analytical | 0.435 → 0.435 | green | 1.0 → 0.2 |
| Calibration/Eight Points, VL To Free Points | 0.272 → 0.249 | green | 2.8 → 0.3 |
| Calibration/Fixture With 2 Image 2 | 0.387 → 0.387 | green | 0.3 → 0.1 |
| Calibration/Fixture With 2 Images | 0.721 → 0.717 | blue | 2.8 → 0.8 |
| Calibration/Fixture With 2-1 Image 2 | 0.426 → 0.397 | green | 0.1 → 0.1 |
| Calibration/Full Solve | 0.273 → 0.266 | green | 0.1 → 0.1 |
| Calibration/No Vanisining Lines | 0.314 → 0.314 | green | 0.3 → 0.1 |
| Calibration/No Vanisining Lines Now With VL | 0.353 → 0.353 | green | 7.6 → 0.4 |
| Calibration/No Vanisining Lines Now With VL - EXTRA POINT | 0.392 → 0.392 | green | 11.6 → 0.3 |
| Calibration/Six Points and VL | 0.344 → 0.338 | green | 0.1 → 0.1 |
| Crossing | 0.761 → 0.761 | blue | 6.3 → 0.5 |
| Examples/Tower 1, 1 Img | 0.281 → 0.281 | green | 1.5 → 0.3 |
| Examples/Tower 1, 1 Img (2) | 0.281 → 0.281 | green | 1.4 → 0.2 |
| Fansworth House | 0.801 → 0.801 | blue | 1.3 → 0.3 |
| Minimal/Minimal 1 Image | 0.000 → 0.000 | green | 0.3 → 0.1 |
| Minimal/Minimal 2 Image 1 Axis | 0.127 → 0.127 | green | 1.9 → 0.1 |
| Minimal/Minimal 2 Image 2 Axis | 0.179 → 0.179 | green | 1.5 → 0.2 |
| Minimal/Minimal 2 Image, 3 Axis,  8 Points | 0.212 → 0.212 | green | 0.5 → 0.1 |
| Minimal/Minimal 2 Image, 3 Axis,  9 Points | 0.210 → 0.210 | green | 1.1 → 0.2 |
| Minimal/Minimal 2 Image, 3 Axis, 15 Points | 0.249 → 0.249 | green | 2.6 → 0.3 |
| Minimal/Minimal VL | 0.263 → 0.228 | green | 0.1 → 0.1 |
| Minimal/VL And non VL | 0.406 → 0.404 | green | 0.4 → 0.1 |
| test | 1.286 → 1.286 | yellow | 2.7 → 0.4 |
| Tower 1/Tower 1, 1 Img | 0.281 → 0.281 | green | 1.4 → 0.2 |
| Tower 1/Tower 1, 2 Img | 0.320 → 0.320 | green | 9.8 → 0.3 |
| Tower 2/Tower 2 | 0.442 → 0.442 | green | 2.3 → 0.2 |
| Tower 2/Tower 2 With Roof | 0.425 → 0.425 | green | 2.2 → 0.3 |

Balcony House Lines is 0.004 px worse and Balcony House 2 With Balcony Points 0.001 px worse; both are green.

## Checks

`bash check.sh` passes; jest has 256 passed and 2 skipped; duplication is 2.03 %. Over 20 seed sets, 40 projects keep
the same colour in every set. `test` was not part of that seed run.

Inbox: none.
