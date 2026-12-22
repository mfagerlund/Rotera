import { cameraPoseOf } from '../../../optimization/camera-pose'
import { projectCircle, solvedCircleShape } from '../../../optimization/circle-geometry'
import { SELECTED_COLOR, renderCurveClicks, renderCurveLabel, strokeOutline } from './curveDrawing'
import type { RenderParams } from './types'
import { imageToCanvas, type Point2D } from './renderUtils'

const CIRCLE_COLOR = '#FF5722'
/** Straight pieces an outline is drawn with */
const OUTLINE_POINTS = 96

/** Draws every circle as solved, and the clicks on its outline. */
export function renderCircles(params: RenderParams): void {
  const { ctx, viewpoint, circles, selectedCircles, scale, offset, visibility } = params
  if (!visibility.worldPoints) return
  const camera = cameraPoseOf(viewpoint)

  for (const circle of circles) {
    const isSelected = selectedCircles.includes(circle)
    const shape = solvedCircleShape(circle)
    const outline = shape && camera ? projectCircle(shape, camera, OUTLINE_POINTS)
      .map(pixel => pixel && imageToCanvas(pixel[0], pixel[1], scale, offset)) : []

    ctx.save()
    ctx.lineJoin = 'round'
    if (isSelected) {
      strokeOutline(ctx, outline, '#FFFFFF', 7)
      strokeOutline(ctx, outline, SELECTED_COLOR, 5)
    }
    strokeOutline(ctx, outline, CIRCLE_COLOR, 2)

    const clicks = renderCurveClicks(params, circle, CIRCLE_COLOR, isSelected)
    const visible = outline.filter((point): point is Point2D => point !== null)
    renderCurveLabel(ctx, circle.getName(), visible.length > 0 ? visible : clicks, CIRCLE_COLOR, isSelected)
    ctx.restore()
  }
}
