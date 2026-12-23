import { entityOutlines } from '../entityOutlines'
import { HOVER_COLOR, SELECTED_COLOR, renderClicks, renderName, strokeOutline } from './curveDrawing'
import type { RenderParams } from './types'

/** Draws the markers, circles and rectangles, each with its name. */
export function renderEntityOutlines({
  ctx, project, viewpoint, scale, offset, visibility, selection, hoveredEntity
}: RenderParams): void {
  if (!project || !visibility.worldPoints) return

  for (const { entity, name, color, points, clicks, nameAt, hasDrawnSides } of entityOutlines(project, viewpoint, scale, offset)) {
    const isSelected = selection.has(entity)
    const isHovered = hoveredEntity === entity

    ctx.save()
    ctx.lineJoin = 'round'
    if (isSelected) {
      strokeOutline(ctx, points, '#FFFFFF', 7)
      strokeOutline(ctx, points, SELECTED_COLOR, 5)
    } else if (isHovered) {
      strokeOutline(ctx, points, HOVER_COLOR, 6)
    }
    if (!hasDrawnSides || isSelected || isHovered) strokeOutline(ctx, points, color, 2)
    renderClicks(ctx, clicks, color, isSelected)
    renderName(ctx, name, nameAt, isHovered && !isSelected ? HOVER_COLOR : color, isSelected)
    ctx.restore()
  }
}
