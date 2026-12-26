# Changelog

## Unreleased

### Added
- How-to films of Rotera, recorded headless from scripts: "What is Rotera?" and "Your first project".
  `npm run films` checks, records and composes them, with captions and a voice (`docs/films.md`).
- The corner tool (E) finds a corner from a rough double click near it, by looking for the two edges that meet there.
  **Find corner at point** does the same for a point already placed. It says so when there is no clear corner.
- Every kind of entity works the same way: it lights up under the pointer, a click selects it in the photo and in its
  list, and the list renames and deletes it. New for markers and circles is hover and click in the photo. New for
  constraints and image points is selecting them in their list.
- Rectangles have a list, and are selected, renamed, resized and deleted as a unit.
- Ctrl and Shift select several rows in every list, and pointing at a row highlights the entity in the photo.
- Edges can be selected, listed and deleted like points and lines. Click an edge in the photo (it lights up under the
  pointer), or open the Edges list from the bottom bar or the Entities menu to select, rename, edit or delete it. The
  Delete key removes the selected ones. The list holds every kind: clicks along a line (G), the two strokes of a
  corner (E) and edges along an axis (V).

### Changed
- Vanishing lines are now edges along an axis. The V tool draws them as before, and they are in the Edges list, where
  they can be renamed and given another axis. The list opens with the V tool and shows above the edges how well they
  agree on each vanishing point.
- The project format is now version 6. `scripts/convert-project-format.ts` converts older files.

### Fixed
- The world view zooms out far enough for models measured in millimetres, by wheel and with Zoom All. It used to stop at
  10 pixels per unit, so a model wider than about 100 units did not fit.
- A deleted entity is no longer counted as selected in the bottom bar.
- Clicking a point or line that lies on an edge along an axis no longer drags the edge along.
- The Entities and File menus no longer run past the right edge of a window 1280 pixels wide.
- The bottom bar fits a window 1280 pixels wide, and the page can no longer slide sideways.
- The question asked before deleting with the Delete key is no longer drawn twice on top of itself.
- The edge tools (E and G) place their marks as precisely as points: with Shift held or tapped, the mark lands where the
  magnifier shows it. Before, a G click landed under the mouse pointer instead, up to 78 image pixels away, and an E
  stroke ended there.
- Zoomed in, a short stroke along an edge no longer loses its second click, and moving the view with Ctrl between the two
  ends of an E stroke no longer ends the stroke.
- The magnifier follows the zoom of the photo. It used to stay at three times, so zoomed in it showed less detail than
  the photo around it.
- Optimize All in the project browser saves each solved project, so the folder RMS (avg, min-max) and the
  cards still show the results after a reload. Before, the results lived only until the page was reloaded.
- The pictures in the About window are no longer loaded again each time the main window updates.
- A marker or rectangle that nothing has placed yet no longer decides the first camera when circles can: the two could
  disagree about where the scene is, and the solve ended in a wrong place.
- A marker added to a project that already has a placed origin, but no marker, no longer locks its corners to that
  same origin.
- Moving a click a few pixels could make Optimize fail with "Solver invariant violated: ... is observed by camera ...
  but solved at depth ...". Locked points clicked in one image only now take part in the first solver stage, where they
  hold the scale; without them the scene could shrink until they lay behind their camera. A solution with a point
  behind a camera that sees it is also no longer chosen while another attempt gives a possible one.
- An image placed after the first ones could land anywhere, because its points were free while it was fitted. It is
  now fitted against everything already known: placed cameras, lines and constraints. Every side and both tilts of
  the scene are tried.
- Optimizing the same project twice could give two different results. Attempts that end equally well are now ranked
  the same way every time, a solve no longer starts from the focal lengths of the previous one, and saving keeps all
  decimals of a solution.
- The solver takes curved steps and longer ones, so solves that used to stop at the iteration limit converge.
- Two images that share seven or more points are now placed correctly from those points alone. The 7-point estimate was
  computed from a wrong equation, and a camera moved straight sideways, up or forward was refused with "Failed
  to find valid non-degenerate decomposition".
- The first two images are placed by the camera pair that fits their shared points best. The solver used to take the
  first pair that fitted loosely, and always guessed the same focal length. One click more or less could then end in a
  wrong solution. It now tries four focal lengths and starts from the two that fit best.
- Images that share fewer than seven points no longer stop Optimize with an error when lines, locked points or other
  constraints are enough to place them. When no image can be placed, the message says what to add.
- Images that nothing but lines and constraints can place are now tried from up to 16 random starting guesses. Every
  attempt used to make the same guess, and a wrong solution was then final.
- When no start fits two images, the solver now tries up to 60 starts moved far from the first camera pairs. All the
  near ones could end in the same wrong solution.
- A starting camera pair keeps the focal length that fits its shared points. A far vanishing point could replace it
  with a poor one.
- Vanishing points give the line of an axis but not its positive end. The starting camera pair could put the scene
  upside down against its locked points. It now takes the directions that agree with the known coordinates.
- A point on a line that is clicked in one image only no longer stops the first solver stage.
- Optimize no longer starts from places inferred before the last change, and two solves running at the same time no
  longer change each other's result.
- A point whose clicks fit best infinitely far away no longer keeps the solver running until the iteration limit. The
  solver stops once 50 iterations together lower the cost by less than a thousandth.
- A good final solution was sometimes thrown away for the one of the first solver stage.
- Projects with camera pairs, such as the spray can, solve faster once clicks are moved or a line is added (spray can:
  6-67 s to 2-10 s side by side on a busy machine), with the same results. The solver stops trying starts once two
  agree on a good solution, skips duplicate ones, and lets known points rather than one axis line place the scene.
- The spray can example solves about 7 times faster (31.4 s to 4.6 s side by side on a busy machine), with the same
  result. A marker on the wrong one of its two tilts is now found after a short solve instead of after full ones that
  ran out of iterations, and placing circles and factoring the equations cost less.
- The magnifier no longer stays on the image after the pointer has left it.
- "Image may be cropped" was ticked for every added image. It is now ticked only when the size does not match the frame
  in EXIF or is not a shape a camera produces.
- Changes made to a line in the Lines manager were dropped when you clicked Update.
- With many markers the detection dialog grew taller than the window and its button was out of reach. It scrolls now,
  as does the calibration sheet dialog.
- Markers that are out of focus are found: detection also reads the image at half and quarter size and refines the
  corners back up to the full image. On three phone photos with background blur it went from 0 to 28 markers.
- A marker seen in one photo could be solved with the wrong one of its two possible tilts, centimeters out of the
  table. After the full solve each free marker is tried in its other tilt, which is kept when it meets the photos better.
- Solves with circles or with an anchored marker seen in a single photo: the scene is turned as well as moved and
  scaled onto the locked points, a line whose open end has some locked coordinates keeps them, and a start whose
  full solve diverged no longer wins over one that converged.
- Solves with circles take about half the time.
- One photo of circles alone could put a circle of known diameter at the origin although another circle on its axis
  held the locked point. The circle with the most clicks among them now places the camera.
- One photo with both markers and circles: the circles were placed before the focal length was solved, and the solve
  ended tens of pixels off. The camera is now settled on the markers and locked points first. A circle that shows only a
  short arc starts on the axis of the better-clicked circles on its line, and a circle whose axis direction is already
  known starts with that direction instead of the two its outline allows.
- The 20 cm calibration sheet no longer runs 5 mm off the right edge of the A4 page, which cut the square.
- Optimizing a project that was already solved could fail with "Solver invariant violated" and leave a collapsed
  scene, for example after declaring a line between two locked points as Z-aligned. Each solve started from the
  principal points of the previous one; they now start at the image centers. A locked point clicked in one image
  only is also placed at its lock instead of along its lines, and falling back to the first solver stage restores
  the principal points too.
- Marker detection failed on rotera.xyz ("AR is undefined"): the production build lost js-aruco2's exports,
  which the library publishes through top-level `this`. `vite.config.ts` rewrites them to `exports`.
- A camera placed from a flat marker could start tilted the wrong way and stay there. The initial pose now tries both
  tilts and keeps the one with the lower error.

### Added
- Rectangle tool (R): click the four corners of an A4, A3 or US Letter sheet, a credit card or a rectangle of your own
  size. One photo of an A4 sheet gives focal length, camera and scale. Beside a marker, circles or another rectangle
  the solver places the sheet at any angle (`docs/artifacts/rect-report.md`).
- Edge tool (G): drag or click along the visible part of a line whose ends are hidden or outside the image. The stroke
  snaps to the edge in the photo, the solved line is drawn across the whole image, and the Lines list shows the clicks
  per image. Two walls that meet in a hidden floor corner get their lengths this way
  (`docs/artifacts/edge-click-report.md`).
- Example project "Spray Can With Markers": three phone photos, 14 markers and three circles
  (`docs/artifacts/candemo-report.md`).
- Marker detection reads OpenCV's DICT_5X5_100 (IDs 0 to 99) as well as the original ArUco dictionary, and a size typed
  for one marker that is not from a Rotera sheet is filled in for the others in the image.
- The size of an ArUco marker is optional. A marker without one is still a rigid square, and the solver finds its edge.
  The scale then comes from a known length, a locked point, a circle of known diameter or a marker with a size; without
  any, the first marker's edge counts as 1 unit and the Markers list, the solve checks and the solve result say so.
- Calibration sheets print the edge length of the black square and "Print at 100 % (not fit to page)".
- Circles: the tool behind key C and the Circle button marks a round outline with clicks along it. A circle has a
  center point, an axis (solved, a coordinate axis or a line) and a diameter that can be measured, solved or shared with
  another circle; two circles on the ends of one line are a cylinder. The solver places cameras from circles, takes the
  scale from a measured diameter and draws the solved outline over the image. Circles have a list in the Entities menu
  and a section in the solve results with the pixel error of each.
  Project format 5.
- A Markers button in the tool toolbar detects ArUco markers in the current image.
- The About window shows real screenshots in place of the grey placeholders. `npm run docs:screenshots` makes
  them from the bundled examples (`scripts/docs-screenshots.ts`) and saves them in `public/docs/screenshots/`.
- The solve results list the remaining constraints (distance, angle, parallel, perpendicular and so on) with the
  RMS of each, under "Other Constraints".
- ArUco markers are entities (`ArucoMarker`): printed number, size and four corner points by reference.
  Project format 3 stores them; `scripts/convert-project-format.ts` turns points named `Marker_<id>_TL`...
  into a marker.
- Marker detection handles several markers per image and asks for each one whether it is a marker the
  project already has or a new one. A marker is one fixed placement; a moved print is a new marker.
- Markers list (Entities menu and bottom bar): select, rename, delete, and detect a marker again in all its
  images with sub-pixel corners. The image view outlines each marker with its number, highlighted when selected,
  and thumbnails get a badge.
- A warning when an added image looks cropped: its size does not match the full frame in the EXIF data, or its
  shape is not one a camera produces. The image gets a crop icon on its thumbnail, and a solve below Excellent
  names the cropped images as a possible reason. Unticking "Image may be cropped" in Edit image
  hides the icon and the solve reason.
- "Corner" tool (E) in the image view: stroke two edges and the image point goes where the fitted edges
  intersect, for corners that are rounded or hidden. Works for a new point and for the selected one. The two
  edges are saved with the image point, so it can be snapped again; moving the point by hand drops them.
- "Entities" menu in the top toolbar: the number of world points (with locked and fully constrained), image
  points, lines, vanishing lines and constraints. Each row opens the same list as the bottom bar; vanishing
  lines open the Vanishing Point Quality window.
- When the final RMS is 0.5 px or more, the solver names the clicks that do not fit the rest of the project
  (`optimize-project/suspect-clicks.ts`). They appear under Outliers and get the red mark; the solution
  still uses every click.
- `docs/artifacts/perf-quality-report.md`: solver RMS and time per project before and after this work.
- `docs/artifacts/bisect-report.md`: the 41 imported projects before and after the right-handed camera.
  Three have the up axis locked with the wrong sign and need a data correction; the solver is unchanged.
- docstore client as a git submodule at `src/docstore` (type-only TS imported with `.ts`
  extensions; its own node:test suite is excluded from jest, lint and jscpd).
- Privacy policy and terms pages (`public/privacy.html`, `public/terms.html`), linked from the
  Google sign-in consent screen.
- Optional "Sign in with Google" in the project browser toolbar. Signed in, projects live in your
  docstore account (app `rotera`, kind `rotera.project`) and follow you between browsers; a
  "Copy N projects from this device to my account" button moves the signed-out work up.

### Changed
- A project has one world unit (mm, cm, m, in or ft; default m), chosen in the status bar and shown next to lengths
  and coordinates. Changing it relabels the numbers and does not rescale them. It replaces the unused
  `measurementUnits` and the unit of each marker. Project format 4; `scripts/convert-project-format.ts` takes the unit
  from the markers, else m.
- The size of an ArUco marker is the measured edge of its black square, typed in the detection dialog or later in the
  Markers list. One click fills in the size of a Rotera sheet printed at 100 %; nothing is filled in by itself. Any ArUco number is accepted, not only the four sheets Rotera prints.
- The solver moves an ArUco marker as one rigid square (position and rotation) instead of four
  free corners. A marker of known size is enough to set the scale of a project.
- Detected marker corners are sub-pixel (lines fitted to the marker sides), and detecting again in an
  image moves the marker's image points instead of adding new ones.
- The chain rule through the camera pose, the equal-angles and equal-distances gradients and the Jacobian of the
  camera position refinement are generated by gradient-script (`rotated-dot.gs`, `angle.gs`, `line-length.gs`,
  `pinhole-axis.gs`). Still hand-written: the vanishing line, and the constant slopes
  of the point and focal length regularization.
- Hosted on the Hetzner VPS behind Caddy instead of GitHub Pages: pushes to main build and rsync
  `dist/` to `/var/www/rotera`. The docstore is reached as `https://api.rotera.xyz`, so Google
  sign-in shows rotera.xyz.
- The solver factors the normal equations with one dense Cholesky (`analytical/damped-cholesky.ts`).
  The sparse matrix, conjugate gradient and solver-switch code is gone. Each row is factored from its first
  nonzero column, which skips most of the work on point rows.
- Reprojection residuals have analytic gradients for focal length and principal point (were finite
  differences), generated by gradient-script from `reprojection-{u,v}-dcam.gs`, and transform
  each point once per evaluation. The unused numerical gradient wrapper is gone.
- The final solve ends by freeing the intrinsics of cameras that were held (vanishing lines, single
  axis) and dropping the single-axis regularization. Candidate probes skip this step.
- Candidate testing stops trying new seeds when two starts reach the same residual, not at the first
  one below 10. `Minimal 2 Image 1 Axis` is green for 20 of 20 seed sets (was 11).
- With more than 24 candidates, the first pass stops once a whole start group is probed and holds a green one.
- Each solve phase sets its own random seed again, so solves running at the same time do not change each other.
- No sign-in wall: signed out, the whole app works on projects stored in this browser
  (`services/storage/local-client.ts`, an in-browser docstore behind the same workspace).
- The email/password form is gone; Google is the only sign-in.
- `src/docstore` pinned to e3f02c7 (app mode: `new DocstoreClient({ url, app: "rotera" })`, no
  fixed project slug).
- The camera model is right-handed, OpenCV style (x right, y down, z forward): `v = cy + fy·Y/Z`.
  One projection (`projectPointToPixel`) and one inverse (`pixelToCameraRay`) in
  `optimization/analytical/project-point-plain.ts`; `utils/projection.ts` wraps them for viewpoints.
  The old left-handed camera let the solver mirror the least-pinned world axis.
- Vanishing-line residual is `1 - dot²` (sign-invariant).
- `optimizeProject` throws when a solution breaks a signed lock, puts a point behind a camera
  or returns a non-unit quaternion (`optimize-project/invariants.ts`).
- Candidate testing probes every sign sibling (inference branch, alignment) of a start before it
  accepts a good-enough result, so the sign is chosen on full cost instead of by queue order.
- Project format 2: a stored solution belongs to the right-handed camera. The app opens the current format
  only and says so for older files. `npx tsx scripts/convert-project-format.ts [--dry-run] <file or folder>`
  rewrites older projects in place; for a project in the account, `docstore cat <path>` it to a file,
  convert, and `docstore put <path> --file <file>`. The script rewrites stored poses and optimized
  points; coordinate locks change only when signed locks on all three axes form a left-handed frame.
  The examples and test fixtures are converted.

### Removed
- "Make points lie on circle", which the solver ignored, and the old Circle tool, which did nothing.
- `ProjectionConstraint`: the solver never used it, the app never created one, and image points do its job.
  No example, fixture or stored project contains one.
- The load-time migration of old line directions (`entities/migrations`), now part of the converter.
- Unused functions of `store/project-store.ts` and leftover debug files in the root.
- Handedness patches: `isZReflected`, `checkHandedness`, `applyAxisFlips`, the post-solve handedness
  phase, `forceRightHanded`, `rightHandedBonus`, the sign-preservation provider, the WorldView LH/RH badge.
- Thirteen unused generated gradient files (quat-rotate, world-to-camera, perspective, distortion,
  coplanar, collinear, fixed-point); several were wrong.

### Fixed
- The C and P keys shown on the Circle and Coplanar buttons work. P needs four selected points, like its button.
  Tool keys no longer react to Ctrl, Cmd or Alt combinations such as Ctrl+C.
- The photo stays fitted and centred when the image view changes size, for example by dragging the sidebar edge. A zoom or
  pan of your own is kept, also when the browser window is resized.
- The About window named keys that do nothing: Space to pan and S to optimize. It now lists Ctrl + drag and the
  tool keys.
- The +X, +Y and +Z arrows in the image view point along the positive axis also when its vanishing point lies
  behind the camera. They used to point the opposite way there.
- Parallel and perpendicular line constraints take part in the solve; they used to be ignored without a warning.
  Residuals are 100 times the sine (parallel) or cosine (perpendicular) of the angle between the lines.
- The first solve stages leave out fixed-point, equal-distance, equal-angle, parallel and perpendicular constraints
  whose points are not in that stage. One such constraint used to make the whole stage fail without a message.
- Opening the solve panel on a solved project shows the stored result again.
- Deleting a line, point, image or constraint removes every reference to it. A line deleted with a
  parallel or perpendicular constraint used to make every later save fail; an image point deleted from
  the panel stayed on its image and world point.
- Copying device projects to the account deletes the device copy only once the server has the project.
- Closing or hiding the tab saves pending edits, and a failed save is tried again.
- Signed-out project cards show their own counts instead of sharing one cache entry.
- Blender export and the Blender add-on use one mapping: the lens-shift sign and the focal length of
  portrait images were wrong. `scripts/check-blender.ts` checks both in headless Blender.
- Projects solved before the right-handed camera no longer open mirrored (format 2).
- Saving offline, or through a failed request, no longer opens a conflict between two of your own
  saves, and an older queued save can no longer come back over a newer one (docstore e3f02c7).
- Signing out sends what is waiting first. If something cannot be sent it asks before losing it;
  it used to be dropped silently.
- The save status leaves "Offline, N pending" once the queued save has been sent.
- Collinear, coincident-point and angle gradients: the generator had dropped parentheses
  (`-(a - b)` emitted as `-a - b`), so Lines with coincident points had a wrong Jacobian and
  converged slowly or stalled. `gradient-verification.test.ts` now checks every gradient the
  solver uses against finite differences.
- A camera with vanishing lines that was initialised by late PnP kept the default focal length
  (intrinsics were frozen for every VL camera); only VP-initialised cameras keep theirs now.
- The solver no longer gives up with "Damping adjustment failed" far from an optimum: damping rises
  until a step lowers the cost, instead of for ten tries.
- Candidate testing stops early only when the probe also has an RMS reprojection error under 0.5 px;
  a small project could pass the residual limit with a poor start. Projects that cannot reach
  0.5 px take a few seconds longer, because every init strategy is now tried on them.
- A camera marked as possibly cropped is first solved with its principal point at the image center,
  then with it free; freed from the start it could run far outside the image and stay there.

### Tests
- `format-2.test.ts`: every shipped example opens with its solution on its image points, and the
  converter handles each kind of old solution.
- `right-handed-box.test.ts`: a synthetic +Y-up box, two cameras, exact image points and VLs,
  solved with O/X/Y/Z, O/X/Z and O/X/Y locked and with the camera order reversed; +Y up, every
  signed lock held, focal within 1 %, reprojection under 0.5 px. Plus a pixel -> ray -> pixel
  round trip.
- The calibration regression tests assert every lock is held after the solve.
- Regression fixtures `Minimal 2 Image 2 Axis.rotera` and `Tower 1, 1 Img.rotera`, and a unit test
  for the damping loop.
- `scripts/optimize-report.ts` optimizes every project in an export and prints a quality table;
  results for the 41 imported projects are in `docs/artifacts/optimize-report.md`.
