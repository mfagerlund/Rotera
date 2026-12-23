import type { Line } from '../../../entities/line'
import type { Viewpoint } from '../../../entities/viewpoint'
import { projectCameraPointToPixel } from '../../../optimization/analytical/project-point-plain'
import { quatRotate } from '../../../optimization/analytical/quat-rotate'
import { cameraPoseOf } from '../../../optimization/camera-pose'
import { add, dot, magnitude, normalize, scale as times, subtract, type Vec3Array } from '../../../utils/vec3'
import { HOVER_COLOR, SELECTED_COLOR, namePlaceAbove, renderClicks, renderName, strokeOutline } from './curveDrawing'
import { getAxisColorForDirection } from './imagePointsRenderer'
import type { RenderParams } from './types'
import { imageToCanvas, type Point2D } from './renderUtils'

const DEGREE = Math.PI / 180
const DASH = [10, 6]

/**
 * The solved line in pixels, past its ends as far as it runs near the image. Null stands for a part that is behind
 * the camera or far outside the image. Empty before a solve.
 */
export function projectInfiniteLine({ pointA, pointB }: Line, viewpoint: Viewpoint): Array<[number, number] | null> {
  if (!pointA.optimizedXyz || !pointB.optimizedXyz) return []
  const { position, rotation: [w, x, y, z], intrinsics } = cameraPoseOf(viewpoint)
  const toCamera = (point: Vec3Array): Vec3Array => {
    const [px, py, pz] = subtract(point, position)
    const turned = quatRotate({ w, x, y, z }, { x: px, y: py, z: pz })
    return [turned.x, turned.y, turned.z]
  }

  const a = toCamera(pointA.optimizedXyz)
  const run = subtract(toCamera(pointB.optimizedXyz), a)
  if (magnitude(run) === 0) return []
  const direction = normalize(run)
  const along = (from: Vec3Array, by: number): Vec3Array => add(from, times(direction, by))
  // Equal steps of angle seen from the camera, counted from the nearest point of the line
  const nearest = along(a, -dot(a, direction))
  const reach = magnitude(nearest)
  if (reach === 0) return []

  const { imageWidth: width, imageHeight: height } = viewpoint
  return Array.from({ length: 179 }, (_, i) => {
    const point = along(nearest, reach * Math.tan((i - 89) * DEGREE))
    if (point[2] <= 0) return null
    const [u, v] = projectCameraPointToPixel(point, intrinsics)
    const isNear = u >= -width && u <= 2 * width && v >= -height && v <= 2 * height
    return isNear ? [u, v] : null
  })
}

/** Draws lines that are marked by clicks along their edge: the whole line, dashed, and the clicks. */
export function renderEdges(
  { ctx, viewpoint, lines, selectedLines, hoveredEntity, scale, offset, visibility }: RenderParams
): void {
  if (!visibility.lines) return

  for (const line of lines.values()) {
    const isSelected = selectedLines.includes(line)
    if (line.clicks.in(viewpoint).length === 0 && !(isSelected && line.clicks.size > 0)) continue

    const color = getAxisColorForDirection(line.direction) ?? line.color
    ctx.save()
    const solved = projectInfiniteLine(line, viewpoint).map(pixel => pixel && imageToCanvas(pixel[0], pixel[1], scale, offset))
    const clicks = line.clicks.in(viewpoint).map(({ u, v }) => imageToCanvas(u, v, scale, offset))
    renderClicks(ctx, clicks, color, isSelected)
    ctx.setLineDash(DASH)
    const isHovered = hoveredEntity === line
    strokeOutline(
      ctx,
      solved.some(Boolean) ? solved : clicks,
      isSelected ? SELECTED_COLOR : isHovered ? HOVER_COLOR : color,
      isSelected || isHovered ? 3 : 1.5
    )
    ctx.setLineDash([])
    const nameAt = namePlaceAbove(clicks)
    if (nameAt) renderName(ctx, line.getName(), nameAt, color, isSelected)
    ctx.restore()
  }
}
