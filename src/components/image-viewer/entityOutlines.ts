/**
 * The entities that are more than a point or a line: where their outline, clicks and name are in an image. What is
 * drawn and what the mouse finds both come from here.
 */
import { ArucoMarker } from '../../entities/aruco-marker'
import type { Circle } from '../../entities/circle'
import type { Project } from '../../entities/project'
import { findRectangles, type Rectangle } from '../../entities/rectangle'
import type { Viewpoint } from '../../entities/viewpoint'
import { cameraPoseOf } from '../../optimization/camera-pose'
import { projectCircle, solvedCircleShape } from '../../optimization/circle-geometry'
import type { CanvasOffset } from './types'
import { nameBox, namePlaceAbove } from './renderers/curveDrawing'
import { imagePointToCanvas, imageToCanvas, pointToLineSegmentDistance, type Point2D } from './renderers/renderUtils'

/** Straight pieces a circle is drawn with */
const CIRCLE_PIECES = 96
/** How near an outline the mouse has to be, in canvas pixels */
const REACH = 8

export interface EntityOutline {
  entity: ArucoMarker | Circle | Rectangle
  name: string
  color: string
  /** Closed: ends where it starts. Null where the entity is not in view. */
  points: Array<Point2D | null>
  clicks: Point2D[]
  nameAt: Point2D
  /** Its sides are lines, drawn as such; the outline itself only shows that the whole is selected or hovered */
  hasDrawnSides: boolean
}

const isPoint = (point: Point2D | null): point is Point2D => point !== null

function outlineOfSquare(
  entity: ArucoMarker | Rectangle, viewpoint: Viewpoint, scale: number, offset: CanvasOffset
): EntityOutline | null {
  const corners = entity.corners.map(corner => {
    const [imagePoint] = viewpoint.getImagePointsForWorldPoint(corner)
    return imagePoint ? imagePointToCanvas(imagePoint, scale, offset) : null
  })
  const visible = corners.filter(isPoint)
  if (visible.length < corners.length) return null
  const isMarker = entity instanceof ArucoMarker
  return {
    entity,
    name: isMarker ? entity.label : entity.name,
    color: isMarker ? '#00e5ff' : '#B388FF',
    points: [...visible, visible[0]],
    clicks: [],
    nameAt: {
      x: visible.reduce((sum, { x }) => sum + x, 0) / visible.length,
      y: visible.reduce((sum, { y }) => sum + y, 0) / visible.length
    },
    hasDrawnSides: !isMarker
  }
}

function outlineOfCircle(circle: Circle, viewpoint: Viewpoint, scale: number, offset: CanvasOffset): EntityOutline | null {
  const shape = solvedCircleShape(circle)
  const camera = cameraPoseOf(viewpoint)
  const points = shape && camera
    ? projectCircle(shape, camera, CIRCLE_PIECES).map(pixel => pixel && imageToCanvas(pixel[0], pixel[1], scale, offset))
    : []
  const clicks = circle.clicks.in(viewpoint).map(({ u, v }) => imageToCanvas(u, v, scale, offset))
  const visible = points.filter(isPoint)
  const nameAt = namePlaceAbove(visible.length > 0 ? visible : clicks)
  if (!nameAt) return null
  return {
    entity: circle,
    name: circle.getName(),
    color: '#FF5722',
    points,
    clicks,
    nameAt,
    hasDrawnSides: false
  }
}

export function entityOutlines(project: Project, viewpoint: Viewpoint, scale: number, offset: CanvasOffset): EntityOutline[] {
  return [
    ...findRectangles(project).map(rectangle => outlineOfSquare(rectangle, viewpoint, scale, offset)),
    ...Array.from(project.arucoMarkers, marker => outlineOfSquare(marker, viewpoint, scale, offset)),
    ...Array.from(project.circles, circle => outlineOfCircle(circle, viewpoint, scale, offset))
  ].filter((outline): outline is EntityOutline => outline !== null)
}

/** The one whose name is at the given place on the canvas; the last drawn is on top. */
export function outlineNamedAt(outlines: EntityOutline[], x: number, y: number): EntityOutline | null {
  return [...outlines].reverse().find(({ name, nameAt }) => {
    const { left, top, width, height } = nameBox(name, nameAt)
    return x >= left && x <= left + width && y >= top && y <= top + height
  }) ?? null
}

/** The one whose outline or click is at the given place on the canvas; the last drawn is on top. */
export function outlineAt(outlines: EntityOutline[], x: number, y: number): EntityOutline | null {
  return [...outlines].reverse().find(({ points, clicks }) =>
    clicks.some(click => Math.hypot(click.x - x, click.y - y) <= REACH) ||
    points.some((to, i) => {
      const from = points[i - 1]
      return !!from && !!to && pointToLineSegmentDistance(x, y, from.x, from.y, to.x, to.y).distance <= REACH
    })
  ) ?? null
}
