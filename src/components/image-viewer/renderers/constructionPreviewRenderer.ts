import type { ConstructionPreview, ImageCoords } from '../types'
import { RenderParams } from './types'

export function renderConstructionPreview(params: RenderParams): void {
  const {
    ctx,
    viewpoint,
    scale,
    offset,
    constructionPreview,
    currentMousePos
  } = params

  if (!constructionPreview) {
    return
  }

  if (constructionPreview.type === 'loop-chain') {
    const segments = constructionPreview.segments || []

    segments.forEach(segment => {
      const wpA = segment.pointA
      const wpB = segment.pointB
      if (!wpA || !wpB) return

      const ipA = viewpoint.getImagePointsForWorldPoint(wpA)[0] || null
      const ipB = viewpoint.getImagePointsForWorldPoint(wpB)[0] || null
      if (!ipA || !ipB) return

      const x1 = ipA.u * scale + offset.x
      const y1 = ipA.v * scale + offset.y
      const x2 = ipB.u * scale + offset.x
      const y2 = ipB.v * scale + offset.y

      if (segment.status === 'new') {
        ctx.strokeStyle = 'rgba(92, 184, 92, 0.8)'
      } else if (segment.status === 'exists') {
        ctx.strokeStyle = 'rgba(102, 102, 102, 0.6)'
      } else if (segment.status === 'building') {
        ctx.strokeStyle = 'rgba(6, 150, 215, 0.8)'
      }

      ctx.lineWidth = 2
      ctx.setLineDash([8, 4])

      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      ctx.setLineDash([])
    })

    if (segments.length > 0 && currentMousePos) {
      const lastSegment = segments[segments.length - 1]
      const lastPoint = lastSegment.pointB
      if (lastPoint) {
        const ipLast = viewpoint.getImagePointsForWorldPoint(lastPoint)[0] || null
        if (ipLast) {
          const x1 = ipLast.u * scale + offset.x
          const y1 = ipLast.v * scale + offset.y
          const x2 = currentMousePos.x
          const y2 = currentMousePos.y

          ctx.strokeStyle = 'rgba(6, 150, 215, 0.6)'
          ctx.lineWidth = 2
          ctx.setLineDash([8, 4])

          ctx.beginPath()
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
          ctx.stroke()
          ctx.setLineDash([])
        }
      }
    }

    return
  }

  if (constructionPreview.type === 'vanishing-line') {
    if (!currentMousePos || !constructionPreview.vanishingLineStart) {
      return
    }

    const start = constructionPreview.vanishingLineStart
    const x1 = start.u * scale + offset.x
    const y1 = start.v * scale + offset.y
    const x2 = currentMousePos.x
    const y2 = currentMousePos.y

    const axis = constructionPreview.vanishingLineAxis || 'x'
    const color = axis === 'x' ? '#ff0000' : axis === 'y' ? '#00ff00' : '#0000ff'

    ctx.lineWidth = 1
    ctx.setLineDash([6, 6])

    ctx.strokeStyle = '#000000'
    ctx.lineDashOffset = 0
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()

    ctx.strokeStyle = '#FFFFFF'
    ctx.lineDashOffset = 6
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()

    ctx.setLineDash([])

    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x1, y1, 4, 0, 2 * Math.PI)
    ctx.fill()

    return
  }

  if (constructionPreview.type === 'corner-edges') {
    renderCornerEdges(params, constructionPreview)
    return
  }

  if (constructionPreview.type === 'rectangle') {
    renderRectangle(params, constructionPreview)
    return
  }

  if (constructionPreview.type !== 'line') {
    return
  }
  if (!currentMousePos) {
    return
  }

  const { pointA, pointB, showToCursor } = constructionPreview

  if (pointA && !pointB && showToCursor) {
    const wpA = pointA
    if (!wpA) {
      return
    }

    const ipA = viewpoint.getImagePointsForWorldPoint(wpA)[0] || null
    if (!ipA) {
      return
    }

    const x1 = ipA.u * scale + offset.x
    const y1 = ipA.v * scale + offset.y
    const x2 = currentMousePos.x
    const y2 = currentMousePos.y

    ctx.strokeStyle = 'rgba(255, 140, 0, 0.8)'
    ctx.lineWidth = 2
    ctx.setLineDash([4, 4])

    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.setLineDash([])
  }

  if (pointA && pointB) {
    const wpA = pointA
    const wpB = pointB
    if (!wpA || !wpB) {
      return
    }

    const ipA = viewpoint.getImagePointsForWorldPoint(wpA)[0] || null
    const ipB = viewpoint.getImagePointsForWorldPoint(wpB)[0] || null
    if (!ipA || !ipB) {
      return
    }

    const x1 = ipA.u * scale + offset.x
    const y1 = ipA.v * scale + offset.y
    const x2 = ipB.u * scale + offset.x
    const y2 = ipB.v * scale + offset.y

    ctx.strokeStyle = 'rgba(255, 140, 0, 0.8)'
    ctx.lineWidth = 2
    ctx.setLineDash([4, 4])

    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.setLineDash([])
  }
}

function renderRectangle({ ctx, scale, offset }: RenderParams, { outline = [], sideLabels }: ConstructionPreview): void {
  const corners = outline.map(({ u, v }) => ({ x: u * scale + offset.x, y: v * scale + offset.y }))

  ctx.strokeStyle = '#00e5ff'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  corners.forEach(({ x, y }, i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y))
  if (corners.length === 4) ctx.closePath()
  ctx.stroke()

  corners.forEach(({ x, y }, i) => {
    ctx.strokeStyle = i === 0 ? '#ff2d95' : '#00e5ff'
    ctx.beginPath()
    ctx.arc(x, y, 6, 0, 2 * Math.PI)
    ctx.stroke()
  })

  if (!sideLabels) return
  const [topLeft, topRight, , bottomLeft] = corners
  ctx.font = '12px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [label, end] of [[sideLabels[0], topRight], [sideLabels[1], bottomLeft]] as const) {
    const x = (topLeft.x + end.x) / 2
    const y = (topLeft.y + end.y) / 2
    const width = ctx.measureText(label).width + 8
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)'
    ctx.fillRect(x - width / 2, y - 9, width, 18)
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(label, x, y)
  }
}

function renderCornerEdges({ ctx, scale, offset, currentMousePos, draggedPointImageCoordsRef }: RenderParams, preview: ConstructionPreview): void {
  const toCanvas = ({ u, v }: ImageCoords) => ({ x: u * scale + offset.x, y: v * scale + offset.y })

  const strokeLine = (from: { x: number; y: number }, to: { x: number; y: number }, color: string, width: number, dash: number[]) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.setLineDash(dash)
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  const corner = preview.corner ? toCanvas(preview.corner) : null

  for (const edge of preview.edges ?? []) {
    const from = toCanvas(edge.from)
    const to = toCanvas(edge.to)
    if (corner) {
      const near = Math.hypot(from.x - corner.x, from.y - corner.y) < Math.hypot(to.x - corner.x, to.y - corner.y) ? from : to
      strokeLine(near, corner, '#ffd400', 1, [4, 4])
    }
    strokeLine(from, to, '#00e5ff', 1.5, [])
  }

  if (corner) {
    ctx.strokeStyle = '#ff2d95'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(corner.x, corner.y, 6, 0, 2 * Math.PI)
    ctx.stroke()
    strokeLine({ x: corner.x - 3, y: corner.y }, { x: corner.x + 3, y: corner.y }, '#ff2d95', 1, [])
    strokeLine({ x: corner.x, y: corner.y - 3 }, { x: corner.x, y: corner.y + 3 }, '#ff2d95', 1, [])
  }

  if (preview.edgeStrokeStart && currentMousePos) {
    const precise = draggedPointImageCoordsRef.current
    strokeLine(toCanvas(preview.edgeStrokeStart), precise ? toCanvas(precise) : currentMousePos, '#ffffff', 1, [6, 6])
  }
}
