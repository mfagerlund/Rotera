import type { ClickableCurve } from '../../../entities/curve-click'
import type { RenderParams } from './types'
import { imageToCanvas, type Point2D } from './renderUtils'

export const SELECTED_COLOR = '#FFC107'
export const HOVERED_COLOR = '#42A5F5'
export const CORNER_EDGE_COLOR = '#00e5ff'

/** Leaves a gap where the curve passes behind the camera. */
export function strokeOutline(
  ctx: CanvasRenderingContext2D, points: Array<Point2D | null>, color: string, width: number
): void {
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

/** Draws the clicks on a curve in the shown image; returns where they are on the canvas. */
export function renderCurveClicks(
  { ctx, viewpoint, scale, offset }: RenderParams, curve: ClickableCurve, color: string, isSelected: boolean
): Point2D[] {
  const clicks = curve.clicks.in(viewpoint).map(({ u, v }) => imageToCanvas(u, v, scale, offset))
  for (const { x, y } of clicks) {
    ctx.beginPath()
    ctx.arc(x, y, isSelected ? 5 : 3.5, 0, 2 * Math.PI)
    ctx.fillStyle = isSelected ? SELECTED_COLOR : color
    ctx.fill()
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  return clicks
}

/** Above the curve, clear of what it encloses. */
export function renderCurveLabel(
  ctx: CanvasRenderingContext2D, name: string, around: Point2D[], color: string, isSelected: boolean
): void {
  if (around.length === 0) return
  const top = around.reduce((highest, point) => (point.y < highest.y ? point : highest))
  ctx.font = 'bold 12px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(name).width + 10
  const y = top.y - 18
  ctx.fillStyle = isSelected ? SELECTED_COLOR : 'rgba(0, 0, 0, 0.7)'
  ctx.fillRect(top.x - width / 2, y - 9, width, 18)
  ctx.fillStyle = isSelected ? '#000000' : color
  ctx.fillText(name, top.x, y)
}
