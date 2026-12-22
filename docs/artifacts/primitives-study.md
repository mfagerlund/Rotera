# Rotera: which geometric primitives to add next

Design study, no code changes. Read against `agent/rotera-primitives` at ad2a782.

## Summary

| # | Primitive | Unlocks | Effort | Risk |
|---|-----------|---------|--------|------|
| 0 | Give parallel and perpendicular line constraints a residual (gap, not a primitive) | what the UI already promises | S | low |
| 1 | Circle, with cylinder and cone as compositions | round objects: no corners to click today | L | medium |
| 2 | Edge click: a stroke in the image constrains a 3D line | hidden and out-of-frame corners | M | low |
| 3 | Known-size rectangle (A4, card, door, tile) | scale, pose and focal length from one photo, nothing to print | S | low |
| 4 | Symmetry plane | 3D from a single photo of a symmetric object | M | medium |
| 5 | Even spacing along a line, and bolt circles | façades, stairs, tiles, flanges | S | low |
| 6 | Box | cartons, furniture, buildings not aligned to the world axes | M | low |
| 7 | Sphere | balls, domes, lamp globes | S after 1 | low |

**One idea carries 1, 2 and 7: the on-curve click.** Today every image click is a specific world point. An on-curve
click says "this pixel lies on that entity, somewhere". In the solver it is a hidden world point with one free
parameter along the curve (angle on a circle, fraction along a line) and the ordinary reprojection residual. The
existing reprojection gradients and lens distortion apply unchanged; each curve only needs a small new `.gs` for
"point on curve from parameters". Build that mechanism once.

## 0. Parallel and perpendicular lines are not solved

`ParallelLinesConstraint` and `PerpendicularLinesConstraint` exist as entities, in the UI and in the file format,
but `ConstraintSystem.ts` (line 721) builds no residual for them, so the solver ignores them. Residuals: parallel
= the two components of the cross product of the unit directions; perpendicular = their dot product. Both are plain
gradient-script. Fix this first: items 3 and 6 lean on it, and it gives "these edges share an unknown direction"
(a roof slope, a rotated building), which axis alignment cannot express.

## 1. Circle (the owner's idea): yes, and first

**User.** Picks the Circle tool and clicks 6 to 8 points along a rim in one image, spread over as much of the arc
as is visible; clicks more in other views of the same circle, at any positions (no matching between views).
Options on the circle: radius or diameter (known or free), normal (world X/Y/Z, free, or along a Line). Cylinder:
select two circles and choose "cylinder", or use a Cylinder tool that asks for the top rim then the bottom rim.

**Cases.** Product shots (bottles, cans, jars, lenses, knobs), mechanical parts (shafts, holes, flanges, pipes,
wheels, pulleys), architecture (columns, round windows, arches, domes' bases, manhole covers, roundabouts),
interiors (tables, lamps, plates), CAD reference photos of turned parts. These have no corners, so Rotera cannot
use them at all today.

**Solver.**
- Parameters: centre = an ordinary `WorldPoint` (so it can be locked, inferred, clicked when visible such as a
  hub, or measured to); normal = 3 numbers with a unit-length residual (the quat-norm pattern), or no parameters
  when set to a world axis or to a Line's direction; radius = 1 number or a constant.
- Each rim click: hidden angle θ, point `X = c + r(cos θ·u + sin θ·v)` with u, v built from the normal, then
  the two reprojection residuals. One new `.gs` (X from c, n, r, θ); gradient-script already handles trig (`angle.gs`).
- Alternative without hidden variables: intersect the pixel's ray with the circle plane, residual
  `|X − c| − r` scaled to pixels. One residual per click, but it blows up when the circle is seen edge-on and it
  needs the pixel undistorted first. Use it to initialise θ, not as the residual.
- Counts: a circle has 6 degrees of freedom, its image (an ellipse) gives 5. One view with a known camera gives
  the circle up to scale, with two mirror solutions for the normal; a known radius fixes scale. Two views with
  known cameras fix everything and 3 clicks per view are enough.
- Gauge: a circle never fixes rotation about its own axis and gives no correspondences between views. A project
  of only round objects needs one ordinary point off the axis (a label corner, a seam, a handle).
- Arcs need nothing extra (click the part you see); a short arc under about 60° fits poorly, so warn.
- Start values: fit an ellipse to the clicks, back-project to the two candidate circles, solve from both and keep
  the lower residual (the solver already compares several starts).

**Cylinder = two circles whose centres are the two ends of one `Line`,** both with normal along that Line, one
shared radius. Height is then the existing line length and "vertical" is the existing axis direction; no new
solver code. A half-hidden bottom rim is fine because axis and radius are shared. From a single photo, two
parallel circles fix the focal length (they give the same information as two vanishing points), so one photo of a
can with a known diameter gives camera, focal length and scale. The straight silhouette edges of a cylinder can
already be marked as vanishing lines of the axis. Cone or frustum = the same with two radii (cups, buckets,
lampshades).

**Effort L, risk medium.** New entity, tool, 2D ellipse and 3D drawing, serialization, Blender export as a real
circle or cylinder, and the start values. Stage it: (a) circles in projects that already solve from points; (b)
single-image solves driven by circles. The risk is in (b) and in the mirror solution.

**Demo photos.**
1. Paint tin or food can standing on an A4 sheet on a table. 3 photos about 90° apart, at about 30°, 45° and 60°
   above the horizon. Measure diameter and height (calliper if possible). The A4 corners are the ground truth.
2. Same can, one photo only, no sheet: the single-image cylinder solve.
3. A mug or bucket (frustum, two radii). 2 photos. Measure both diameters and the height.
4. A manhole cover among paving stones, or a round column at a building. 2 photos. Measure the diameter and two
   or three paving joints or the column's plinth.
5. A flange or brake disc with a bolt circle. 2 photos. Measure outer diameter, bolt-circle diameter, hole count.

## 2. Edge click

**User.** Selects a Line, strokes along its edge in an image (the Corner tool already fits sub-pixel edges to
strokes). No endpoint has to be visible. **Cases:** floor edges behind furniture, façades cropped at the frame,
rounded or damaged corners, long edges where only the middle is sharp; in architecture and interiors this is the
most common reason a point cannot be clicked. **Solver:** two on-curve clicks (the stroke's ends), each a hidden
fraction s on `A + s(B − A)` plus reprojection; each stroke adds 2 net constraints per view. A line in space needs
two views, or one view plus an axis direction and one known point. No new gauge problems. **Effort M** (mostly
UI; solver part small once the on-curve click exists). **Demo:** a furnished room where two floor corners are
hidden, 2 photos, measure two wall lengths; a building shot with the roof line cut off, 2 photos, measure a door.

## 3. Known-size rectangle

**User.** Clicks 4 corners in one image and picks a preset (A4, A3, Letter, credit card 85.60 × 53.98 mm, custom
w × h, or "unknown size"). **Cases:** any existing photo with a sheet of paper, a card beside a small part, a
door, window, tile, monitor, sheet of plywood. It is the scale reference people already have, where ArUco needs a
print. **Solver:** nothing new: a macro that creates 4 points, 4 lines with lengths, parallel and perpendicular
constraints (item 0) and coplanarity. One view of a known rectangle gives pose, scale and focal length; "unknown
size" still gives the focal length. If the ArUco work yields a general rigid 6-DOF body, make the rectangle a
rigid template on it and it costs 6 parameters. **Effort S.** **Demo:** A4 sheet on a desk beside a few objects,
1 photo, measure two objects; a credit card beside a small part, 1 macro photo; an interior with a door, 1 photo,
measure door and one wall.

## 4. Symmetry plane

**User.** Creates a symmetry plane (free, or a world plane such as X = 0) and marks pairs of points as mirror
images: left and right headlight, the two front chair legs. **Cases:** cars, furniture, products, classical
façades, aircraft. A single photo of a symmetric object behaves like two photos, so it gives 3D shape from one
image. **Solver:** plane = unit normal and offset (3 degrees of freedom); per pair 3 residuals: midpoint on the
plane (1), difference parallel to the normal (2). Plain gradient-script. Degenerate when the camera looks along
the plane (a head-on photo): warn. Scale still needs one length. **Effort M, risk medium:** pairing is tedious in
the UI, and click noise hurts when the view is near head-on. **Demo:** a car in three-quarter front view, 1
photo, measure wheelbase and track width; a chair, 1 photo, measure seat width and height.

## 5. Even spacing and bolt circles

**User.** Selects a run of points on a line and chooses "evenly spaced", or gives first, last and a count and
Rotera creates the points between. On a circle: N points at equal angles. **Cases:** window rows, fence posts,
stair treads, floor tiles, ceiling panels, bolt circles. **Solver:** a macro over collinear and equal-distances
constraints, which exist; on a circle, hidden angles tied to θ₀ + 2πk/N. Even spacing along one line gives its
vanishing point from a single view, and spreads one measured length along the whole run. **Effort S.** **Demo:**
a façade with a row of at least 5 windows, 1 or 2 photos, measure one window pitch and the total; a staircase.

## 6. Box

**User.** Clicks the 6 or 7 visible corners; dimensions known or free. **Solver:** a macro over points, lines,
parallel and perpendicular constraints; as an entity it is a pose (6) plus 3 sizes, best built on the rigid body
from the ArUco work with the sizes free. Its value over today's axis-aligned lines is boxes that are not aligned
to the world axes, several in one scene. **Effort M.** **Demo:** two cartons at different angles on a floor, 2
photos, measure all edges of one.

## 7. Sphere

Centre (a WorldPoint) and radius. A silhouette click is a ray tangent to the sphere: residual = distance from the
centre to the ray, minus r, scaled to pixels (1 residual per click, plain gradient-script, no hidden variable).
One view gives the centre's direction and r/distance; a known radius gives the position. Few subjects need it.
Cheap once circles exist; build on request.

## What not to build

- General ellipses, splines, free curves, torus: many parameters, weak constraints, rare in what users measure.
- A separate cone, arc or "ellipse-only observation" entity: covered by the circle and the on-curve click.
- A separate cylinder solver entity: two circles on a Line cover it. A "Cylinder" tool and export type are fine.
- Automatic feature matching, dense meshes, texturing: photogrammetry tools win there and it dilutes the product.
- More point-to-point constraint types: the existing set is complete once item 0 is fixed.
- Supporting change worth doing with item 1: a shared parametric plane (normal, offset). The coplanar residual
  takes its plane from the first three points, which is fragile when they are nearly in line, and circles,
  rectangles and symmetry all want to sit on a named plane.

## Where Rotera stands

- **fSpy** (and Blender's Perspective Plotter, SketchUp Match Photo): one image, vanishing points only, no
  measurements, no geometry out. Rotera already covers it and adds multiple views and constraints.
- **Photogrammetry** (RealityScan, Metashape, COLMAP, Polycam, Gaussian splats): needs 30 to 200 overlapping
  photos of textured surfaces; gives a dense mesh or splat, not dimensions; struggles with glossy, plain or thin
  man-made objects; scale needs markers.
- **PhotoModeler** (commercial, desktop) is the nearest relative and does have cylinders and curves; Rotera is
  free, in the browser, and constraint-driven.
- **Rotera's niche:** 1 to 5 photos, including ones that cannot be retaken (a client's, archival, from the web);
  features a person identifies; stated knowledge (lengths, right angles, round, symmetric); answers with
  residuals; and a small parametric result. Primitives sharpen that last point: a column should arrive in Blender
  as a cylinder with a radius, not as 12 points. Export today is Blender only; a DXF or STEP export of points,
  lines, circles and cylinders would make the "CAD reference" claim real and is worth pairing with item 1.
