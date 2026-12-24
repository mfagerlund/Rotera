import type { CornerEdges, EdgeSegment } from '../../entities/imagePoint'
import { cornerFromEdges, fitEdgeToStroke } from '../edge-line-fit'
import { render, unit, type Scene } from './wedge-test-helpers'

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
