/** Lines with edge clicks in the constraint system: a click is a point with one free fraction of the way along. */
import { Line } from '../../entities/line'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { ConstraintSystem } from '../constraint-system'
import { expectNumericGradients, lookAt, type Vec3 } from './synthetic-photos'

function edgeSystem(lockedXyz: [number | null, number | null, number | null]) {
  const eye: Vec3 = [3, 9, 12]
  const view = Viewpoint.create('V', 'v.png', '', 1000, 800, {
    focalLength: 900, principalPointX: 500, principalPointY: 400, position: eye, rotation: lookAt(eye, [0, 0, 0]),
  })
  const [a, b] = [WorldPoint.create('A', { lockedXyz }), WorldPoint.create('B')]
  a.optimizedXyz = [0, 0, 0]
  b.optimizedXyz = [0.5, 4, 0.3]
  const line = Line.create('AB', a, b)
  line.clicks.add(view, 505, 380)
  line.clicks.add(view, 520, 250)
  const system = new ConstraintSystem()
  system.addCamera(view)
  system.addPoint(a)
  system.addPoint(b)
  system.addLine(line)
  return { system, line }
}

describe('edge clicks in the constraint system', () => {
  it.each([[[null, null, null], 6], [[0, 0, 0], 3]] as [[number | null, number | null, number | null], number][])(
    'have one variable each and gradients that match numerically, with an end locked at %p', (locks, endVariables) => {
      const built = edgeSystem(locks).system.buildAnalyticalProviders()
      expect(built.layout.numVariables).toBe(endVariables + 7 + 2)
      expectNumericGradients(built)
    })

  it('end up on the line', () => {
    const { system, line } = edgeSystem([null, null, null])
    system.solve()
    const [a, b] = [line.pointA, line.pointB].map(point => point.optimizedXyz!)
    for (const { optimizedXyz, lastResiduals } of line.clicks) {
      expect(Math.hypot(...lastResiduals)).toBeLessThan(1e-3)
      const t = (optimizedXyz![1] - a[1]) / (b[1] - a[1])
      optimizedXyz!.forEach((x, i) => expect(x).toBeCloseTo(a[i] + t * (b[i] - a[i]), 6))
    }
  })
})
