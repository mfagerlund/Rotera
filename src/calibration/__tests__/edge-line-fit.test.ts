import type { ImageLike } from 'js-aruco2'
import type { CornerEdges, EdgeSegment } from '../../entities/imagePoint'
import { cornerFromEdges, fitEdgeToStroke } from '../edge-line-fit'

interface Scene {
  apex: { u: number; v: number }
  /** Directions of the two edges away from the corner, in degrees. */
  directions: [number, number]
  radius: number
  noise?: number
  inside?: number
  outside?: number
}

const SIZE = 160
const SUPERSAMPLING = 8

const unit = (degrees: number) => ({
  x: Math.cos((degrees * Math.PI) / 180),
  y: Math.sin((degrees * Math.PI) / 180),
})

function randomNormal(seed: number): () => number {
  let state = seed
  const uniform = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform())
}

/** A wedge with a rounded corner, area-sampled in linear light and stored as sRGB with noise. */
function render({ apex, directions, radius, noise = 0, inside = 0.5, outside = 0.1 }: Scene): ImageLike {
  const [a, b] = directions.map(unit)
  const halfAngle = Math.acos(a.x * b.x + a.y * b.y) / 2
  const tangent = radius / Math.tan(halfAngle)
  const bisectorLength = Math.hypot(a.x + b.x, a.y + b.y)
  const toCenter = radius / Math.sin(halfAngle)
  const center = { x: ((a.x + b.x) / bisectorLength) * toCenter, y: ((a.y + b.y) / bisectorLength) * toCenter }
  const turn = Math.sign(a.x * b.y - a.y * b.x)

  const covers = (x: number, y: number) => {
    if (turn * (a.x * y - a.y * x) < 0 || turn * (x * b.y - y * b.x) < 0) return false
    const beforeTangents = a.x * x + a.y * y < tangent && b.x * x + b.y * y < tangent
    return !beforeTangents || Math.hypot(x - center.x, y - center.y) <= radius
  }

  const random = randomNormal(7)
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      let covered = 0
      for (let i = 0; i < SUPERSAMPLING * SUPERSAMPLING; i++) {
        const x = px + ((i % SUPERSAMPLING) + 0.5) / SUPERSAMPLING - apex.u
        const y = py + (Math.floor(i / SUPERSAMPLING) + 0.5) / SUPERSAMPLING - apex.v
        if (covers(x, y)) covered++
      }
      const light = outside + ((inside - outside) * covered) / (SUPERSAMPLING * SUPERSAMPLING)
      const srgb = 255 * (1.055 * Math.pow(light, 1 / 2.4) - 0.055)
      const at = (py * SIZE + px) * 4
      data.fill(Math.round(srgb + noise * random()), at, at + 3)
      data[at + 3] = 255
    }
  }
  return { width: SIZE, height: SIZE, data }
}

/** A stroke along an edge from `near` to `far` pixels from the corner, off by a few pixels at each end. */
function strokeAlong(scene: Scene, edge: 0 | 1, near: number, far: number, offNear = 2, offFar = -2): EdgeSegment {
  const d = unit(scene.directions[edge])
  const at = (t: number, off: number) => ({
    u: scene.apex.u + t * d.x - off * d.y,
    v: scene.apex.v + t * d.y + off * d.x,
  })
  return { from: at(near, offNear), to: at(far, offFar) }
}

function cornerError(scene: Scene, near: number, far: number): number {
  const image = render(scene)
  const edges = ([0, 1] as const).map(edge => {
    const fitted = fitEdgeToStroke(image, strokeAlong(scene, edge, near, far))
    if (!fitted) throw new Error(`Edge ${edge} not found`)
    return fitted.segment
  }) as CornerEdges
  const corner = cornerFromEdges(edges)
  if (!corner) throw new Error('No corner')
  return Math.hypot(corner.u - scene.apex.u, corner.v - scene.apex.v)
}

describe('corner from edges', () => {
  const apex = { u: 50.37, v: 48.81 }

  it.each<[string, Scene]>([
    ['sharp, right angle', { apex, directions: [12, 102], radius: 0 }],
    ['axis-aligned', { apex, directions: [0, 90], radius: 8 }],
    ['rounded, radius 8', { apex, directions: [12, 102], radius: 8 }],
    ['rounded, radius 15', { apex, directions: [-7, 83], radius: 15 }],
    ['rounded, acute', { apex, directions: [10, 70], radius: 6 }],
    ['rounded, obtuse', { apex: { u: 70.2, v: 40.6 }, directions: [15, 135], radius: 10 }],
    ['dark on bright', { apex, directions: [12, 102], radius: 8, inside: 0.05, outside: 0.8 }],
    ['rounded with noise', { apex, directions: [12, 102], radius: 8, noise: 5 }],
    ['low contrast with noise', { apex, directions: [20, 95], radius: 8, noise: 3, inside: 0.3, outside: 0.2 }],
  ])('is within 0.1 px of the intersection: %s', (_, scene) => {
    expect(cornerError(scene, 20, 75)).toBeLessThan(0.1)
  })

  it('has no corner for near-parallel edges', () => {
    const edge: EdgeSegment = { from: { u: 0, v: 0 }, to: { u: 100, v: 0 } }
    expect(cornerFromEdges([edge, { from: { u: 0, v: 5 }, to: { u: 100, v: 9 } }])).toBeNull()
  })
})

describe('fitEdgeToStroke', () => {
  const scene: Scene = { apex: { u: 50, v: 50 }, directions: [10, 100], radius: 0 }
  const image = render(scene)

  it('finds the same line again from its own segment', () => {
    const first = fitEdgeToStroke(image, strokeAlong(scene, 0, 20, 75))!
    const again = fitEdgeToStroke(image, first.segment)!
    expect(again.segment.from.u).toBeCloseTo(first.segment.from.u, 2)
    expect(again.segment.to.v).toBeCloseTo(first.segment.to.v, 2)
  })

  it('finds nothing where the image is flat', () => {
    expect(fitEdgeToStroke(image, { from: { u: 20, v: 20 }, to: { u: 20, v: 40 } })).toBeNull()
  })

  it('finds nothing in noise alone', () => {
    const noisy = render({ ...scene, inside: 0.3, outside: 0.3, noise: 5 })
    expect(fitEdgeToStroke(noisy, { from: { u: 80, v: 80 }, to: { u: 130, v: 90 } })).toBeNull()
  })

  it('finds nothing outside the image or for a stroke too short to have a direction', () => {
    expect(fitEdgeToStroke(image, { from: { u: -50, v: 20 }, to: { u: -50, v: 80 } })).toBeNull()
    expect(fitEdgeToStroke(image, { from: { u: 80, v: 55 }, to: { u: 83, v: 55 } })).toBeNull()
  })
})
