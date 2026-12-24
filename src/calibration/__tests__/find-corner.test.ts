import { cornerSearchRadius, findCorner } from '../find-corner'
import { render, type Scene } from './wedge-test-helpers'

const apex = { u: 80.37, v: 78.81 }
const RADIUS = 12
const CLICKS_OFF = [[0, 0], [7, 0], [-5, 5], [2, -7], [-6, -3]]

describe('findCorner', () => {
  it.each<[string, Scene]>([
    ['sharp, right angle', { apex, directions: [12, 102], radius: 0 }],
    ['axis-aligned', { apex, directions: [0, 90], radius: 0 }],
    ['acute', { apex, directions: [10, 60], radius: 0 }],
    ['obtuse', { apex, directions: [15, 135], radius: 0 }],
    ['dark on bright', { apex, directions: [12, 102], radius: 0, inside: 0.05, outside: 0.8 }],
    ['slightly rounded', { apex, directions: [12, 102], radius: 4 }],
    ['noise', { apex, directions: [12, 102], radius: 0, noise: 5 }],
  ])('finds the same corner from any click near it: %s', (_, scene) => {
    const image = render(scene)
    for (const [du, dv] of CLICKS_OFF) {
      const corner = findCorner(image, { u: apex.u + du, v: apex.v + dv }, RADIUS)
      expect(corner).not.toBeNull()
      expect(Math.hypot(corner!.u - apex.u, corner!.v - apex.v)).toBeLessThan(0.3)
      expect(corner!.edges).toHaveLength(2)
    }
  })

  const scene: Scene = { apex, directions: [0, 90], radius: 0 }

  it('finds nothing on a straight edge, in a flat area or in noise alone', () => {
    const image = render(scene)
    expect(findCorner(image, { u: apex.u + 45, v: apex.v }, RADIUS)).toBeNull()
    expect(findCorner(image, { u: 35, v: 35 }, RADIUS)).toBeNull()
    expect(findCorner(render({ ...scene, inside: 0.3, outside: 0.3, noise: 8 }), apex, RADIUS)).toBeNull()
  })

  it('finds nothing outside the search radius or the image', () => {
    const image = render(scene)
    expect(findCorner(image, { u: apex.u + 20, v: apex.v + 20 }, RADIUS)).toBeNull()
    expect(findCorner(image, { u: -200, v: -200 }, RADIUS)).toBeNull()
  })

  it('does not take the crossing of two thin lines, as in brickwork, for a corner', () => {
    const image = render({ ...scene, inside: 0.2, outside: 0.2 })
    for (let i = 0; i < 160; i++) {
      for (const [x, y] of [[i, 80], [80, i]]) image.data.fill(190, (y * 160 + x) * 4, (y * 160 + x) * 4 + 3)
    }
    expect(findCorner(image, { u: 82, v: 79 }, RADIUS)).toBeNull()
  })
})

it('looks farther in the image when zoomed out, within limits', () => {
  expect(cornerSearchRadius(1)).toBe(12)
  expect(cornerSearchRadius(0.5)).toBe(24)
  expect(cornerSearchRadius(0.1)).toBe(30)
  expect(cornerSearchRadius(10)).toBe(6)
})
