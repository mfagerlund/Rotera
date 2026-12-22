/** Circles in the constraint system: clicks are points with one free angle, and all gradients are the numeric ones. */
import { Circle, type CircleNormal } from '../../entities/circle'
import { Line } from '../../entities/line'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { createMarker } from '../../calibration/apply-marker'
import { cameraPoseOf } from '../camera-pose'
import { nearestAngle, projectCircle } from '../circle-geometry'
import type { CircleShape } from '../circle-geometry'
import { ConstraintSystem } from '../constraint-system'
import { markerCornerPositions } from '../marker-pose'
import { expectNumericGradients, lookAt, noiseOf, type Vec3 } from './synthetic-photos'

function camera(eye: Vec3): Viewpoint {
  const view = Viewpoint.create('V', 'V.png', '', 1000, 800, {
    focalLength: 1000, principalPointX: 500, principalPointY: 400, position: eye, rotation: lookAt(eye, [0, 2, 0]),
  })
  view.radialDistortion = [0.05, -0.02, 0]
  return view
}

function clickOutline(circle: Circle, shape: CircleShape, view: Viewpoint, count: number, noise: () => number): void {
  projectCircle(shape, cameraPoseOf(view), count).slice(0, count).forEach(pixel => {
    if (!pixel) throw new Error('Behind the camera')
    circle.addClick(view, pixel[0] + noise(), pixel[1] + noise())
  })
}

function at(name: string, xyz: Vec3): WorldPoint {
  return WorldPoint.create(name, { lockedXyz: [null, null, null], optimizedXyz: xyz })
}

/** A system with one circle of radius 2 and normal `normal` around `center`, clicked in one photo. */
function systemWith(center: WorldPoint, normalAlong: CircleNormal, normal: Vec3, knownRadius: number | null) {
  const circle = Circle.create('C', center, normalAlong)
  circle.setKnownRadius(knownRadius)
  circle.setOptimized(normal, 2)
  const view = camera([3, 9, 12])
  if (!center.optimizedXyz) throw new Error('No center')
  clickOutline(circle, { center: center.optimizedXyz, normal, radius: 2 }, view, 7, noiseOf(4))
  const system = new ConstraintSystem()
  system.addCamera(view)
  system.addCircle(circle)
  return { system, circle, view }
}

describe('nearestAngle', () => {
  it('finds the point of the circle under the pixel', () => {
    const shape: CircleShape = { center: [1, 0, 1], normal: [0.2, 0.9, -0.1], radius: 1.5 }
    const pose = cameraPoseOf(camera([3, 9, 12]))
    projectCircle(shape, pose, 11).slice(0, 11).forEach((pixel, i) => {
      if (!pixel) throw new Error('Behind the camera')
      const found = nearestAngle(shape, pose, pixel)
      expect(found?.squaredDistance).toBeLessThan(1e-3)
      expect(Math.cos((found?.angle ?? NaN) - (2 * Math.PI * i) / 11)).toBeCloseTo(1, 6)
    })
  })
})

describe('circle gradients', () => {
  it('match numerically for a free normal and radius', () => {
    const center = at('O', [0, 1, 0])
    const { system } = systemWith(center, null, [0.36, 0.8, 0.48], null)
    system.addPoint(center)
    const built = system.buildAnalyticalProviders()
    expect(built.providers.filter(p => p.owner && 'curve' in (p.owner.entity as object))).toHaveLength(14)
    expect(built.layout.circles[0].normalIndices).not.toBeNull()
    expectNumericGradients(built)
  })

  it('match numerically along a line, for two circles with one radius', () => {
    const [a, b] = [at('A', [0, 0, 0]), at('B', [0.5, 4, 0.3])]
    const axis = Line.create('AB', a, b)
    const { system, circle, view } = systemWith(a, axis, [0.5, 4, 0.3], null)
    const top = Circle.create('Top', b, axis)
    top.setSameRadiusAs(circle)
    clickOutline(top, { center: [0.5, 4, 0.3], normal: [0.5, 4, 0.3], radius: 2 }, view, 5, noiseOf(4))
    system.addPoint(a)
    system.addPoint(b)
    system.addCircle(top)
    const { providers, layout } = system.buildAnalyticalProviders()
    // Two centers, a camera pose, one radius, and an angle per click
    expect(layout.numVariables).toBe(6 + 7 + 1 + 7 + 5)
    expectNumericGradients({ providers, layout })
  })

  it('match numerically around the corner of a marker, with a world axis and a known radius', () => {
    const project = Project.create('P')
    createMarker(project, 1, 'floor', 'cm')
    const marker = createMarker(project, 2, 'floor', 'cm')
    const positions = markerCornerPositions({ position: [1, 0, 0], rotation: [0.8, 0, 0.6, 0] }, marker.size)
    marker.corners.forEach((corner, i) => { corner.optimizedXyz = positions[i] })
    const { system } = systemWith(marker.corners[2], 'y', [0, 1, 0], 2)
    marker.corners.forEach(corner => system.addPoint(corner))
    system.addMarker(marker)
    expectNumericGradients(system.buildAnalyticalProviders())
  })
})

describe('circle solve', () => {
  it('moves a disturbed circle back onto its clicks', () => {
    const center = at('O', [0, 1, 0])
    const normal: Vec3 = [0.36, 0.8, 0.48]
    const { system, circle, view } = systemWith(center, null, normal, 2)
    for (const click of [...circle.clicks]) circle.removeClick(click)
    clickOutline(circle, { center: [0, 1, 0], normal, radius: 2 }, view, 9, () => 0)
    center.optimizedXyz = [0.3, 0.8, -0.2]
    circle.setOptimized([0.5, 0.8, 0.3], null)
    view.isPoseLocked = true
    system.addPoint(center)
    system.solve()
    center.optimizedXyz.forEach((v, i) => expect(v).toBeCloseTo([0, 1, 0][i], 4))
    circle.normal?.forEach((v, i) => expect(v).toBeCloseTo(normal[i], 4))
    for (const click of circle.clicks) {
      expect(Math.hypot(...click.lastResiduals)).toBeLessThan(1e-3)
      expect(click.optimizedXyz).not.toBeNull()
    }
  })

  it('leaves out a circle that has nothing to start from', () => {
    const center = at('O', [0, 1, 0])
    const { system, circle } = systemWith(center, null, [0, 1, 0], null)
    circle.setOptimized(null, null)
    system.addPoint(center)
    expect(system.buildAnalyticalProviders().layout.circles).toHaveLength(0)
  })
})
