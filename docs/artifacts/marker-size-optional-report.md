# Marker size optional, second implementation: report

Two jobs built this feature at the same time. `rotera-nosize` reached main first (aebabd5), so this branch now holds
main's version plus two solver fixes. The other version is kept in the history at 1e60394.

## Fixed here, both also hit markers with a size

- **Alignment to locked points** left the turn about the line through two locked points open, so a scene could end up
  turned. It now uses all locked points. Test: `align-to-locked-points.test.ts`.
- **Placing a late camera (PnP)** solved the points along with the camera, so points nothing else held moved to fit one photo.
  They are now held. Test: "places the camera by points that are not locked, without moving them" in `pnp.test.ts`.

Both tests fail on main at aebabd5. With the fixes: 517 passed, 2 skipped; duplication 1.99 % of lines.

## Only in 1e60394

- Markers of unknown size share one edge unless the user says otherwise ("Same size as" in the Markers list).
  On main each has its own edge.
- A length given after a solve rescales the solved scene; main needs a new solve.
- The status bar says "unscaled".
- It needs project format 6; main stays at 5.

The shared edge is the one worth porting, for photos that show several markers from the same print.

## Not square?

An ArUco marker is square by definition, and a printer that scales a page normally scales both directions alike. A stretched
marker model was not added. If a print turns out to be stretched, one extra ratio per print would cover it.
