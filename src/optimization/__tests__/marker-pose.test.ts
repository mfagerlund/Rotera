/** An ArUco marker is solved as a rigid square: a pose and a known size, with the corners derived from them. */
import { ArucoMarker } from '../../entities/aruco-marker'
import { Circle } from '../../entities/circle'
import { AngleConstraint } from '../../entities/constraints/angle-constraint'
import { CoplanarPointsConstraint } from '../../entities/constraints/coplanar-points-constraint'
import { DistanceConstraint } from '../../entities/constraints/distance-constraint'
import { ImagePoint } from '../../entities/imagePoint'
import { Line } from '../../entities/line'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { createMarker } from '../../calibration/apply-marker'
import { distance } from '../../utils/vec3'
import { projectPointToPixel } from '../analytical/project-point-plain'
import { ConstraintSystem } from '../constraint-system'
import { fitMarkerPose, markerCornerPositions, seedMarkerPoses } from '../marker-pose'
import type { MarkerPose } from '../marker-pose'
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { clickOutline, expectNumericGradients, lookAt, noiseOf, type Vec3, type Vec4 } from './synthetic-photos'

const FOCAL = 1000
const INTRINSICS = { fx: FOCAL, fy: FOCAL, cx: 500, cy: 400, k1: 0, k2: 0, k3: 0, p1: 0, p2: 0 }
const EYES: Vec3[] = [[-14, 14, 16], [3, 16, 20], [18, 13, 14]]
const POSE: MarkerPose = { position: [4, 2, 1], rotation: unit([0.8, -0.45, 0.3, 0.2]) }

function unit(q: Vec4): Vec4 {
  const length = Math.hypot(...q)
  return [q[0] / length, q[1] / length, q[2] / length, q[3] / length]
}

/** A photo from `eye`; `known` puts the solved camera where the photo was really taken. */
function addPhoto(project: Project, name: string, eye: Vec3, truth: Map<WorldPoint, Vec3>, noise: () => number, known = false, target: Vec3 = [1, 1, -1]): Viewpoint {
  const rotation = lookAt(eye, target)
  const view = Viewpoint.create(name, `${name}.png`, '', 1000, 800, {
    focalLength: FOCAL, principalPointX: 500, principalPointY: 400,
    ...(known ? { position: eye, rotation } : {}),
  })
  project.addViewpoint(view)
  for (const [point, position] of truth) {
    const pixel = projectPointToPixel(position, eye, rotation, INTRINSICS)
    if (!pixel) throw new Error('Point behind the camera')
    const imagePoint = ImagePoint.create(point, view, pixel[0] + noise(), pixel[1] + noise())
    point.addImagePoint(imagePoint)
    view.addImagePoint(imagePoint)
    project.addImagePoint(imagePoint)
  }
  return view
}

function centimetreProject(): Project {
  const project = Project.create('P')
  project.worldUnit = 'cm'
  return project
}

function markerTruth(marker: ArucoMarker, pose: MarkerPose, edge = marker.size): Array<[WorldPoint, Vec3]> {
  if (edge === null) throw new Error('No size')
  const positions = markerCornerPositions(pose, edge)
  return marker.corners.map((corner, i): [WorldPoint, Vec3] => [corner, positions[i]])
}

function anchorTruth(marker: ArucoMarker): Array<[WorldPoint, Vec3]> {
  return marker.corners.map((corner): [WorldPoint, Vec3] => {
    const [x, y, z] = corner.lockedXyz
    if (x === null || y === null || z === null) throw new Error('Not an anchor')
    return [corner, [x, y, z]]
  })
}

function solved(point: WorldPoint): Vec3 {
  if (!point.optimizedXyz) throw new Error(`${point.name} is not solved`)
  return point.optimizedXyz
}

/** All sides equal, right angles, and the edge `marker.size` when it is known; returns the edge. */
function expectRigidSquare(marker: ArucoMarker): number {
  const [tl, tr, br, bl] = marker.corners.map(solved)
  const edge = marker.size ?? distance(tl, tr)
  for (const side of [distance(tl, tr), distance(tr, br), distance(br, bl), distance(bl, tl)]) {
    expect(side).toBeCloseTo(edge, 6)
  }
  expect(distance(tl, br)).toBeCloseTo(edge * Math.SQRT2, 6)
  return edge
}

describe('fitMarkerPose', () => {
  it('recovers the pose of an exact square, whatever its size', () => {
    const { position, rotation } = fitMarkerPose(markerCornerPositions(POSE, 3))
    position.forEach((v, i) => expect(v).toBeCloseTo(POSE.position[i], 9))
    const sign = Math.sign(rotation[0] * POSE.rotation[0])
    rotation.forEach((v, i) => expect(sign * v).toBeCloseTo(POSE.rotation[i], 9))
  })
})

describe('marker corners in the constraint system', () => {
  it.each([10, null])('has the numeric gradient for every residual on them, with size %s', size => {
    const project = centimetreProject()
    createMarker(project, 1, 5, 'floor')
    const marker = createMarker(project, 2, size, 'floor')
    const truth = markerTruth(marker, POSE, 10)
    truth.forEach(([corner, position]) => { corner.optimizedXyz = position })
    const [tl, tr, br, bl] = marker.corners
    const free = WorldPoint.create('F', { lockedXyz: [null, null, null], optimizedXyz: [1, 5, 2] })
    // Off by some pixels, so that no residual sits at zero
    const view = addPhoto(project, 'V', EYES[1], new Map(truth), noiseOf(5), true)

    const system = new ConstraintSystem()
    for (const point of [...marker.corners, free]) system.addPoint(point)
    system.addMarker(marker)
    system.addCamera(view)
    view.imagePoints.forEach(imagePoint => system.addImagePoint(imagePoint as ImagePoint))
    system.addLine(Line.create('L', tl, free, { direction: 'x', targetLength: 3 }))
    system.addConstraint(DistanceConstraint.create('D', br, free, 2))
    system.addConstraint(AngleConstraint.create('A', tr, free, bl, 70))
    system.addConstraint(CoplanarPointsConstraint.create('C', [tl, tr, br, free]))

    const { providers, layout } = system.buildAnalyticalProviders()
    const pose = layout.markerPoses[0]
    const onMarker = providers.filter(p => p.variableIndices.some(i => pose.positionIndices.includes(i)))
    expect(onMarker.length).toBeGreaterThanOrEqual(8 + 3 + 1 + 1 + 1)
    expectNumericGradients({ providers, layout })
  })

  it('keeps the marker size whatever the length of its quaternion', () => {
    const project = centimetreProject()
    createMarker(project, 1, 5, 'floor')
    const marker = createMarker(project, 2, 10, 'floor')
    markerTruth(marker, POSE).forEach(([corner, position]) => { corner.optimizedXyz = position })
    const system = new ConstraintSystem()
    marker.corners.forEach(corner => system.addPoint(corner))
    system.addMarker(marker)

    const { layout } = system.buildAnalyticalProviders()
    const variables = Float64Array.from(layout.initialValues)
    layout.markerPoses[0].rotationIndices.forEach(i => { variables[i] *= 1.3 })
    const [tl, tr] = marker.corners.map(corner => layout.getWorldPointGetter(corner)(variables))
    expect(distance([tl.x, tl.y, tl.z], [tr.x, tr.y, tr.z])).toBeCloseTo(10, 9)
  })
})

describe('seedMarkerPoses', () => {
  it('finds the marker from placed photos, without a starting position', () => {
    const project = centimetreProject()
    createMarker(project, 1, 5, 'floor')
    const marker = createMarker(project, 2, 10, 'floor')
    const truth = new Map(markerTruth(marker, POSE))
    const views = EYES.slice(0, 2).map((eye, i) => addPhoto(project, `V${i}`, eye, truth, noiseOf(0.3), true))

    seedMarkerPoses(project.arucoMarkers, new Set(views))
    expectRigidSquare(marker)
    for (const [corner, position] of truth) expect(distance(solved(corner), position)).toBeLessThan(0.3)
  })
})

describe('optimizeProject with ArUco markers', () => {
  it('places a second marker as a rigid square relative to the anchor', async () => {
    const project = centimetreProject()
    const anchor = createMarker(project, 1, 5, 'floor')
    const second = createMarker(project, 1, 5, 'floor')
    const lid = WorldPoint.create('Lid', { lockedXyz: [null, null, null] })
    project.addWorldPoint(lid)
    const truth = new Map([...anchorTruth(anchor), ...markerTruth(second, POSE), [lid, [0, 4, -2]] as [WorldPoint, Vec3]])
    const noise = noiseOf(0.3)
    EYES.forEach((eye, i) => addPhoto(project, `V${i}`, eye, truth, noise))

    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.camerasExcluded ?? []).toEqual([])
    expect(result.rmsReprojectionError).toBeLessThan(0.5)
    expectRigidSquare(second)
    for (const [point, position] of truth) expect(distance(solved(point), position)).toBeLessThan(0.1)
  })

  it('solves with the size a marker is given later', async () => {
    const project = centimetreProject()
    const anchor = createMarker(project, 1, 5, 'floor')
    const second = createMarker(project, 2, 10, 'floor')
    anchor.setSize(4.8)
    second.setSize(9.6)
    const truth = new Map([...anchorTruth(anchor), ...markerTruth(second, POSE)])
    anchor.setSize(5)
    second.setSize(10)
    EYES.forEach((eye, i) => addPhoto(project, `V${i}`, eye, truth, () => 0))
    await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expectRigidSquare(second)

    anchor.setSize(4.8)
    second.setSize(9.6)
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.01)
    expectRigidSquare(second)
    for (const [point, position] of truth) expect(distance(solved(point), position)).toBeLessThan(0.01)
  })

  it('takes the scale from a marker when nothing else gives one', async () => {
    const project = centimetreProject()
    const first = createMarker(project, 1, 5, 'floor')
    const second = createMarker(project, 2, 10, 'floor')
    const truth = new Map([...anchorTruth(first), ...markerTruth(second, POSE)])
    const extra: Vec3[] = [[0, 0, 0], [7, 0, 0], [0, 5, 0], [7, 5, -4], [0, 0, -8], [6, 1, -7]]
    extra.forEach((position, i) => {
      const point = WorldPoint.create(`P${i}`, { lockedXyz: i === 0 ? [0, 0, 0] : [null, null, null] })
      project.addWorldPoint(point)
      truth.set(point, position)
    })
    first.corners.forEach(corner => { corner.lockedXyz = [null, null, null] })
    EYES.forEach((eye, i) => addPhoto(project, `V${i}`, eye, truth, () => 0))

    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.5)
    expectRigidSquare(first)
    expectRigidSquare(second)
    const points = [...truth.keys()]
    const [a, b] = [points[9], points[12]]
    const expected = distance(truth.get(a) as Vec3, truth.get(b) as Vec3)
    expect(distance(solved(a), solved(b)) / expected).toBeCloseTo(1, 2)
  })

  it('keeps a coordinate that is locked on one corner of a free marker', async () => {
    const project = centimetreProject()
    const anchor = createMarker(project, 1, 5, 'floor')
    const second = createMarker(project, 2, 10, 'floor')
    const truth = new Map([...anchorTruth(anchor), ...markerTruth(second, POSE)])
    const locked = (truth.get(second.corners[0]) as Vec3)[1]
    second.corners[0].lockedXyz = [null, locked, null]
    const noise = noiseOf(0.3)
    EYES.forEach((eye, i) => addPhoto(project, `V${i}`, eye, truth, noise))

    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.5)
    expect(solved(second.corners[0])[1]).toBe(locked)
    for (const [point, position] of truth) expect(distance(solved(point), position)).toBeLessThan(0.1)
  })

  // A can on a printed sheet: a ring of flat markers, the anchored one in a single photo

  it('solves circles on one axis among markers, the anchored one in a single photo and none clicked at the table', async () => {
    const noise = noiseOf(0.1)
    const project = centimetreProject()
    const flat = anchorTruth(createMarker(project, 1, 3, 'floor'))
    const middle: Vec3 = [2, 0, -12]
    const ring = [51, 103, 154, 206, 257, 309].map((degrees, i) => {
      const angle = degrees * Math.PI / 180
      const shift: Vec3 = [middle[0] + 11 * Math.sin(angle), 0, middle[2] + 11 * Math.cos(angle)]
      const marker = createMarker(project, i + 2, 3, 'floor')
      return marker.corners.map((corner, c): [WorldPoint, Vec3] => [corner, flat[c][1].map((v, k) => v + shift[k]) as Vec3])
    })
    const photos: Array<{ eye: Vec3; seen: Array<[WorldPoint, Vec3]> }> = [
      { eye: [-14, 26, 8], seen: [flat, ring[0], ring[4], ring[5]].flat() },
      { eye: [22, 24, 6], seen: [ring[0], ring[1], ring[2], ring[5]].flat() },
      { eye: [-12, 25, -34], seen: [ring[2], ring[3], ring[4], ring[5]].flat() },
    ]
    const views = photos.map(({ eye, seen }, i) => {
      const view = addPhoto(project, `V${i}`, eye, new Map(seen), noise, false, middle)
      view.focalLength = 1300
      // From a circle of cameras round an upright axis, a free principal point trades height for focal length
      view.isPossiblyCropped = false
      return { view, pose: { position: eye, rotation: lookAt(eye, middle), intrinsics: INTRINSICS } }
    })

    const [base, shoulder, top] = (['Base', 'Shoulder', 'Top'] as const).map(name => {
      const point = WorldPoint.create(name, { lockedXyz: [null, name === 'Base' ? 0 : null, null] })
      project.addWorldPoint(point)
      return point
    })
    const axis = Line.create('Axis', base, shoulder, { direction: 'y' })
    project.addLine(axis)
    axis.addCoincidentPoint(top)
    const circles = ([[shoulder, 10, 3.3], [top, 11, 2.8]] as const).map(([center, height, radius]) => {
      const circle = Circle.create(center.name, center, axis)
      project.addCircle(circle)
      const shape = { center: [middle[0], height, middle[2]] as Vec3, normal: [0, 1, 0] as Vec3, radius }
      for (const { view, pose } of views) clickOutline(circle, shape, view, 9, noise, pose)
      return { circle, height, radius }
    })

    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.5)
    expect(distance(solved(base), middle)).toBeLessThan(0.05)
    for (const { circle, height, radius } of circles) {
      expect(Math.abs(solved(circle.center)[1] - height)).toBeLessThan(0.05)
      expect(Math.abs((circle.radius ?? 0) - radius)).toBeLessThan(0.03)
    }
  })
})

describe('optimizeProject with ArUco markers of unknown size', () => {
  const EDGE = 4.8
  const SHEET: MarkerPose = { position: [-EDGE / 2, 0, -EDGE / 2], rotation: fitMarkerPose([
    [-EDGE, 0, -EDGE], [0, 0, -EDGE], [0, 0, 0], [-EDGE, 0, 0],
  ]).rotation }

  /** A first marker without a size, standing at 1 cm until told better, and two points beside it. */
  function unsizedAnchorProject(noise = 0) {
    const project = centimetreProject()
    const anchor = createMarker(project, 9, null, 'floor')
    const [a, b] = ['A', 'B'].map(name => WorldPoint.create(name, { lockedXyz: [null, null, null] }))
    project.addWorldPoint(a)
    project.addWorldPoint(b)
    const truth = new Map([...markerTruth(anchor, SHEET, EDGE), [a, [0, 4, -2]] as [WorldPoint, Vec3], [b, [6, 1, -7]] as [WorldPoint, Vec3]])
    const photograph = () => {
      const noiseSource = noiseOf(noise)
      return EYES.map((eye, i) => addPhoto(project, `V${i}`, eye, truth, noiseSource))
    }
    return { project, anchor, a, b, truth, photograph }
  }

  function expectTruth(truth: Map<WorldPoint, Vec3>, tolerance: number): void {
    for (const [point, position] of truth) expect(distance(solved(point), position)).toBeLessThan(tolerance)
  }

  it('solves the shape alone, with an edge of 1 unit, and says that the scale is unknown', async () => {
    const { project, anchor, truth, photograph } = unsizedAnchorProject()
    photograph()
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.scaleUnknown).toBe(true)
    expect(result.rmsReprojectionError).toBeLessThan(0.01)
    expect(expectRigidSquare(anchor)).toBeCloseTo(1, 6)
    for (const [point, position] of truth) {
      solved(point).forEach((value, axis) => expect(value * EDGE).toBeCloseTo(position[axis], 2))
    }
  })

  it('recovers the scale from one known distance, and again when it changes', async () => {
    const { project, anchor, a, b, truth, photograph } = unsizedAnchorProject(0.3)
    photograph()
    const known = distance(truth.get(a) as Vec3, truth.get(b) as Vec3)
    const line = Line.create('AB', a, b, { targetLength: known })
    project.addLine(line)
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.scaleUnknown).toBe(false)
    expect(result.rmsReprojectionError).toBeLessThan(0.5)
    expect(Math.abs(expectRigidSquare(anchor) - EDGE)).toBeLessThan(0.05)
    expect(anchor.size).toBeNull()
    expectTruth(truth, 0.1)

    line.targetLength = 2 * known
    await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(Math.abs(expectRigidSquare(anchor) - 2 * EDGE)).toBeLessThan(0.1)
  })

  it.each<[string, (setup: ReturnType<typeof unsizedAnchorProject>) => void | ((views: Viewpoint[]) => void)]>([
    ['a distance constraint', ({ project, a, b, truth }) => {
      project.addConstraint(DistanceConstraint.create('AB', a, b, distance(truth.get(a) as Vec3, truth.get(b) as Vec3)))
    }],
    ['a locked point', ({ b }) => { b.lockedXyz = [6, 1, -7] }],
    ['a second marker of known size', ({ project, truth }) => {
      markerTruth(createMarker(project, 2, 10, 'floor'), POSE).forEach(([corner, position]) => truth.set(corner, position))
    }],
    ['a circle of known radius', ({ project, b, truth }) => {
      const circle = Circle.create('Lid', b)
      circle.setKnownRadius(2)
      project.addCircle(circle)
      return views => views.forEach((view, i) => clickOutline(
        circle, { center: truth.get(b) as Vec3, normal: [0, 1, 0], radius: 2 }, view, 8, () => 0,
        { position: EYES[i], rotation: lookAt(EYES[i], [1, 1, -1]), intrinsics: INTRINSICS }
      ))
    }],
  ])('recovers the scale from %s', async (_, addSource) => {
    const setup = unsizedAnchorProject()
    const mark = addSource(setup)
    const views = setup.photograph()
    mark?.(views)
    const result = await optimizeProject(setup.project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.scaleUnknown).toBe(false)
    expect(result.rmsReprojectionError).toBeLessThan(0.05)
    expect(expectRigidSquare(setup.anchor)).toBeCloseTo(EDGE, 2)
    expectTruth(setup.truth, 0.02)
  })

  it('finds the edge of a later marker without a size', async () => {
    const project = centimetreProject()
    const anchor = createMarker(project, 1, 5, 'floor')
    const second = createMarker(project, 9, null, 'floor')
    const truth = new Map([...anchorTruth(anchor), ...markerTruth(second, POSE, 7.3)])
    const noise = noiseOf(0.3)
    EYES.forEach((eye, i) => addPhoto(project, `V${i}`, eye, truth, noise))
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.scaleUnknown).toBeUndefined()
    expect(result.rmsReprojectionError).toBeLessThan(0.5)
    expect(Math.abs(expectRigidSquare(second) - 7.3)).toBeLessThan(0.05)
    expectTruth(truth, 0.1)
  })
})
