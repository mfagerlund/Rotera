import { useCallback } from 'react'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import { edgesIn, type Edge } from '../../../entities/edge'
import { VanishingLine } from '../../../entities/vanishing-line'
import { Viewpoint } from '../../../entities/viewpoint'
import { ImageCoords, CanvasOffset } from '../types'
import { VisibilitySettings, LockSettings } from '../../../types/visibility'
import { ToolContext } from '../../../types/tool-context'
import { getSnappedCanvasPosition } from '../renderers/coincidentSnap'
import { edgeMarks, edgeOutline } from '../renderers/edgeRenderer'

/**
 * Calculate the perpendicular distance from a point to a line segment.
 * Returns the closest point on the line segment and the distance to it.
 */
function pointToLineSegmentDistance(
  pointX: number,
  pointY: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { closestX: number; closestY: number; distance: number } {
  const A = pointX - x1
  const B = pointY - y1
  const C = x2 - x1
  const D = y2 - y1

  const dot = A * C + B * D
  const lenSq = C * C + D * D

  if (lenSq === 0) {
    // Line segment is actually a point
    const distance = Math.sqrt(A * A + B * B)
    return { closestX: x1, closestY: y1, distance }
  }

  let param = dot / lenSq
  param = Math.max(0, Math.min(1, param))

  const closestX = x1 + param * C
  const closestY = y1 + param * D

  const distance = Math.sqrt(
    Math.pow(pointX - closestX, 2) + Math.pow(pointY - closestY, 2)
  )

  return { closestX, closestY, distance }
}

/** How near the pointer must be to an edge's clicks or strokes, and to the line drawn through them. */
const EDGE_MARK_REACH = 8
const EDGE_OUTLINE_REACH = 10

type CanvasPoint = { x: number; y: number }

function distanceToOutline(x: number, y: number, outline: ReadonlyArray<CanvasPoint | null>): number {
  return outline.reduce((nearest, to, i) => {
    const from = outline[i - 1] ?? to
    if (!from || !to) return nearest
    return Math.min(nearest, pointToLineSegmentDistance(x, y, from.x, from.y, to.x, to.y).distance)
  }, Infinity)
}

export interface UseSelectionManagerParams {
  image: Viewpoint
  worldPoints: Set<WorldPoint>
  lineEntities: Map<string, Line>
  scale: number
  offset: CanvasOffset
  visibility: VisibilitySettings
  locking: LockSettings
  toolContext: ToolContext
}

export interface UseSelectionManagerReturn {
  findNearbyPoint: (canvasX: number, canvasY: number, threshold?: number) => WorldPoint | undefined
  findNearbyLine: (canvasX: number, canvasY: number, threshold?: number) => Line | null
  findNearbyEdge: (canvasX: number, canvasY: number) => Edge | null
  findNearbyVanishingLine: (canvasX: number, canvasY: number, threshold?: number) => VanishingLine | null
  findNearbyVanishingLinePart: (canvasX: number, canvasY: number, endpointThreshold?: number, lineThreshold?: number) => { line: VanishingLine; part: 'p1' | 'p2' | 'whole' } | null
  isEntityTypeInteractive: (entityType: keyof VisibilitySettings) => boolean
}

export function useSelectionManager({
  image,
  worldPoints,
  lineEntities,
  scale,
  offset,
  visibility,
  locking,
  toolContext
}: UseSelectionManagerParams): UseSelectionManagerReturn {

  const isEntityTypeInteractive = useCallback((entityType: keyof VisibilitySettings): boolean => {
    if (toolContext.allowedEntityTypes !== null) {
      if (!toolContext.allowedEntityTypes.has(entityType)) {
        return false
      }
    }

    if (!visibility[entityType]) {
      return false
    }

    const lockKey = entityType as keyof LockSettings
    if (lockKey in locking && locking[lockKey]) {
      return false
    }

    return true
  }, [toolContext, visibility, locking])

  const findNearbyPoint = useCallback((canvasX: number, canvasY: number, threshold: number = 8) => {
    if (!isEntityTypeInteractive('worldPoints')) {
      return undefined
    }

    return Array.from(worldPoints.values()).find(wp => {
      const imagePoint = image.getImagePointsForWorldPoint(wp)[0]
      if (!imagePoint) return false

      const { x: pointCanvasX, y: pointCanvasY } = getSnappedCanvasPosition(wp, imagePoint, image, scale, offset)

      const distance = Math.sqrt(
        Math.pow(pointCanvasX - canvasX, 2) + Math.pow(pointCanvasY - canvasY, 2)
      )

      return distance <= threshold
    })
  }, [isEntityTypeInteractive, image, offset.x, offset.y, scale, worldPoints])

  const findNearbyLine = useCallback((canvasX: number, canvasY: number, threshold: number = 10): Line | null => {
    if (!isEntityTypeInteractive('lines')) {
      return null
    }

    for (const [lineId, lineEntity] of Array.from(lineEntities.entries())) {
      const pointA = lineEntity.pointA
      const pointB = lineEntity.pointB

      const ipA = image.getImagePointsForWorldPoint(pointA)[0]
      const ipB = image.getImagePointsForWorldPoint(pointB)[0]
      if (!ipA || !ipB) continue

      const x1 = ipA.u * scale + offset.x
      const y1 = ipA.v * scale + offset.y
      const x2 = ipB.u * scale + offset.x
      const y2 = ipB.v * scale + offset.y

      const { distance } = pointToLineSegmentDistance(canvasX, canvasY, x1, y1, x2, y2)

      if (distance <= threshold) return lineEntity
    }
    return null
  }, [isEntityTypeInteractive, image, lineEntities, offset.x, offset.y, scale])

  const findNearbyEdge = useCallback((canvasX: number, canvasY: number): Edge | null => {
    const edges = edgesIn(image, lineEntities.values())
      // A tool that picks lines can pick them by their edges; a corner is never what a tool asks for
      .filter(edge => edge.line ? isEntityTypeInteractive('lines')
        : toolContext.allowedEntityTypes === null && isEntityTypeInteractive('worldPoints'))
    const nearest = (reach: number, distanceTo: (edge: Edge) => number): Edge | null => {
      const found = edges.map(edge => ({ edge, distance: distanceTo(edge) })).filter(({ distance }) => distance <= reach)
      return found.length > 0 ? found.reduce((best, next) => next.distance < best.distance ? next : best).edge : null
    }

    // The clicks and strokes win over a line drawn between points; the dashed line through the clicks does not
    return nearest(EDGE_MARK_REACH, edge => Math.min(...edgeMarks(edge, scale, offset)
        .map(mark => distanceToOutline(canvasX, canvasY, mark)))) ??
      (findNearbyLine(canvasX, canvasY)
        ? null
        : nearest(EDGE_OUTLINE_REACH, edge => distanceToOutline(canvasX, canvasY, edgeOutline(edge, scale, offset))))
  }, [isEntityTypeInteractive, findNearbyLine, image, lineEntities, offset, scale, toolContext])

  const findNearbyVanishingLinePart = useCallback((canvasX: number, canvasY: number, endpointThreshold: number = 8, lineThreshold: number = 10): { line: VanishingLine; part: 'p1' | 'p2' | 'whole' } | null => {
    if (!isEntityTypeInteractive('vanishingLines')) {
      return null
    }

    if (!image.vanishingLines) return null

    for (const vanishingLine of image.vanishingLines) {
      const x1 = vanishingLine.p1.u * scale + offset.x
      const y1 = vanishingLine.p1.v * scale + offset.y
      const x2 = vanishingLine.p2.u * scale + offset.x
      const y2 = vanishingLine.p2.v * scale + offset.y

      const dist1 = Math.sqrt((canvasX - x1) ** 2 + (canvasY - y1) ** 2)
      if (dist1 <= endpointThreshold) {
        return { line: vanishingLine, part: 'p1' }
      }

      const dist2 = Math.sqrt((canvasX - x2) ** 2 + (canvasY - y2) ** 2)
      if (dist2 <= endpointThreshold) {
        return { line: vanishingLine, part: 'p2' }
      }

      const { distance } = pointToLineSegmentDistance(canvasX, canvasY, x1, y1, x2, y2)

      if (distance <= lineThreshold) {
        return { line: vanishingLine, part: 'whole' }
      }
    }

    return null
  }, [isEntityTypeInteractive, image, offset.x, offset.y, scale])

  const findNearbyVanishingLine = useCallback((canvasX: number, canvasY: number, threshold: number = 10): VanishingLine | null => {
    const result = findNearbyVanishingLinePart(canvasX, canvasY, threshold, threshold)
    return result ? result.line : null
  }, [findNearbyVanishingLinePart])

  return {
    findNearbyPoint,
    findNearbyLine,
    findNearbyEdge,
    findNearbyVanishingLine,
    findNearbyVanishingLinePart,
    isEntityTypeInteractive
  }
}
