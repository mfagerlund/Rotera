# Spray can demo: report

Three phone photos of a spray can on a sheet of printed markers, built into a project in the real app (headless
browser): photos added, markers detected at 30 mm, circles clicked, solved. The result is the bundled example
**Spray Can With Markers** (`public/examples/Spray Can/`, 0.7 MB; the app had already scaled the photos to 1920 px).

## Setup

- Marker 23, seen in all three photos, anchors the floor. 14 markers in all.
- Three circles on one free axis: bottom and top of the body, both with the known diameter 65.5 mm, and the rim with
  unknown diameter. The center of the bottom circle is locked to the table.
- The height is not locked.
- "Image may be cropped" is unticked for all three photos.

## Results (mm and pixels)

| | Three photos | One photo (154142) |
|---|---|---|
| RMS | 1.40 px (rated Acceptable) | 0.94 px |
| Focal lengths, 154130 / 154136 / 154142 | 1334 / 1326 / 1306 px | 1414 px |
| Rim height over the anchor marker's plane | 154.2 | 149.2 |
| Rim height over a plane fitted to all markers | 155.5 | 149.8 |
| Rim diameter | 61.4 | 61.7 |
| Top of the body | 145.8 | 140.8 |

The caliper gave 156.6 +/- 1 for the height. Over the fitted plane the three-photo rim is 1.1 mm low, just outside that
range; over the anchor marker's plane it is 2.4 mm low.

"Top metal rim" can mean two edges. The table uses the crimped edge, which is the one near 156.6. In a separate
three-photo solve the smaller valve cup above it came out at 170.1 mm over the fitted plane.

With no known diameters, so that the scale comes from the markers alone, the body solves to 64.6 mm, 1.4 % under
the measured 65.5. The cause is not established.

## Circles alone, one photo

The markers left out, both ends of the body 65.5 mm, the rim circle, and one ordinary point to fix the turn:

| Photo | Focal length | Rim height | Rim diameter | RMS |
|---|---|---|---|---|
| 154130 | 1334 | 154.5 | 61.1 | 1.01 |
| 154136 | 1381 | 153.7 | 61.5 | 0.97 |
| 154142 | 1475 | 148.5 | 62.0 | 1.05 |

So yes: a sane scale and focal length from one photo, with the height 1 to 5 % low. It needs both body circles at the
known diameter plus the rim. With less it is weak: with only the top body circle known, 154142 gave a height of 168.4,
and with the two body circles alone 154136 gave a focal length of 576 (tried before the last solver change, not since).

## Defects fixed

- Out-of-focus markers were not found: 0 in the three photos before, 28 now, no false ones.
- The sheet uses OpenCV's DICT_5X5_100, which detection did not read.
- A free marker could settle in the wrong one of its two tilts.
- One photo with markers and circles ended at 55 px. It now ends at 0.9 px; the fixture `Spray Can 1 Photo` guards it.
- Start values for circles in one photo, and solve time with circles (halved).
- Editing a line from the Lines manager was silently dropped on Update. The rim center therefore never got onto the
  axis, and the one-photo rim solved to 79.7 mm instead of 61.7.
- With many markers the detection dialog was taller than the window and its button could not be reached. The
  calibration sheet dialog has the same fix. Both were checked in a browser only, as jsdom has no layout.

## Know before use

- **Untick "Image may be cropped"** for photos like these. Cameras that circle an upright axis and also have a free
  image center can trade height against focal length. The box is ticked by default, also when the EXIF data shows a full frame.
- A marker's dictionary is not saved, and suggestions match on the number only. If two dictionaries are mixed, the dialog
  may suggest the wrong existing marker; choose "New marker" there.
- The Circle tool's window opens over the middle of the image. It can be dragged away.

No docs screenshot was added.
The example shows the owner's desk behind the can (keyboard, circuit boards). The bundled images carry no EXIF data.

Inbox entries applied: 2026-12-22 16:47 "main now has the rotera-zline fix".
