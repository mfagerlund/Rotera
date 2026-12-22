# Changelog

## Unreleased

### Added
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
- Hosted on the Hetzner VPS behind Caddy instead of GitHub Pages: pushes to main build and rsync
  `dist/` to `/var/www/rotera`. The docstore is reached as `https://api.rotera.xyz`, so Google
  sign-in shows rotera.xyz.
- The solver factors the normal equations with one dense Cholesky (`analytical/damped-cholesky.ts`).
  The sparse matrix, conjugate gradient and solver-switch code is gone. Each row is factored from its first
  nonzero column, which skips most of the work on point rows.
- Reprojection residuals have analytic gradients for focal length and principal point (were finite
  differences) and transform each point once per evaluation. The unused numerical gradient wrapper is gone.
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
- Project format 2: a stored solution belongs to the right-handed camera. The app opens format 2 only
  and says so for older files. `npx tsx scripts/convert-to-format-2.ts [--dry-run] <file or folder>`
  rewrites older projects in place; for a project in the account, `docstore cat <path>` it to a file,
  convert, and `docstore put <path> --file <file>`. The script rewrites stored poses and optimized
  points; coordinate locks change only when signed locks on all three axes form a left-handed frame.
  The examples and test fixtures are converted.

### Removed
- The load-time migration of old line directions (`entities/migrations`), now part of the converter.
- Unused functions of `store/project-store.ts` and leftover debug files in the root.
- Handedness patches: `isZReflected`, `checkHandedness`, `applyAxisFlips`, the post-solve handedness
  phase, `forceRightHanded`, `rightHandedBonus`, the sign-preservation provider, the WorldView LH/RH badge.
- Thirteen unused generated gradient files (quat-rotate, world-to-camera, perspective, distortion,
  coplanar, collinear, fixed-point); several were wrong.

### Fixed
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
