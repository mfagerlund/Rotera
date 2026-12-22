# Corner from edges: report

The Corner tool works, but it does not lower the Battery Holder's error. Re-placing all 17 holder corners from
their edges moves the RMS from 1.085 to 1.121 px.

## Battery Holder

The project was optimized with the app's default options. Strokes were chosen by looking at the images, not by
trying to lower the RMS.

| Image points | RMS (px) | Max (px) | Outliers |
|---|---|---|---|
| As clicked | 1.085 | 2.21 (Marker_1_TR, image 3) | 1 |
| All 17 holder corners from edges | 1.121 | 2.31 | 0 |
| Only the 8 cleanest from edges | 1.193 | 2.30 (WP2, image 3) | 0 |

The 8 cleanest are WP3 and WP4 in image 1, WP1 to WP5 in image 2, and WP5 in image 3.

How far each corner moved, and the rms of its two edge fits (px):

| Corner | Image 1 | Image 2 | Image 3 |
|---|---|---|---|
| WP1 | 4.72 (0.13 / 0.40) | 2.34 (0.12 / 0.17) | 3.86 (0.72 / 0.33) |
| WP2 | 5.82 (0.97 / 0.21) | 0.81 (0.21 / 0.30) | 3.96 (0.59 / 0.63) |
| WP3 | 1.13 (0.23 / 0.10) | 1.52 (0.18 / 0.14) | 1.68 (0.77 / 0.65) |
| WP4 | 1.45 (0.08 / 0.10) | 0.89 (0.12 / 0.10) | 4.36 (0.07 / 0.44) |
| WP5 | 3.04 (0.07 / 0.63) | 1.21 (0.12 / 0.21) | 0.39 (0.07 / 0.06) |
| WP6 | 2.49 (0.40 / 0.39) | 8.25 (0.84 / 0.20) | not marked |

WP6 in image 2 is unreliable: its edges meet at a small angle and one of them is bumpy.

**Likely reason the RMS does not fall:** the holder's edges are bevelled. At about 100 px per cm, a 0.3 mm bevel
is 3 px wide, so the outlines seen in different images are not the same 3D corner. Several inner edges are also
dark plastic against dark plastic and fit poorly. Neither cause was tested separately.

## Checks

- Synthetic images with a rounded corner of known radius and noise: the intersection is within 0.1 px of the truth
  (`src/calibration/__tests__/edge-line-fit.test.ts`).
- Serialization round trip of the stored edges, which are cleared when the point is moved by hand.
- The real app in a headless browser, on the Battery Holder: WP3 re-placed, saved, reloaded and snapped again to
  the same corner within 0.01 px; a new point placed with clicks; a stroke without a clear edge refused; no console
  errors.

The stored edges are an optional field (`cornerEdges`), so the project format version is unchanged.

## For the merge

`agent/rotera-subpix` is not on main and has its own sub-pixel edge helpers in `refine-marker-corners.ts`.
`src/calibration/edge-line-fit.ts` covers the same ground. Whichever branch merges second should import from
`edge-line-fit.ts` and drop its copy.

## The strokes used

One line per corner and image. A pair of pixel positions is a stroke. A name with two numbers is a stroke from the
clicked corner towards that clicked point, between those two percentages of the distance. The search radius was 3 px.

```
 'WP1@1':[['WP6',10,90],[[578,446],[628,386]]],
 'WP2@1':[['WP5',10,90],['WP3',10,50]],
 'WP3@1':[['WP2',8,50],[[525,211],[590,234]]],
 'WP4@1':[['WP5',8,50],[[172,84],[245,110]]],
 'WP5@1':[['WP4',8,50],['WP6',8,60]],
 'WP6@1':[[[61.5,180],[62,232]],[[70,243],[105,256]]],
 'WP1@2':[[[822,609],[900,609]],['WP6',10,90]],
 'WP2@2':[['WP3',10,100],['WP1',10,60]],
 'WP3@2':[['WP2',10,100],[[930,330],[960,430]]],
 'WP4@2':[['WP5',8,75],[[849,62],[868,124]]],
 'WP5@2':[['WP4',8,75],[[755,48],[752,68]]],
 'WP6@2':[[[742,163],[740,191]],['WP1',12,90]],
 'WP1@3':[[[886,468],[886.5,518]],[[894,532],[945,583]]],
 'WP2@3':[[[897,344],[990,297]],['WP3',12,90]],
 'WP3@3':[['WP2',10,90],[[1005,399],[1050,373]]],
 'WP4@3':[['WP5',8,85],[[1449,142],[1512,102]]],
 'WP5@3':[['WP4',8,85],[[1435,49],[1423,55]]],
```

Inbox: none.
