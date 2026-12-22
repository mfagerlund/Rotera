# Spray can solve time once clicks move

The 36 changed variants of `Spray Can With Markers` (seeds 1-9) took **5.8 to 67 s each before and 2.0 to 10.5 s after**,
old and new running at the same time on a loaded machine. All results are the same.

**Target (every variant under 5 s):** met when the machine is quiet, but with no margin for `jitter:7`: 4.2 and 4.5 s
idle, 5.0 to 7.5 s when other jobs run. In the loaded run below, four variants were over 5 s. Three of them took 1.7 to
3.6 s when timed again with one worker; the fourth is `jitter:7`.

## Where the time went

The tilt correction did fire. The time went to extra starts, and to starts that went wrong.

| Cost | Change |
|---|---|
| Camera-pair starts were solved twice, once per sign of the axis alignment, also when the sign had no effect. | One sign, unless vanishing lines exist or an axis line decides the alignment. |
| An error just above 2 px (`jitter:7`) set off 24 far starts, although independent starts had already found the same solution. | When two starts agree within 1 % and the RMS is under 2.5 px, no more seeds or far starts are tried. |
| The old early stop needed a total residual under 10. With 112 clicks that never happened, so every seed always ran. | The same rule as above. |
| With an axis line, camera pairs were turned by that one line between guessed points. All six ended 15 to 195 px off, after up to 199 iterations. | When three or more known points, not on one line and each seen in two images, settle the scene, they place it instead of the line. |

**Why 2.5 px:** in 2889 recorded solves the rule stops 107 early, in 8 projects. In none of them did a later start do
better. The lowest RMS where starts agreed on a wrong solution was 3.58 px.

## Results unchanged

- `npm run robustness`, seeds 1-9: 70 projects, 3920 variants, **0 failures**.
- Every variant that was also recorded with the old solver (2889, seeds 1-9) gives the same result.
- Old and new side by side, seeds 1-2: 764 variants, no differences. The spray can went from 137 to 41 s in total. Other
  projects took 0.80 to 1.12 times as long, and a few single-image ones under 3 s up to 1.19 times. That is tenths of
  a second and within the noise, so no project is measurably slower.

## Before and after

Seconds per variant, old and new at the same time with other jobs on the machine. `again` is four solves in one.

| Variant | Before | After |
|---|---|---|
| as is | 6.6 | 2.0 |
| again | 35.0 | 9.4 |
| click:1 | 7.8 | 2.6 |
| click:2 | 7.8 | 2.6 |
| click:3 | 6.6 | 2.7 |
| click:4 | 7.0 | 2.5 |
| click:5 | 6.9 | 2.8 |
| click:6 | 7.3 | 2.7 |
| click:7 | 7.6 | 2.6 |
| click:8 | 10.6 | 2.7 |
| click:9 | 9.7 | 2.7 |
| drop-click:1 | 8.3 | 3.0 |
| drop-click:2 | 6.2 | 3.4 |
| drop-click:3 | 10.0 | 10.5 (3.6 with one worker) |
| drop-click:4 | 8.1 | 8.5 (3.1 with one worker) |
| drop-click:5 | 18.0 | 3.9 |
| drop-click:6 | 7.6 | 5.3 (1.7 with one worker) |
| drop-click:7 | 8.9 | 4.2 |
| drop-click:8 | 5.8 | 5.0 (2.0 with one worker) |
| drop-click:9 | 6.5 | 4.7 |
| jitter:1 | 8.8 | 2.7 |
| jitter:2 | 12.8 | 2.0 |
| jitter:3 | 7.4 | 2.3 |
| jitter:4 | 13.4 | 5.0 (3.3 to 6.2 with one worker) |
| jitter:5 | 14.7 | 4.3 |
| jitter:6 | 7.1 | 2.5 |
| jitter:7 | 66.9 | 6.1 (4.2 to 4.5 idle) |
| jitter:8 | 7.1 | 3.2 |
| jitter:9 | 11.8 | 2.7 |
| line:1 | 46.5 | 2.9 |
| line:2 | 31.8 | 4.2 |
| line:3 | 45.4 | 2.9 |
| line:4 | 29.3 | 3.8 |
| line:5 | 45.8 | 2.8 |
| line:6 | 27.6 | 3.9 |
| line:7 | 33.9 | 3.0 |
| line:8 | 18.0 | 4.3 |
| line:9 | 33.0 | 3.2 |

New option for timing: `npm run robustness -- --times=FILE` writes the seconds and result of every variant.

Tests: 554 passed, 2 skipped (5 new, in `candidate-ranking.test.ts`). Duplication is 1.99 % of lines. `check.sh`
passes. Inbox: none.
