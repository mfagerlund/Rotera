# Spray can solve time

`Spray Can With Markers`: **31.4 s before, 4.6 s after**, both running at the same time on a busy machine. With less
load the new code takes about 2 s. The result is the same: yellow, RMS 1.399 px, max 2.97 px, residual 20.372.

## Where the time went

Profile of the old code, 16.2 s in total: 10.9 s in the least-squares solves (6.6 s of it in Cholesky) and 4.1 s
placing circles.

| Cost | Change |
|---|---|
| Two markers sat on the wrong one of their two tilts. All 7 probes and the final solve ran to their iteration limit before the tilt correction got its turn. | With free markers, a solve of at most 15 iterations comes first, followed by the tilt correction. The final solve then takes 7 iterations. |
| The variable order (cameras before circles) filled in the whole Cholesky factor. | Circles first, then points and markers, cameras last. Within a circle, the click angles come first. |
| Placing circles computed the same click errors over and over. | The errors are remembered per circle shape while a group is placed, and a circle's basis is built once instead of per point. |

## Corpus

All 75 projects in `public/examples` and the fixtures give the same colour, quality, RMS, max error, worst point,
residual, outliers and error message.

Seconds in the table below come from two runs, one after the other, while the machine's load changed, so small differences
mean nothing. The projects that looked slower were timed again, old and new at the same time, best of three: none was
more than 0.1 s slower.

## "Image may be cropped"

`addImage` never ran the crop check, so every new image got the default, ticked. It now uses the check: a full
4000x3000 phone photo is not ticked, a size that does not match the EXIF frame is. Images already in a project keep
their tick. Test: `src/hooks/__tests__/add-image.test.ts`.

## Overlap with rotera-behind

Both branches change `ConstraintSystem.ts` and `orchestrator.ts`. Candidate selection is not changed here. After
merging the two, run the corpus report again.

## Before and after

| Project | Colour | RMS px | Max px | Seconds |
|---|---|---|---|---|
| examples/Balcony Houses/1 Loose.rotera | green → green | 0.000 → 0.000 | 0.00 → 0.00 | 0.2 → 0.2 |
| examples/Balcony Houses/2 Loose.rotera | green → green | 0.072 → 0.072 | 0.12 → 0.12 | 0.2 → 0.1 |
| examples/Balcony Houses/3 Loose.rotera | green → green | 0.180 → 0.180 | 0.38 → 0.38 | 0.2 → 0.1 |
| examples/Balcony Houses/Balcony House 2 With Balcony Points.rotera | green → green | 0.161 → 0.161 | 0.31 → 0.31 | 0.3 → 0.2 |
| examples/Balcony Houses/Balcony House Full House.rotera | green → green | 0.447 → 0.447 | 1.07 → 1.07 | 1.0 → 0.4 |
| examples/Balcony Houses/Balcony House Lines.rotera | green → green | 0.111 → 0.111 | 0.24 → 0.24 | 0.4 → 0.2 |
| examples/Balcony Houses/Balcony House No Lines.rotera | green → green | 0.093 → 0.093 | 0.20 → 0.20 | 0.3 → 0.1 |
| examples/Balcony Houses/Balcony House X Line.rotera | green → green | 0.110 → 0.110 | 0.23 → 0.23 | 0.4 → 0.2 |
| examples/Balcony Houses/Balcony House X,Y and Z Lines.rotera | green → green | 0.207 → 0.207 | 0.44 → 0.44 | 0.2 → 0.2 |
| examples/Balcony Houses/Balcony House Y and Z Line.rotera | green → green | 0.097 → 0.097 | 0.20 → 0.20 | 0.2 → 0.2 |
| examples/Balcony Houses/Balcony House Y Line.rotera | green → green | 0.095 → 0.095 | 0.20 → 0.20 | 0.4 → 0.3 |
| examples/Balcony Houses/Balcony House Z Line.rotera | green → green | 0.090 → 0.090 | 0.18 → 0.18 | 0.7 → 0.6 |
| examples/Balcony Houses/Balcony House.rotera | green → green | 0.383 → 0.383 | 0.91 → 0.91 | 0.6 → 0.7 |
| examples/Calibration/Eight Points, VL To Free Points.rotera | green → green | 0.249 → 0.249 | 0.51 → 0.51 | 0.6 → 0.6 |
| examples/Calibration/Fixture With 2 Image 2.rotera | green → green | 0.387 → 0.387 | 0.68 → 0.68 | 0.2 → 0.2 |
| examples/Calibration/Fixture With 2 Images.rotera | blue → blue | 0.717 → 0.717 | 1.73 → 1.73 | 1.7 → 1.9 |
| examples/Calibration/Fixture With 2-1 Image 2.rotera | green → green | 0.397 → 0.397 | 0.60 → 0.60 | 0.1 → 0.2 |
| examples/Calibration/Full Solve.rotera | green → green | 0.266 → 0.266 | 0.48 → 0.48 | 0.1 → 0.1 |
| examples/Calibration/No Vanisining Lines Now With VL - EXTRA POINT.rotera | green → green | 0.392 → 0.392 | 0.65 → 0.65 | 0.8 → 0.8 |
| examples/Calibration/No Vanisining Lines Now With VL.rotera | green → green | 0.353 → 0.353 | 0.62 → 0.62 | 0.7 → 0.7 |
| examples/Calibration/No Vanisining Lines.rotera | green → green | 0.335 → 0.335 | 0.71 → 0.71 | 0.2 → 0.2 |
| examples/Calibration/Six Points and VL.rotera | green → green | 0.338 → 0.338 | 0.53 → 0.53 | 0.2 → 0.2 |
| examples/Minimal/Minimal 2 Image 1 Axis.rotera | green → green | 0.127 → 0.127 | 0.21 → 0.21 | 0.3 → 0.3 |
| examples/Minimal/Minimal 2 Image 2 Axis.rotera | green → green | 0.179 → 0.179 | 0.34 → 0.34 | 0.3 → 0.4 |
| examples/Minimal/Minimal 2 Image, 3 Axis,  8 Points.rotera | green → green | 0.212 → 0.212 | 0.41 → 0.41 | 0.3 → 0.4 |
| examples/Minimal/Minimal 2 Image, 3 Axis,  9 Points.rotera | green → green | 0.210 → 0.210 | 0.39 → 0.39 | 0.3 → 0.4 |
| examples/Minimal/Minimal 2 Image, 3 Axis, 15 Points.rotera | green → green | 0.249 → 0.249 | 0.57 → 0.57 | 0.4 → 0.4 |
| examples/Minimal/Minimal VL.rotera | green → green | 0.228 → 0.228 | 0.33 → 0.33 | 0.1 → 0.1 |
| examples/Minimal/VL And non VL.rotera | green → green | 0.404 → 0.404 | 0.62 → 0.62 | 0.2 → 0.3 |
| examples/Spray Can/Spray Can With Markers.rotera | yellow → yellow | 1.399 → 1.399 | 2.97 → 2.97 | 30.1 → 5.6 |
| examples/Tower 1/Tower 1, 1 Img.rotera | green → green | 0.281 → 0.281 | 0.51 → 0.51 | 0.4 → 0.4 |
| examples/Tower 1/Tower 1, 2 Img.rotera | green → green | 0.320 → 0.320 | 0.73 → 0.73 | 0.5 → 0.6 |
| examples/Tower 2/Tower 2 With Roof.rotera | green → green | 0.425 → 0.425 | 0.98 → 0.98 | 0.6 → 0.6 |
| examples/Tower 2/Tower 2.rotera | green → green | 0.442 → 0.442 | 0.99 → 0.99 | 0.5 → 0.6 |
| fixtures/1-loose.rotera | green → green | 0.000 → 0.000 | 0.00 → 0.00 | 0.2 → 0.2 |
| fixtures/Calibration/2 Loose.json | green → green | 0.072 → 0.072 | 0.12 → 0.12 | 0.2 → 0.2 |
| fixtures/Calibration/3 Loose Cropped Clean.json | green → green | 0.084 → 0.084 | 0.21 → 0.21 | 0.3 → 0.3 |
| fixtures/Calibration/3 Loose Cropped.json | green → green | 0.084 → 0.084 | 0.21 → 0.21 | 0.3 → 0.3 |
| fixtures/Calibration/3 Loose Raw.json | green → green | 0.180 → 0.180 | 0.38 → 0.38 | 0.2 → 0.2 |
| fixtures/Calibration/3 Loose.json | green → green | 0.170 → 0.170 | 0.28 → 0.28 | 0.4 → 0.5 |
| fixtures/Calibration/Balcony House X Line.json | green → green | 0.110 → 0.110 | 0.23 → 0.23 | 0.3 → 0.4 |
| fixtures/Calibration/Balcony House X,Y and Z Lines.json | green → green | 0.207 → 0.207 | 0.44 → 0.44 | 0.2 → 0.2 |
| fixtures/Calibration/Balcony House Y Line Fast.json | green → green | 0.095 → 0.095 | 0.20 → 0.20 | 0.4 → 0.4 |
| fixtures/Calibration/Balcony House Z Line.json | green → green | 0.090 → 0.090 | 0.18 → 0.18 | 0.6 → 0.9 |
| fixtures/Calibration/Battery Holder 3 Cam.rotera | yellow → yellow | 1.153 → 1.153 | 2.24 → 2.24 | 0.4 → 0.5 |
| fixtures/Calibration/Battery Holder Z Line.rotera | blue → blue | 0.945 → 0.945 | 1.68 → 1.68 | 0.3 → 0.4 |
| fixtures/Calibration/Crossing.rotera | blue → blue | 0.761 → 0.761 | 2.10 → 2.10 | 0.8 → 1.0 |
| fixtures/Calibration/Eight Points VL To Free Points.json | green → green | 0.249 → 0.249 | 0.51 → 0.51 | 0.5 → 0.6 |
| fixtures/Calibration/Fansworth House.rotera | yellow → yellow | 1.046 → 1.046 | 2.81 → 2.81 | 0.8 → 1.0 |
| fixtures/Calibration/Fixture With 2 Image 2.json | green → green | 0.387 → 0.387 | 0.68 → 0.68 | 0.1 → 0.2 |
| fixtures/Calibration/Fixture With 2 Images - branching.json | blue → blue | 0.717 → 0.717 | 1.73 → 1.73 | 1.4 → 1.7 |
| fixtures/Calibration/Fixture With 2 Images.json | blue → blue | 0.717 → 0.717 | 1.73 → 1.73 | 0.9 → 1.1 |
| fixtures/Calibration/Fixture With 2-1 Image 2.json | green → green | 0.397 → 0.397 | 0.60 → 0.60 | 0.1 → 0.1 |
| fixtures/Calibration/Full Solve.json | green → green | 0.266 → 0.266 | 0.48 → 0.48 | 0.1 → 0.2 |
| fixtures/Calibration/Hej Hej - Line Directions.json | green → green | 0.351 → 0.351 | 0.60 → 0.60 | 0.2 → 0.2 |
| fixtures/Calibration/Minimal 2 Image 2 Axis Degenerate.json | green → green | 0.179 → 0.179 | 0.34 → 0.34 | 0.3 → 0.3 |
| fixtures/Calibration/Minimal 2 Image 2 Axis.rotera | green → green | 0.179 → 0.179 | 0.34 → 0.34 | 0.4 → 0.5 |
| fixtures/Calibration/No Vanisining Lines Now With VL.json | green → green | 0.353 → 0.353 | 0.62 → 0.62 | 0.6 → 0.7 |
| fixtures/Calibration/No Vanisining Lines.json | green → green | 0.335 → 0.335 | 0.71 → 0.71 | 0.2 → 0.2 |
| fixtures/Calibration/No Vanisining Lines.rotera | green → green | 0.314 → 0.314 | 0.70 → 0.70 | 0.2 → 0.2 |
| fixtures/Calibration/Six Points and VL.json | green → green | 0.338 → 0.338 | 0.53 → 0.53 | 0.2 → 0.2 |
| fixtures/Calibration/Spray Can 1 Photo.rotera | blue → blue | 0.898 → 0.898 | 1.38 → 1.38 | 0.7 → 0.6 |
| fixtures/Calibration/Three Boxes.json | green → green | 0.307 → 0.307 | 0.44 → 0.44 | 0.1 → 0.2 |
| fixtures/Calibration/Tower 1 - 1 Img NEW.json | green → green | 0.281 → 0.281 | 0.51 → 0.51 | 0.5 → 0.5 |
| fixtures/Calibration/Tower 1 - 1 Img.json | green → green | 0.281 → 0.281 | 0.51 → 0.51 | 0.4 → 0.4 |
| fixtures/Calibration/Tower 1 - 1 Img.rotera | green → green | 0.281 → 0.281 | 0.51 → 0.51 | 0.4 → 0.5 |
| fixtures/Calibration/Tower 1, 1 Img.rotera | green → green | 0.281 → 0.281 | 0.51 → 0.51 | 0.5 → 0.5 |
| fixtures/Calibration/Tower 2 - O-Y Distance.json | green → green | 0.440 → 0.440 | 1.00 → 1.00 | 0.4 → 0.5 |
| fixtures/Calibration/Tower 2 With Roof.json | green → green | 0.425 → 0.425 | 0.98 → 0.98 | 0.6 → 0.6 |
| fixtures/Calibration/Tower 2.json | green → green | 0.442 → 0.442 | 0.99 → 0.99 | 0.5 → 0.5 |
| fixtures/Calibration/VL And non VL.json | green → green | 0.404 → 0.404 | 0.62 → 0.62 | 0.2 → 0.2 |
| fixtures/farnsworth-house-2cam.rotera | blue → blue | 0.780 → 0.780 | 1.64 → 1.64 | 0.8 → 0.8 |
| fixtures/farnsworth-house-5.rotera | green → green | 0.383 → 0.383 | 1.07 → 1.07 | 0.2 → 0.2 |
| fixtures/Minimal 2 Image 2 Axis.rotera | green → green | 0.179 → 0.179 | 0.34 → 0.34 | 0.5 → 0.4 |
| fixtures/minimal-1-image.rotera | green → green | 0.000 → 0.000 | 0.00 → 0.00 | 0.1 → 0.1 |
