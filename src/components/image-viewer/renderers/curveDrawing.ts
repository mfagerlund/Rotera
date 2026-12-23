import type { Point2D } from './renderUtils'

export const SELECTED_COLOR = '#FFC107'
export const HOVER_COLOR = '#42A5F5'
export const CORNER_EDGE_COLOR = '#00e5ff'

const NAME_HEIGHT = 18
const NAME_CLEARANCE = 18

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

export function renderClicks(ctx: CanvasRenderingContext2D, clicks: Point2D[], color: string, isSelected: boolean): void {
  for (const { x, y } of clicks) {
    ctx.beginPath()
    ctx.arc(x, y, isSelected ? 5 : 3.5, 0, 2 * Math.PI)
    ctx.fillStyle = isSelected ? SELECTED_COLOR : color
    ctx.fill()
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
}

/** The name in its box, centred on the given place. */
export function renderName(
  ctx: CanvasRenderingContext2D, name: string, at: Point2D, color: string, isSelected: boolean
): void {
  const { left, top, width, height } = nameBox(name, at)
  ctx.font = 'bold 12px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = isSelected ? SELECTED_COLOR : 'rgba(0, 0, 0, 0.7)'
  ctx.fillRect(left, top, width, height)
  ctx.fillStyle = isSelected ? '#000000' : color
  ctx.fillText(name, at.x, at.y)
}

/** Where a curve's name goes: above it, clear of what it encloses. Null when none of it is in view. */
export function namePlaceAbove(around: Point2D[]): Point2D | null {
  if (around.length === 0) return null
  const top = around.reduce((highest, point) => (point.y < highest.y ? point : highest))
  return { x: top.x, y: top.y - NAME_CLEARANCE }
}

/** The box is sized from the number of characters, so that the mouse finds the same box without a canvas to measure on. */
export function nameBox(name: string, at: Point2D): { left: number; top: number; width: number; height: number } {
  const width = name.length * 7.5 + 10
  return { left: at.x - width / 2, top: at.y - NAME_HEIGHT / 2, width, height: NAME_HEIGHT }
}
