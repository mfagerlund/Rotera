import type { RenderParams } from './types'
import { imagePointToCanvas } from './renderUtils'

const MARKER_COLOR = '#00e5ff'

/** Outlines every ArUco marker whose four corners are marked in the image, with its printed number. */
export function renderMarkers({ ctx, viewpoint, markers, selectedMarkers, scale, offset, visibility }: RenderParams): void {
  if (!visibility.worldPoints) return

  for (const marker of markers) {
    if (!marker.viewpoints.includes(viewpoint)) continue
    const corners = marker.corners.map(corner =>
      imagePointToCanvas(viewpoint.getImagePointsForWorldPoint(corner)[0], scale, offset))
    const isSelected = selectedMarkers.includes(marker)

    ctx.save()
    ctx.lineJoin = 'round'
    const outline = (color: string, width: number) => {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      corners.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
      ctx.closePath()
      ctx.stroke()
    }
    if (isSelected) {
      outline('#FFFFFF', 7)
      outline('#FFC107', 5)
    }
    outline(MARKER_COLOR, 2)

    const center = {
      x: corners.reduce((sum, c) => sum + c.x, 0) / 4,
      y: corners.reduce((sum, c) => sum + c.y, 0) / 4
    }
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const width = ctx.measureText(marker.label).width + 10
    ctx.fillStyle = isSelected ? '#FFC107' : 'rgba(0, 0, 0, 0.7)'
    ctx.fillRect(center.x - width / 2, center.y - 9, width, 18)
    ctx.fillStyle = isSelected ? '#000000' : MARKER_COLOR
    ctx.fillText(marker.label, center.x, center.y)
    ctx.restore()
  }
}
