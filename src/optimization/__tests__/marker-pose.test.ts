/** An ArUco marker is solved as a rigid square: a pose and a known size, with the corners derived from them. */
import { ArucoMarker } from '../../entities/aruco-marker'
import { AngleConstraint } from '../../entities/constraints/angle-constraint'
import { CoplanarPointsConstraint } from '../../entities/constraints/coplanar-points-constraint'
import { DistanceConstraint } from '../../entities/constraints/distance-constraint'
import { ImagePoint } from '../../entities/imagePoint'
import { Line } from '../../entities/line'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { createMarker } from '../../calibration/apply-marker'
import { cross, distance, normalize, subtract } from '../../utils/vec3'
import { projectPointToPixel } from '../analytical/project-point-plain'
import { ConstraintSystem } from '../constraint-system'
import { fitMarkerPose, markerCornerPositions, seedMarkerPoses } from '../marker-pose'
import type { MarkerPose } from '../marker-pose'
import { matrixToQuaternion } from '../math-utils-common'
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'

type Vec3 = [number, number, number]
type Vec4 = [number, number, number, number]

const FOCAL = 1000
const INTRINSICS = { fx: FOCAL, fy: FOCAL, cx: 500, cy: 400, k1: 0, k2: 0, k3: 0, p1: 0, p2: 0 }
const EYES: Vec3[] = [[-14, 14, 16], [3, 16, 20], [18, 13, 14]]
const POSE: MarkerPose = { position: [4, 2, 1], rotation: unit([0.8, -0.45, 0.3, 0.2]) }

function unit(q: Vec4): Vec4 {
  const length = Math.hypot(...q)
  return [q[0] / length, q[1] / length, q[2] / length, q[3] / length]
}

function lookAt(eye: Vec3, target: Vec3): Vec4 {
  const forward = normalize(subtract(target, eye))
  const right = normalize(cross(forward, [0, 1, 0]))
  return matrixToQuaternion([right, cross(forward, right), forward])
}

/** A photo from `eye`; `known` puts the solved camera where the photo was really taken. */
function addPhoto(project: Project, name: string, eye: Vec3, truth: Map<WorldPoint, Vec3>, noise: () => number, known = false): Viewpoint {
  const rotation = lookAt(eye, [1, 1, -1])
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

/** Repeatable noise, uniform within +-`amplitude` pixels. */
function noiseOf(amplitude: number): () => number {
  let state = 7
  return () => {
    state = (state * 48271) % 2147483647
    return amplitude * (2 * state / 2147483647 - 1)
  }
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
    const variables = Float64Array.from(layout.initialValues, (v, i) => v + 0.01 * Math.sin(i + 1))
    const pose = layout.markerPoses[0]
    const onMarker = providers.filter(p => p.variableIndices.some(i => pose.positionIndices.includes(i)))
    expect(onMarker.length).toBeGreaterThanOrEqual(8 + 3 + 1 + 1 + 1)
    for (const provider of providers) {
      expect(Math.max(...provider.variableIndices)).toBeLessThan(layout.numVariables)
      const gradient = provider.computeGradient(variables)
      provider.variableIndices.forEach((index, i) => {
        if (index < 0) return
        const step = 1e-5 * Math.max(1, Math.abs(variables[index]))
        const at = (value: number) => provider.computeResidual(Object.assign(variables.slice(), { [index]: value }))
        const numeric = (at(variables[index] + step) - at(variables[index] - step)) / (2 * step)
        expect(Math.abs(gradient[i] - numeric)).toBeLessThan(1e-4 * Math.max(1, Math.abs(numeric)))
      })
    }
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
      EYES.forEach((eye, i) => addPhoto(project, `V${i}`, eye, truth, noiseSource))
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

  it.each<[string, (setup: ReturnType<typeof unsizedAnchorProject>) => void]>([
    ['a distance constraint', ({ project, a, b, truth }) => {
      project.addConstraint(DistanceConstraint.create('AB', a, b, distance(truth.get(a) as Vec3, truth.get(b) as Vec3)))
    }],
    ['a locked point', ({ b }) => { b.lockedXyz = [6, 1, -7] }],
    ['a second marker of known size', ({ project, truth }) => {
      markerTruth(createMarker(project, 2, 10, 'floor'), POSE).forEach(([corner, position]) => truth.set(corner, position))
    }],
  ])('recovers the scale from %s', async (_, addSource) => {
    const setup = unsizedAnchorProject()
    addSource(setup)
    setup.photograph()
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
