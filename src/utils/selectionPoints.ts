import type { Line } from '../entities/line'
import type { WorldPoint } from '../entities/world-point'

/** A coplanar constraint says nothing about fewer points than this */
export const MIN_COPLANAR_POINTS = 4

/** The selected points and the endpoints of the selected lines, each point once */
export function getSelectionPoints(points: WorldPoint[], lines: Line[]): WorldPoint[] {
  return Array.from(new Set([...points, ...lines.flatMap(line => [line.pointA, line.pointB])]))
}
