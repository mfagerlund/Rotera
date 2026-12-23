# Entity Architecture - DO NOT MODIFY

**Last Updated:** 2026-02-06

## CRITICAL: These entities are STABLE and LOCKED

**DO NOT modify these entity files unless explicitly requested by the user.**

The entity layer has been completely refactored and stabilized. Any changes to entities must be carefully considered and approved.

## Locked Entity Files

- `WorldPoint.ts` - Stable ✓ (includes coordinate inference system)
- `Line.ts` - Stable ✓
- `Viewpoint.ts` - Stable ✓
- `ImagePoint.ts` - Stable ✓
- `Project.ts` - Stable ✓ (includes automatic inference propagation)
- `Serialization.ts` - Stable ✓
- `ArucoMarker.ts` - printed number, measured size and four corner points
- `Circle.ts` - center point, axis and size, with the clicks along its outline
- `curve-click/` - `CurveClick` and `CurveClicks`, the clicks along a `Circle` or a `Line`
- `edge/` - `Edge`, an edge marked in one image. Holds no data: a selectable view of a `Line`'s clicks, an
  `ImagePoint`'s `cornerEdges` or an `AxisStroke` (drawn along a world axis, held in `Viewpoint.axisStrokes`)

## Recent Addition: Coordinate Inference System

**Implemented: Phase 0 of Vanishing Points Specification**

WorldPoint now includes an implicit coordinate inference system that automatically propagates coordinate constraints through geometric relationships:

### New Fields
- `inferredXyz: [number | null, number | null, number | null]` - Auto-computed from constraints
- Priority: `lockedXyz` > `inferredXyz` > `optimizedXyz`

### New Methods
- `getEffectiveXyz()` - Returns merged locked + inferred coordinates
- `isFullyConstrained()` - True if all 3 axes are known (locked or inferred)
- `getConstraintStatus()` - Returns 'locked' | 'inferred' | 'partial' | 'free'

### Inference Rules
Lines propagate coordinates based on direction:
- **Vertical** (Y-axis): preserves X and Z
- **Horizontal** (XZ plane): preserves Y
- **X-aligned**: preserves Y and Z
- **Z-aligned**: preserves X and Y

### Automatic Propagation
Project automatically runs `propagateInferences()` when:
- Point coordinates are locked/unlocked
- Lines are added/removed/modified
- Runs via MobX reaction with 100ms debounce

### UI Indicators
**Status Colors:**
- 🟢 **Dark Green (#2E7D32)**: Fully constrained (locked or inferred)
- 🟠 **Orange (#FF9800)**: Partially constrained
- 🔴 **Red (#D32F2F)**: Free (no constraints)

**Visualization:**
- WorldView: Points colored by status
- ImageViewer: Small colored dot in center of each point
- WorldPointEditor: Status badge + inferred coordinates display

## World Unit

`Project.worldUnit` (mm, cm, m, in, ft; default m) names the unit of every coordinate, length and marker size in the
project. It is a label: no number changes when it does, and the solver never reads it.

## ArUco Markers

`ArucoMarker` holds its four corner `WorldPoint`s by reference (TL, TR, BR, BL). The owner asked for it, replacing
the `Marker_<id>_TL` naming convention.

- **One marker is one fixed placement relative to the subject.** Every viewpoint that shows it shows that
  placement. The same print moved elsewhere is another `ArucoMarker` with the same `markerId`, so never use
  `markerId` as a key.
- `viewpoints` is computed: the images in which all four corners are marked. Nothing is stored twice.
- `isAnchored`: the corners are locked and the marker sets the world frame. Otherwise the solver gives the marker
  one pose, and the corners follow from the pose and the edge.
- `size` is the measured edge of the black square, in `project.worldUnit`, or null when nobody measured it: the solver then
  finds the edge. `setSize` changes it later: locked corners move with it around BR, the corner nearest the origin. An
  anchored marker without a size has its corners locked at a provisional edge (1 unit, or what the last solve found).
- Any printed number is accepted; `calibration/marker-registry.ts` only knows the size of the sheets Rotera prints.
- Deleting a corner point removes the marker from the project. `deleteArucoMarker` in `useDomainOperations`
  deletes the marker with its corners.

## Circles

`Circle` holds its `center` (`WorldPoint`), the direction of its axis (`normalAlong`: a coordinate axis, a `Line`, or
null when it is solved) and its size (`knownRadius`, or `sameRadiusAs` another circle).

- **A cylinder is two circles** whose centers are the ends of one line, with `normalAlong` that line and the second
  `sameRadiusAs` the first. There is no cylinder entity.
- `radiusOwner` is the circle whose size counts; set a shared size there.
- `optimizedNormal` and `optimizedRadius` are the solver's results; the center's are in the `WorldPoint`.
- Deleting the center point deletes the circle. `deleteCircle` in `useDomainOperations` deletes a center nothing else uses.

## Clicks along a curve

`CurveClick` is an image click somewhere on a `Circle` or a `Line`, not on a known point. Its place along the curve is a
free parameter that only exists inside the solver. Both curves hold theirs in `clicks` (`CurveClicks`). A line with clicks
is an edge: its two ends may be hidden points without image points. There is no edge entity.

## Key Architecture Rules

1. **Object References Only** - Entities reference other entities via objects, NEVER IDs at runtime
2. **No IDs on Entities** - IDs exist ONLY in DTOs during serialization
3. **Direct Field Access** - Access entity fields directly (no getter wrappers)
4. **Sets for Collections** - Entities use `Set<T>` for collections
5. **Global Project** - `project` is a global variable with direct access

See `CLAUDE.md` in project root for complete architectural rules.

## MobX Integration

All entities are MobX observables. Changes are automatically tracked.

**When adding new properties:**
1. Add to `makeObservable()` call in constructor
2. Mark as `observable` for data, `action` for mutations
3. React components wrapped with `observer()` will auto-update

**Example:**
```typescript
class Line {
  constructor() {
    makeObservable(this, {
      name: observable,           // auto-tracked
      color: observable,          // auto-tracked
      setColor: action,           // mutation method
    })
  }
}
```

## If You Need to Change Entities

1. **STOP** - Ask the user first
2. Explain why the change is needed
3. Wait for explicit approval
4. Document the change in this file
