import { describe, it, expect } from '@jest/globals'
import { Viewpoint } from '../../../../entities/viewpoint'
import { projectToPixel } from '../../../../utils/projection'
import { quaternionToMatrix } from '../../../../utils/rotation-utils'
import { renderCameraVanishingGeometry } from '../cameraGeometryRenderer'
import type { RenderParams } from '../types'

type Vec3 = [number, number, number]
const AXES: Record<string, Vec3> = { '+X': [1, 0, 0], '+Y': [0, 1, 0], '+Z': [0, 0, 1] }

/** Runs the renderer on a recording context; returns where each text label was drawn */
function drawnLabels(viewpoint: Viewpoint): Map<string, [number, number]> {
  const labels = new Map<string, [number, number]>()
  const noop = () => undefined
  const ctx = {
    beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, setLineDash: noop, strokeText: noop,
    fillText: (text: string, x: number, y: number) => { labels.set(text, [x, y]) }
  }
  renderCameraVanishingGeometry({
    ctx, canvasEl: { width: 1000, height: 800 }, viewpoint, scale: 1, offset: { x: 0, y: 0 },
    visibility: { cameraVanishingGeometry: true }
  } as unknown as RenderParams)
  return labels
}

describe('axis arrows in the image view', () => {
  it.each<[string, Vec3]>([
    ['one way', [0.4, 0.6, 0.1]],
    ['the opposite way', [-0.4, 0.6 + Math.PI, 0.1]]
  ])('point along the positive axes for a camera facing %s', (_, rotationEuler) => {
    const viewpoint = Viewpoint.create('cam', 'cam.jpg', '', 1000, 800, {
      focalLength: 900, position: [1, 2, 3], rotationEuler
    })
    const forward = quaternionToMatrix(viewpoint.rotation)[2]
    const center = viewpoint.position.map((p, i) => p + 10 * forward[i]) as Vec3
    const labels = drawnLabels(viewpoint)

    for (const [label, axis] of Object.entries(AXES)) {
      const step = projectToPixel(center.map((c, i) => c + 0.01 * axis[i]) as Vec3, viewpoint)!
      const [x, y] = labels.get(label)!
      const arrow = [x - 500, y - 400]
      const seen = [step.u - 500, step.v - 400]
      const cos = (arrow[0] * seen[0] + arrow[1] * seen[1]) / (Math.hypot(...arrow) * Math.hypot(...seen))
      expect(cos).toBeGreaterThan(0.999)
    }
  })
})
