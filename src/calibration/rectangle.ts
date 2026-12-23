/**
 * A rectangle of known size, such as a sheet of paper: a macro that adds four corner points, the four edges with
 * their lengths, and the constraints that keep them a flat rectangle. entities/rectangle recognises
 * them as one rectangle again.
 */
import { CoplanarPointsConstraint } from '../entities/constraints/coplanar-points-constraint'
import { ParallelLinesConstraint } from '../entities/constraints/parallel-lines-constraint'
import { PerpendicularLinesConstraint } from '../entities/constraints/perpendicular-lines-constraint'
import { Line } from '../entities/line'
import type { Project, WorldUnit } from '../entities/project'
import { Rectangle } from '../entities/rectangle'
import type { Viewpoint } from '../entities/viewpoint'
import { WorldPoint } from '../entities/world-point'
import { round6 } from '../utils/round6'
import { markPoint, type PlacementMode } from './apply-marker'
import type { MarkerCorners } from './detect-markers'
import { UNIT_SCALE } from './marker-registry'
import { isWorldPlaced } from './world-anchor'

export interface RectangleSize {
  width: number
  height: number
}

/** Common sheets and cards, in metres. */
export const RECTANGLE_PRESETS = {
  'A4 portrait': { width: 0.21, height: 0.297 },
  'A4 landscape': { width: 0.297, height: 0.21 },
  'A3 portrait': { width: 0.297, height: 0.42 },
  'A3 landscape': { width: 0.42, height: 0.297 },
  'US Letter portrait': { width: 0.2159, height: 0.2794 },
  'US Letter landscape': { width: 0.2794, height: 0.2159 },
  'Credit card (ID-1)': { width: 0.0856, height: 0.05398 },
} as const satisfies Record<string, RectangleSize>

export type RectanglePreset = keyof typeof RECTANGLE_PRESETS

export const RECTANGLE_CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'] as const

/** The size of a preset in the project's world unit. */
export function presetSize(preset: RectanglePreset, unit: WorldUnit): RectangleSize {
  const { width, height } = RECTANGLE_PRESETS[preset]
  return { width: round6(width * UNIT_SCALE[unit]), height: round6(height * UNIT_SCALE[unit]) }
}

/**
 * Four clicks around a rectangle, the first on its top left corner, as TL, TR, BR, BL whichever way round they
 * went. Null when they are not the outline of a rectangle in perspective, which is always convex.
 */
export function orderCorners(clicks: MarkerCorners): MarkerCorners | null {
  const turns = clicks.map((b, i) => {
    const a = clicks[(i + 3) % 4]
    const c = clicks[(i + 1) % 4]
    return (b.u - a.u) * (c.v - b.v) - (b.v - a.v) * (c.u - b.u)
  })
  if (turns.every(turn => turn > 0)) return clicks
  const [first, second, third, fourth] = clicks
  return turns.every(turn => turn < 0) ? [first, fourth, third, second] : null
}

function uniqueName(project: Project): string {
  const taken = new Set(Array.from(project.worldPoints, point => point.name))
  let n = 1
  while (RECTANGLE_CORNER_LABELS.some(label => taken.has(`Rect${n}_${label}`))) n++
  return `Rect${n}`
}

/** The corners TL, TR, BR, BL with the bottom left one at the origin, the width along X and the height up or back. */
function anchoredCorners({ width, height }: RectangleSize, placement: PlacementMode): [number, number, number][] {
  const top: [number, number] = placement === 'wall' ? [height, 0] : [0, -height]
  return [[0, ...top], [width, ...top], [width, 0, 0], [0, 0, 0]]
}

/**
 * Adds a rectangle whose corners are marked at `corners` (TL, TR, BR, BL) in an image, with its size in the
 * project's world unit. In a project that nothing holds in place yet it becomes the world anchor: its corners are
 * locked where `placement` says. Otherwise the solver places it, and `placement` does not apply.
 */
export function createRectangle(
  project: Project, viewpoint: Viewpoint, corners: MarkerCorners, size: RectangleSize, placement: PlacementMode
): WorldPoint[] {
  const positions = isWorldPlaced(project) ? null : anchoredCorners(size, placement)
  const name = uniqueName(project)
  const points = RECTANGLE_CORNER_LABELS.map((label, i) => {
    const point = WorldPoint.create(`${name}_${label}`, { lockedXyz: positions?.[i] ?? [null, null, null] })
    project.addWorldPoint(point)
    markPoint(project, viewpoint, point, corners[i])
    return point
  })
  const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map((side, i) => {
    const line = Line.create(`${name}_${side}`, points[i], points[(i + 1) % 4], {
      targetLength: i % 2 === 0 ? size.width : size.height,
    })
    project.addLine(line)
    return line
  })
  project.addConstraint(CoplanarPointsConstraint.create(`${name} flat`, points))
  project.addConstraint(ParallelLinesConstraint.create(`${name} top and bottom`, top, bottom))
  project.addConstraint(ParallelLinesConstraint.create(`${name} left and right`, left, right))
  project.addConstraint(PerpendicularLinesConstraint.create(Rectangle.rightAngleName(name), top, left))
  return points
}
