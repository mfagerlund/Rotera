import { refineTranslation } from '../camera-solve'

describe('refineTranslation', () => {
  // Rotation of 0.3 rad about Y
  const [cos, sin] = [Math.cos(0.3), Math.sin(0.3)]
  const rotation = [[cos, 0, -sin], [0, 1, 0], [sin, 0, cos]]
  const focal = 900
  const principalPoint = { u: 400, v: 300 }
  const truth = [0.4, -0.7, -5]

  const project = (xyz: [number, number, number]) => {
    const [x, y, z] = rotation.map(row => row.reduce((sum, r, i) => sum + r * (xyz[i] - truth[i]), 0))
    return { u: principalPoint.u + (focal * x) / z, v: principalPoint.v + (focal * y) / z }
  }
  const inFront: [number, number, number][] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 2]]
  const observe = (xyz: [number, number, number]) => ({ effectiveXyz: xyz, imagePoint: project(xyz) })

  it('converges to the camera position, ignoring points behind the camera', () => {
    const points = [...inFront.map(observe), { effectiveXyz: [0, 0, -30] as [number, number, number], imagePoint: { u: 0, v: 0 } }]
    const position = refineTranslation([0.1, -0.2, -4], rotation, focal, principalPoint, points)
    position.forEach((value, i) => expect(value).toBeCloseTo(truth[i], 6))
  })
})
