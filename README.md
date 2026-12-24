# Rotera

**Constraint-based photogrammetry in your browser**

**[rotera.xyz](https://rotera.xyz)**

Rotera is a sparse Structure-from-Motion tool that lets you reconstruct 3D geometry from photos using geometric constraints. Think of it as fSpy, but with multiple linked cameras, shared world points, and exportable geometry.

## Features

- **Multi-camera solving** - Link multiple photos together through shared world points
- **Constraint-based reconstruction** - Use distances, angles, axis alignments, and coplanarity constraints
- **Crop warning** - Tells you when a photo looks cropped, since the uncropped original is easier to solve
- **No installation required** - Runs entirely in your browser
- **Blender integration** - Import cameras, geometry, and background images for camera mapping/projection
- **Export formats** - Download `.rotera` project files for Blender, or raw geometry data

## Blender Integration

Download the Blender addon: **[rotera_importer.py](https://rotera.xyz/rotera_importer.py)**

The addon imports:
- Calibrated cameras with correct focal length, position, and orientation
- Camera background images (embedded in `.rotera` files)
- World points as mesh vertices with edges
- Point empties for easy manipulation

Perfect for **camera mapping** (projecting photos onto 3D geometry) and set reconstruction.

See [BLENDER.md](BLENDER.md) for detailed instructions.

## Quick Start

1. Visit [rotera.xyz](https://rotera.xyz)
2. Load a photo and mark key points (corners, edges)
3. Add constraints (distances, axis alignments)
4. Solve to compute camera pose and 3D positions
5. Export to Blender for camera mapping

## Core Concepts

| Concept | Description |
|---------|-------------|
| **World Point (WP)** | A 3D point that can be observed in multiple images |
| **Image Point (IP)** | A 2D observation linking a world point to a pixel |
| **Viewpoint** | A camera with intrinsics and pose |
| **ArUco Marker** | A printed square, with four corner world points; its size may be unknown |
| **Circle** | The round edge of a can, lid or hole, marked by clicks along its outline |
| **Edge** | An edge marked in one image: clicks along a line whose ends are hidden, the two strokes of a corner, or a stroke along a world axis |
| **Rectangle** | A sheet, card or panel of known size, added by clicking its four corners |
| **Constraint** | Geometric relationships: distances, angles, alignments |

## ArUco Markers

Print a calibration sheet, put it next to the subject and photograph both. The marker button on an image finds
the markers in it and places their corners with sub-pixel precision. In a project where nothing
is placed yet, the first marker sets origin and axes,
and with a measured size also the scale. The solver moves every other marker as one rigid square.

**A marker is one fixed placement relative to the subject.** Every image that shows it must show it in that same
placement. If you move the sheet between photos, the moved print is a new marker, even though its number is the
same. The detection dialog suggests an existing marker when the number matches; choose "new marker" if the sheet
was moved.

**Measure your print.** Printers scale pages, so the size of a marker is the edge of its black square on paper, and
that length sets the scale of the project. For the sheets Rotera prints (ArUco 0 to 3) the detection dialog offers the
size they have when printed at 100 %.

**Leave the size empty if you can't measure it.** The marker still fixes shape and orientation, but not scale. The scale
then comes from another known length: a line or distance, a locked point, a circle of known diameter or a marker with a
size. Without any, the edge of the first marker counts as 1 unit, and the Markers list and the solve result say
that the scale is unknown.

Rotera reads two dictionaries: the original ArUco one (IDs 0 to 1023), which its own sheets use, and OpenCV's
DICT_5X5_100 (IDs 0 to 99).

The Markers list (Entities menu) renames, resizes and deletes markers, and detects a marker again in all its images.
After a size change, solve again.

## World Unit

A project has one unit for all coordinates, lengths and marker sizes: mm, cm, m, in or ft. Choose it in the status bar
at the bottom. Changing it only changes the label; the numbers stay as they are.

## Corner from Edges

Real corners are often rounded or hidden, so a click on them is a guess. The **Corner** tool (E) finds the
corner from its two edges instead:

1. To re-place an existing point, select it first. With nothing selected, the tool makes a new point.
2. Double-click near the corner. The tool looks for the two edges that meet within about 12 screen pixels of the
   click, so the click need not be exact. For a point already placed, **Find corner at point** does the same.
   Check the drawn edges before accepting: where several corners lie close together it may pick the neighbor.
   When it finds no clear corner, show it the edges yourself:
3. Drag a short stroke along each edge, or click its two ends. Stay on the straight part: only the stretch you
   stroke is used, so a rounded corner outside it does no harm.
4. Each stroke snaps to the image edge with sub-pixel precision. The fitted edges are drawn in cyan and their
   intersection in magenta. The panel shows how well each edge fits; well under half a pixel rms is good.
5. Press Enter or OK to place the point, or stroke again to start over.

The edges are saved with the image point. Select the point and open the tool again to get **Snap stored edges**,
which fits them to the image anew. Moving the point by hand drops them.

Both edges must belong to the same physical corner in every image. On a bevelled part, the outline seen from one
side is not the same corner as the outline seen from another.

## Circles

The rim of a can or a hole has no corner to click, but its whole outline is evidence. The **Circle** tool (C) marks it:

1. Select the center first if it already is a world point. Otherwise the circle gets a center of its own.
2. Click along the outline, at least five points in one image, as far around as you can see. Clicks need not match
   between images: each one only says "the outline passes here". Drag a click to move it, right-click to remove it.
3. Type the diameter if you measured it, which also sets the scale, and choose the axis if you know it.
4. For a cylinder, press **Add the other end of a cylinder** and mark the other rim. The two ends share one size and one
   axis line. Set "Same size as" to "Its own size" for a cone.

After a solve the outline is drawn over the image. The Circles list (Entities menu) renames, resizes and deletes circles.

Mark at least one ordinary point off the axis: a round object looks the same however it is turned about its axis, so
circles alone never fix that turn. A single circle seen in one image can also face two ways; an axis, a second circle or
another image settles it.

## Rectangles

A sheet of paper is a calibration target you already have. The **Rectangle** tool (R) turns four clicks into a rectangle
of known size:

1. Click the four corners in one image, starting at the top left. The width runs from the first corner to the second.
   Drag a corner to move it, right-click to remove it.
2. Choose the size: A4 portrait or landscape, A3, US Letter, a credit card (ID-1), or your own width and height in the
   unit of the project.
3. Press Enter or OK.

The first rectangle in a project where nothing is placed yet becomes the origin: its bottom left corner is (0, 0, 0), its
width runs along X, and it lies on the floor or stands on the wall, as you choose. One photo of it then gives the
focal length, the camera and the scale. Later rectangles are placed by the solver and may lie at any angle.

The result is four ordinary points, four lines with lengths and four constraints, all named `Rect1_...`, `Rect2_...`
and so on. Edit or delete them like any other. The tool always makes new points. To mark the same rectangle in another
image, place its four points there.

## Edges

The floor line of a wall often has both its corners behind furniture, and a roof line can run out of the picture. The
**Edge** tool (G) marks the part you can see:

1. Select the line, or the points that are its ends. With nothing selected the first click makes a new line between two
   new points, which need no image points of their own.
2. Drag along the edge. The stroke snaps to the edge in the photo and leaves a click at each end; where there is no
   clear edge it stays as drawn. Single clicks work too, two or more per image, as far apart as you can.
3. Mark the same edge in the other images. The clicks need not match between images: each one only says "the line
   passes here". Drag a click to move it, right-click to remove it.

After a solve the whole infinite line is drawn over the image. The Lines list shows how many clicks each line has and in
how many images, and its "Mark edge" button opens the tool.

Click an edge in the photo to select it, and press Delete to remove it. The **Edges** list (bottom bar or Entities menu)
has one row for each edge in each image, including the two strokes of a corner and the edges along an axis. It selects, renames, edits and deletes
them. Deleting an edge removes its marks in that image only. A line goes with its last edge if nothing else places it; a
corner point stays where it is.

Clicks along an edge fix where the line runs, not where it ends. An end gets its place from what it shares with something
else: the second wall that meets the first in the same corner point, a known length, or a coordinate. A line in space needs
two images; in one image it needs an axis direction and one known point.

### Edges along an axis

Edges that run along X, Y or Z meet in the vanishing point of that axis, which gives the direction the camera looked in.
Such an edge needs no line or points:

1. Press V and pick the axis.
2. Click the two ends of the part you can see. The longer it is, the better.
3. Add at least two edges for each of two axes, well apart in the image.

Drag an end, or the whole edge, to adjust it. In the Edges list you can rename it (it starts as X1, X2, Y1 and so on) and
change its axis. The number of edges and how well they agree on each vanishing point are shown above the list.

## Constraints

- **Known coordinates** - Fix any subset of {x, y, z} for a point
- **Distance** - Exact distance between two points
- **Axis alignment** - Line parallel to X, Y, or Z axis
- **Coplanarity** - Points on a shared plane
- **Angles** - Angles between lines
- **Parallel and perpendicular lines** - Two lines in any direction, not tied to an axis

## Example Workflow

1. Load a photo of a room. Mark a corner as the origin (0, 0, 0).
2. Mark another floor corner; constrain it to be 5m away along the X-axis.
3. Mark ceiling points; constrain them to be vertical from floor points.
4. Add a second photo with overlapping points.
5. Solve - Rotera computes camera poses and refines all 3D positions.
6. Export to Blender. Set up camera projection for photorealistic renders.

## Data Storage

Without signing in, projects are stored **locally in your browser** (IndexedDB) and the whole app
works. "Sign in with Google" (project browser toolbar) saves projects to your account at
api.rotera.xyz (the docstore server) so they follow you between browsers; after signing in you are offered to copy this
browser's projects up.

**To avoid data loss when signed out:**
- **Export Folder**: In the project browser, click "Export Folder" to download all projects as a ZIP
- **Export Project**: Open a project, then use File menu → Export to save a single `.rotera` file
- **Import**: Use "Import Folder" (ZIP) or "Import Project" (single file) to restore

Clearing browser data or switching browsers will lose signed-out projects unless exported.

## Example Projects

Example projects are available at [rotera.xyz/examples/](https://rotera.xyz/examples/). These demonstrate various workflows and can be imported directly. "Spray Can With Markers" shows printed markers and circles on real photos.

## Technical Details

- Built with React, TypeScript, and MobX
- Analytical gradient computation with Levenberg-Marquardt optimization
- Two-camera initialization via Essential Matrix (5-point/8-point algorithms)
- Single-camera initialization via PnP when world points are known
- Camera orientation from vanishing points when axis-aligned lines are available

## Run Locally

```bash
npm install
npm run dev  # http://localhost:5173
```

## Development

```bash
npm run dev        # Start dev server
npm test           # Run tests
npm run build      # Production build
bash check.sh      # Run all checks (types, tests, lint)
npm run docs:screenshots  # Remake the About window's images (needs Blender 5 for one of them)
```

## License

MIT
