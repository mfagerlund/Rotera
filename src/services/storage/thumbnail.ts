// Project thumbnail: the first image with its points, lines and edges along an axis drawn over it.

import type { Project } from '../../entities/project'
import type { WorldPoint } from '../../entities/world-point'
import type { OpenDocument } from '../../docstore/browser/workspace.ts'
import { AXIS_COLORS } from '../../constants/visualLanguage'
import { loadImageElement } from './images'

const MAX_SIZE = 320

/** Render the project's thumbnail, or null when it has no image to show. */
export async function renderThumbnail(project: Project): Promise<HTMLCanvasElement | null> {
  const viewpoint = Array.from(project.viewpoints)[0]
  if (!viewpoint?.imageHash) return null
  const img = await loadImageElement(viewpoint.imageHash)
  if (!img) return null

  const scale = Math.min(1, MAX_SIZE / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * scale)
  canvas.height = Math.round(img.naturalHeight * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

  const sx = canvas.width / viewpoint.imageWidth
  const sy = canvas.height / viewpoint.imageHeight
  const segment = (a: { u: number; v: number }, b: { u: number; v: number }, color: string, alpha: number, dash: number[]) => {
    ctx.beginPath()
    ctx.moveTo(a.u * sx, a.v * sy)
    ctx.lineTo(b.u * sx, b.v * sy)
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.globalAlpha = alpha
    ctx.setLineDash(dash)
    ctx.stroke()
  }

  const seen = new Map<WorldPoint, { u: number; v: number }>()
  for (const ip of viewpoint.imagePoints) seen.set(ip.worldPoint, { u: ip.u, v: ip.v })

  for (const line of project.lines) {
    const a = seen.get(line.pointA)
    const b = seen.get(line.pointB)
    if (a && b) segment(a, b, line.color, 0.7, line.isConstruction ? [3, 2] : [])
  }
  for (const { axis, segment: { from, to } } of viewpoint.axisStrokes) segment(from, to, AXIS_COLORS[axis], 0.8, [])

  ctx.globalAlpha = 1
  ctx.setLineDash([])
  for (const [wp, at] of seen) {
    ctx.beginPath()
    ctx.arc(at.u * sx, at.v * sy, 3, 0, 2 * Math.PI)
    ctx.fillStyle = wp.color
    ctx.fill()
    ctx.strokeStyle = 'white'
    ctx.stroke()
  }
  return canvas
}

/** Render the thumbnail and attach it to the document. Call after a successful save. */
export async function attachThumbnail(doc: OpenDocument, project: Project): Promise<boolean> {
  try {
    const canvas = await renderThumbnail(project)
    return canvas ? await doc.setThumbnail(canvas) : false
  } catch {
    return false
  }
}
