import { useCallback } from 'react'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import { VanishingLine } from '../../../entities/vanishing-line'
import { Viewpoint } from '../../../entities/viewpoint'
import { ImageCoords, CanvasOffset } from '../types'
import { VisibilitySettings, LockSettings } from '../../../types/visibility'
import { ToolContext } from '../../../types/tool-context'
import type { Project } from '../../../entities/project'
import type { ISelectable } from '../../../types/selectable'
import { entityOutlines, outlineAt, outlineNamedAt } from '../entityOutlines'
import { pointToLineSegmentDistance } from '../renderers/renderUtils'
import { getSnappedCanvasPosition } from '../renderers/coincidentSnap'

export interface VanishingLinePart {
  line: VanishingLine
  part: 'p1' | 'p2' | 'whole'
}

export interface UseSelectionManagerParams {
  project: Project | null
  image: Viewpoint
  worldPoints: Set<WorldPoint>
  lineEntities: Map<string, Line>
  scale: number
  offset: CanvasOffset
  visibility: VisibilitySettings
  locking: LockSettings
  toolContext: ToolContext
  /** Only points can be picked, though the tool lets lines be right-clicked */
  pointsOnly: boolean
}

export interface UseSelectionManagerReturn {
  findNearbyPoint: (canvasX: number, canvasY: number, threshold?: number) => WorldPoint | undefined
  findNearbyLine: (canvasX: number, canvasY: number, threshold?: number) => Line | null
  /** What a click here selects, and what the mouse here highlights */
  findNearbyEntity: (canvasX: number, canvasY: number) => ISelectable | null
  findNearbyVanishingLinePart: (canvasX: number, canvasY: number, endpointThreshold?: number, lineThreshold?: number) => VanishingLinePart | null
  isEntityTypeInteractive: (entityType: keyof VisibilitySettings) => boolean
}

export function useSelectionManager({
  project,
  image,
  worldPoints,
  lineEntities,
  scale,
  offset,
  visibility,
  locking,
  toolContext,
  pointsOnly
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

  const findNearbyVanishingLinePart = useCallback((canvasX: number, canvasY: number, endpointThreshold: number = 8, lineThreshold: number = 10): VanishingLinePart | null => {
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

  const findNearbyEntity = useCallback((canvasX: number, canvasY: number): ISelectable | null => {
    const point = findNearbyPoint(canvasX, canvasY)
    if (point || pointsOnly) return point ?? null

    const vanishingLinePart = findNearbyVanishingLinePart(canvasX, canvasY)
    if (vanishingLinePart && vanishingLinePart.part !== 'whole') return vanishingLinePart.line

    // A tool that takes points or lines takes no wholes made of them
    const outlines = project && toolContext.allowedEntityTypes === null && isEntityTypeInteractive('worldPoints')
      ? entityOutlines(project, image, scale, offset)
      : []
    return outlineNamedAt(outlines, canvasX, canvasY)?.entity
      ?? findNearbyLine(canvasX, canvasY)
      ?? vanishingLinePart?.line
      ?? outlineAt(outlines, canvasX, canvasY)?.entity
      ?? null
  }, [
    findNearbyPoint, findNearbyVanishingLinePart, findNearbyLine, isEntityTypeInteractive,
    pointsOnly, project, toolContext, image, scale, offset
  ])

  return {
    findNearbyPoint,
    findNearbyLine,
    findNearbyEntity,
    findNearbyVanishingLinePart,
    isEntityTypeInteractive
  }
}
