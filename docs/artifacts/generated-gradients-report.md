# Generated solver gradients

The hand-written derivatives below now come from gradient-script. None of them blew up in size.

| Where | Generated from | Numerical-gradient test |
|---|---|---|
| `reprojection-provider.ts`, chain rule through the camera pose | `rotated-dot.gs` (new) | `gradient-verification`, `provider-gradients` |
| `equal-angles-provider.ts` | `angle.gs` | `provider-gradients` |
| `equal-distances-provider.ts` | `line-length.gs` | `provider-gradients` |
| `camera-solve.ts`, camera position refinement | `pinhole-axis.gs` (new) | `gradient-verification`, plus a convergence test in `refine-translation.test.ts` |

The angle and distance gradients divide by zero for collinear or coincident points. The two providers return a zero
gradient there, and tests cover it.

## Corpus (41 projects, format 2, three corrected copies)

| | Before | After |
|---|---|---|
| Green / blue / yellow | 36 / 3 / 2 | 36 / 3 / 2 |
| Projects with a different RMS, max error or residual (as printed, 3 decimals) | | 0 |
| Wall time, mean of 5 interleaved runs | 6.19 s | 6.21 s |

The time difference is within the spread between runs (5.8 to 6.6 s).

## Still hand-written

- `vanishing-line-gradient.ts`: the exception documented in `THINGS-TO-IMPROVE.md`.
- `regularization-provider.ts` and `focal-length-regularization-provider.ts`: constant slopes (`weight`,
  `±weight / maxDim`), not part of this work.

## Inbox

inbox: none
