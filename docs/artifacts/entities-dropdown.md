# Entities dropdown in the top toolbar

![Open dropdown](entities-dropdown.png)

"Entities" sits next to File. Each row opens the same window as the bottom bar, and the counts update live.

| Row | Detail shown |
|---|---|
| World Points | locked, fully constrained (locked or inferred, so it includes the locked ones) |
| Image Points | number of images |
| Lines | with direction, with length |
| Vanishing Lines | per axis; opens the Vanishing Point Quality window, disabled in a project without images |
| Coplanar Constraints, Constraints | none |

- **One list of counts:** `getEntitySummaries` in `entity-summaries.ts` feeds both the menu and the bottom bar,
  which looks the same as before.
- **Fully constrained:** opening the menu refreshes the inferred coordinates, because editing a line does not.
- **Popup state:** the Vanishing Point Quality window is now one of the entity popups, and the popup key type
  exists once instead of being copied into three files. The unused `usePanelVisibility.ts` is removed.
- **Planes:** no row, since the app does not show planes to the user.
- **Markers:** no row, since `main` has no ArucoMarker entity. Adding it takes one row in `getEntitySummaries`
  and one popup key in `useMainLayoutState.ts`.

Verified: `check.sh` passes, 5 new tests, duplication 2.04 % of lines (unchanged). In headless Chromium every
row opened its window on two example projects, and the counts matched the bottom bar.
