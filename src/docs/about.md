# Welcome to Rotera

Rotera helps you **extract 3D information from photographs**. Point at features in your photos, tell it what you know about them (distances, alignments, coordinates), and Rotera figures out where your cameras were and where things are in 3D space.

![Overview of Rotera interface](docs/screenshots/overview.webp)

## What Can You Do With It?

- **Camera matching for VFX** — Get exact camera positions to composite 3D elements into footage
- **Architectural visualization** — Reconstruct room dimensions from photos for accurate 3D modeling
- **Set reconstruction** — Build 3D geometry from reference photos for Blender or other 3D tools
- **Product photography** — Calibrate camera setups for consistent product shots

**Important:** Rotera is for *extracting* geometry from photos, not *designing* geometry. You mark what you see, add constraints based on what you know, and Rotera computes the rest. For actual 3D modeling, export to Blender or Fusion 360.

## How It Compares to fSpy

[fSpy](https://fspy.io/) is a great tool for single-image camera matching. Rotera extends that idea to **multiple cameras** that share geometry.

| Feature | fSpy | Rotera |
|---------|------|--------|
| Images | Single image | **Multiple linked images** |
| Camera calibration | Yes | Yes |
| Workflow | Manual vanishing points | **Constraint-based solving** |
| 3D geometry | Camera only | **Camera + reconstructed points** |
| Known measurements | Limited | **Distances, angles, coordinates, planes** |
| Export | Camera to Blender | **Camera + geometry to Blender** |

![Comparison: single vs multi-camera](docs/screenshots/fspy-comparison.webp)

---

## Core Concepts

### World Points

A **World Point** is a 3D point in your scene. It represents a real location—a corner, an edge, a feature you can identify.

![World point marked on a corner](docs/screenshots/world-point.webp)

World Points can be:
- **Free** — Position computed by the solver
- **Partially locked** — You know some coordinates (e.g., "this point is on the floor, Y=0")
- **Fully locked** — You know the exact position (e.g., "this is my origin at 0,0,0")

### Viewpoints (Cameras)

A **Viewpoint** is a camera—a photo you've loaded. Each viewpoint has:
- **Position** — Where the camera was in 3D space
- **Orientation** — Which way it was pointing
- **Focal length** — The lens zoom level
- **Principal point** — Where the optical axis hits the sensor

You don't set these directly. Instead, you mark points in the image and add constraints, and Rotera computes the camera parameters.

![Camera viewpoint with background image](docs/screenshots/viewpoint.webp)

### Image Points

An **Image Point** connects a World Point to a specific pixel location in a photo. When you click on a feature in an image, you're creating an Image Point that says "this World Point appears at this pixel."

The same World Point can have Image Points in multiple photos—that's how Rotera links cameras together.

![Image point connecting world point to pixel](docs/screenshots/image-point.webp)

### Lines

A **Line** connects two World Points. Lines are useful for:
- **Axis alignment** — Constrain a line to be parallel to X, Y, or Z axis
- **Distance constraints** — Set the length of a line
- **Visual reference** — See edges and structures in your reconstruction

![Lines connecting world points](docs/screenshots/lines.webp)

---

## The Interface

Rotera has two main views that you'll switch between as you work.

### 2D View (Image View)

This is where you mark points on your photos. Each viewpoint shows its image, and you click to place Image Points that correspond to World Points.

- Pan with **Ctrl + drag** or **middle mouse drag**
- Zoom with **scroll wheel**
- Click to place or select points

### 3D View

See your reconstruction in 3D. Camera positions, world points, and lines are all visualized here. Use this to verify your solve looks correct.

- Rotate with **left mouse drag**
- Pan with **middle mouse drag** or **Ctrl + drag**
- Zoom with **scroll wheel**

### Circles

Cans, lids and holes have no corners to click. With the **Circle** tool (**C**) you click along the round outline instead:

- Click **at least five points** in one image, spread as far around the outline as you can see
- Type the **diameter** if you measured it; that also sets the scale
- **Add the other end of a cylinder** makes a second circle of the same size on the same axis
- Mark at least one ordinary point beside the round object, so that the solver knows how it is turned

The example **Spray Can With Markers** has three circles on one axis.

### Rectangles

A sheet of A4 paper or a credit card is all you need to calibrate a photo. With the **Rectangle** tool (**R**) you tell Rotera where it is:

- Click its **four corners** in one image, starting at the top left
- Pick the **size**: A4, A3, US Letter, credit card, or your own width and height
- The first one in an empty project sets the origin, the axes and the scale. Say whether it lies on the **floor** or stands on the **wall**
- In other images, place the same four points again

![A wall marked as a rectangle of known size](docs/screenshots/rectangle.webp)

### Edges

Sometimes you see an edge but not its corners: a floor line behind a sofa, a roof line that leaves the picture. With the **Edge** tool (**G**) you mark the part that is visible:

- Select the line or its two end points first, or just start and get a new line
- **Drag along the edge**; the stroke snaps to it. Two or more single clicks do the same
- Do it in **at least two images**. In one image the line also needs an axis direction and one known point
- Let edges that meet share an end point. The corner is found where they cross, even if no photo shows it
- **Click an edge** in the photo to select it, press **Delete** to remove it, or use the **Edges** list in the bottom bar

An edge that runs along X, Y or Z also tells how the camera was turned, even when nothing else is known about it. Press **V**, pick the axis and click the two ends of the visible part. Two or more edges per axis, for two of the axes, let the solver work out the direction and focal length of the camera. They are in the **Edges** list too, where you can change the axis.

![A line marked by a stroke along its edge](docs/screenshots/edge.webp)

### Viewpoint List

The left panel shows all your loaded images (viewpoints). You can:

- **Click** to select a viewpoint
- **Resize the panel** by dragging its edge
- **Resize individual viewpoint thumbnails** for a better overview
- **Drag to reorder** viewpoints

![Interface overview](docs/screenshots/interface-views.webp)

---

## Constraints

Constraints are how you tell Rotera what you know about your scene. The solver uses them to compute everything else.

### Coordinate Locking

Lock any combination of X, Y, Z coordinates on a World Point.

**Examples:**
- Lock Y=0 for points on the floor
- Lock X=0, Y=0, Z=0 for your origin point
- Lock Z=2.4 for ceiling points (if ceiling is 2.4m high)

![Coordinate locking panel](docs/screenshots/constraint-coordinate.webp)

### Distance Constraints

Set the exact distance between two World Points.

**Examples:**
- "These two corners are 5 meters apart"
- "This doorway is 0.9m wide"

![Distance constraint between points](docs/screenshots/constraint-distance.webp)

### Axis Alignment

Constrain a Line to be parallel to a world axis.

| Direction | Meaning |
|-----------|---------|
| **X** | Horizontal, left-right |
| **Y** | Vertical, up-down |
| **Z** | Horizontal, front-back |
| **XY plane** | Line lies flat in vertical wall |
| **XZ plane** | Line lies flat on ground |
| **YZ plane** | Line lies flat in side wall |

**Examples:**
- Vertical edges of buildings → Y axis
- Floor edges → XZ plane
- Wall edges → X or Z axis

![Axis alignment options](docs/screenshots/constraint-axis.webp)

### Coplanar Points

Force multiple points to lie on the same plane.

**Examples:**
- All corners of a floor are coplanar
- Window frame corners share a plane
- Tabletop points are coplanar

![Coplanar constraint on floor points](docs/screenshots/constraint-coplanar.webp)

### Other Constraints

Rotera also supports:
- **Parallel lines** — Two lines must be parallel
- **Perpendicular lines** — Two lines must be at 90°
- **Angle constraints** — Set specific angles between lines
- **Equal distances** — Two distances must match

---

## Typical Workflow

### 1. Load Your Photos

Drag photos into Rotera or use the Add Image button. Each photo becomes a Viewpoint.

### 2. Mark Key Points

Click on identifiable features—corners, edges, distinctive marks. Each click creates a World Point and an Image Point.

### 3. Connect Across Photos

If the same feature appears in multiple photos, connect them to the same World Point. This is how Rotera links cameras together.

### 4. Add What You Know

Add constraints based on real-world knowledge:
- "This corner is my origin (0,0,0)"
- "This wall is 4 meters long"
- "These edges are vertical"

### 5. Optimize

Click Optimize. Rotera computes:
- Camera positions and orientations
- Focal lengths (if not locked)
- 3D positions of all World Points

### 6. Export to Blender

Export your project as a `.rotera` file and import it into Blender using the addon. You get:
- Calibrated cameras with background images
- 3D geometry from your World Points and Lines
- Ready for camera projection and 3D modeling

![Blender with imported Rotera project](docs/screenshots/blender-export.webp)

---

## Tips

- **Start with constraints you're confident about** — Lock your origin first, then add known distances
- **Vertical lines are powerful** — Marking vertical edges gives the solver strong information
- **More photos = better accuracy** — Shared points across multiple views improve the solve
- **Check residuals** — High residuals indicate conflicting constraints or misplaced points

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| **Ctrl + drag** | Pan view |
| **Scroll** | Zoom |
| **Delete** | Delete selected |
| **Escape** | Deselect |
| **W** | World point tool |
| **L** | Line tool |
| **C** | Circle tool |
| **R** | Rectangle tool |
| **G** | Edge tool |
| **O** | Loop tool |
| **E** | Corner tool |
| **V** | Edge along an axis |
| **D** | Orient tool |
| **P** | Coplanar tool, with four or more points selected |
| **+** / **-** / **0** | Zoom in, zoom out, fit the image |

---

## Getting Help

- **Example projects** — Import examples from the project browser to see working setups
- **GitHub** — Report issues at [github.com/mfagerlund/Rotera](https://github.com/mfagerlund/Rotera)

Happy reconstructing!
