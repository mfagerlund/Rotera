import { Line } from '../../../../entities/line'
import { Viewpoint } from '../../../../entities/viewpoint'
import { WorldPoint } from '../../../../entities/world-point'
import { projectToPixel } from '../../../../utils/projection'
import { projectInfiniteLine } from '../edgeRenderer'

type Vec3 = [number, number, number]

const lineBetween = (from: Vec3, to: Vec3) => {
  const [a, b] = [from, to].map((optimizedXyz, i) => WorldPoint.create(`P${i}`, { lockedXyz: [null, null, null], optimizedXyz }))
  return Line.create('L', a, b)
}
const camera = (options = {}) =>
  Viewpoint.create('cam', 'cam.jpg', '', 1000, 800, { focalLength: 900, position: [0, 0, 0], ...options })
const seen = (line: Line, viewpoint: Viewpoint) =>
  projectInfiniteLine(line, viewpoint).filter((pixel): pixel is [number, number] => pixel !== null)

describe('the infinite line of an edge', () => {
  it('runs across the whole image, through both ends, wherever they are', () => {
    const viewpoint = camera({ position: [1, 2, -3], rotationEuler: [0.1, 0.2, 0.05] })
    const line = lineBetween([1, 1, 4], [1.2, 1.1, 4.1])
    const [a, b] = [line.pointA, line.pointB].map(point => projectToPixel(point.optimizedXyz!, viewpoint)!)
    const pixels = seen(line, viewpoint)
    const length = Math.hypot(b.u - a.u, b.v - a.v)
    for (const [u, v] of pixels) {
      expect(Math.abs((b.u - a.u) * (v - a.v) - (b.v - a.v) * (u - a.u)) / length).toBeLessThan(1e-6)
    }
    const across = pixels.map(([u]) => u)
    expect(Math.min(...across)).toBeLessThan(0)
    expect(Math.max(...across)).toBeGreaterThan(1000)
  })

  it('stops at the horizon where it passes behind the camera', () => {
    const pixels = seen(lineBetween([0, -1, -5], [0, -1, 5]), camera())
    expect(pixels.length).toBeGreaterThan(20)
    const below = pixels.map(([, v]) => v - 400)
    expect(below.every(v => v * below[0] > 0)).toBe(true)
    expect(Math.min(...below.map(Math.abs))).toBeLessThan(20)
  })

  it('is empty before a solve', () => {
    expect(projectInfiniteLine(Line.create('L', WorldPoint.create('A'), WorldPoint.create('B')), camera())).toEqual([])
  })
})
