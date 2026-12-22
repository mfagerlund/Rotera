import { cameraPoseOf } from '../../../optimization/camera-pose'
import { projectCircle, solvedCircleShape } from '../../../optimization/circle-geometry'
import type { RenderParams } from './types'
import { imageToCanvas, type Point2D } from './renderUtils'

const CIRCLE_COLOR = '#FF5722'
const SELECTED_COLOR = '#FFC107'
/** Straight pieces an outline is drawn with */
const OUTLINE_POINTS = 96

/** Draws every circle as solved, and the clicks on its outline. */
export function renderCircles({ ctx, viewpoint, circles, selectedCircles, scale, offset, visibility }: RenderParams): void {
  if (!visibility.worldPoints) return
  const camera = cameraPoseOf(viewpoint)

  for (const circle of circles) {
    const isSelected = selectedCircles.includes(circle)
    const shape = solvedCircleShape(circle)
    const outline = shape && camera ? projectCircle(shape, camera, OUTLINE_POINTS)
      .map(pixel => pixel && imageToCanvas(pixel[0], pixel[1], scale, offset)) : []
    const clicks = circle.clicks.in(viewpoint).map(click => imageToCanvas(click.u, click.v, scale, offset))

    ctx.save()
    ctx.lineJoin = 'round'
    if (isSelected) {
      strokeOutline(ctx, outline, '#FFFFFF', 7)
      strokeOutline(ctx, outline, SELECTED_COLOR, 5)
    }
    strokeOutline(ctx, outline, CIRCLE_COLOR, 2)

    for (const { x, y } of clicks) {
      ctx.beginPath()
      ctx.arc(x, y, isSelected ? 5 : 3.5, 0, 2 * Math.PI)
      ctx.fillStyle = isSelected ? SELECTED_COLOR : CIRCLE_COLOR
      ctx.fill()
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    const visible = outline.filter((point): point is Point2D => point !== null)
    renderLabel(ctx, circle.getName(), visible.length > 0 ? visible : clicks, isSelected)
    ctx.restore()
  }
}

/** Leaves a gap where the circle passes behind the camera. */
function strokeOutline(ctx: CanvasRenderingContext2D, points: Array<Point2D | null>, color: string, width: number): void {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  points.forEach((point, i) => {
    if (!point) return
    if (points[i - 1]) ctx.lineTo(point.x, point.y)
    else ctx.moveTo(point.x, point.y)
  })
  ctx.stroke()
}

/** Above the outline, clear of what the circle encloses. */
function renderLabel(ctx: CanvasRenderingContext2D, name: string, around: Point2D[], isSelected: boolean): void {
  if (around.length === 0) return
  const top = around.reduce((highest, point) => (point.y < highest.y ? point : highest))
  ctx.font = 'bold 12px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(name).width + 10
  const y = top.y - 18
  ctx.fillStyle = isSelected ? SELECTED_COLOR : 'rgba(0, 0, 0, 0.7)'
  ctx.fillRect(top.x - width / 2, y - 9, width, 18)
  ctx.fillStyle = isSelected ? '#000000' : CIRCLE_COLOR
  ctx.fillText(name, top.x, y)
}
