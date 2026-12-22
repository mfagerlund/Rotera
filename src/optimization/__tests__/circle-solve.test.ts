/** Whole projects with circles, photographed by known cameras: what optimizeProject makes of them. */
import { Circle } from '../../entities/circle'
import { ImagePoint } from '../../entities/imagePoint'
import { Line } from '../../entities/line'
import { Project } from '../../entities/project'
import { createMarker } from '../../calibration/apply-marker'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { distance, dot } from '../../utils/vec3'
import { projectPointToPixel } from '../analytical/project-point-plain'
import type { CameraPose } from '../camera-pose'
import type { CircleShape } from '../circle-geometry'
import { circleViews } from '../circle-view'
import { checkOptimizationReadiness } from '../optimization-readiness'
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { clickOutline, lookAt, noiseOf, type Vec3 } from './synthetic-photos'

const FOCAL = 1300
const RADIUS = 3.3
const HEIGHT = 11.5
const UP: Vec3 = [0, 1, 0]
const EYES: Vec3[] = [[4, 17, 21], [-20, 15, 8], [15, 20, -13]]

type Lock = [number | null, number | null, number | null]

/** A photo that knows neither its focal length nor its place, and the camera it was really taken with. */
function addPhoto(project: Project, name: string, eye: Vec3): { view: Viewpoint; truth: CameraPose } {
  const view = Viewpoint.create(name, `${name}.png`, '', 1000, 800, { principalPointX: 500, principalPointY: 400 })
  project.addViewpoint(view)
  const intrinsics = { fx: FOCAL, fy: FOCAL, cx: 500, cy: 400, k1: 0, k2: 0, k3: 0, p1: 0, p2: 0 }
  return { view, truth: { position: eye, rotation: lookAt(eye, [0, 5, 0]), intrinsics } }
}

function addPoint(project: Project, name: string, lockedXyz: Lock): WorldPoint {
  const point = WorldPoint.create(name, { lockedXyz })
  project.addWorldPoint(point)
  return point
}

function clickPoint(project: Project, point: WorldPoint, xyz: Vec3, photo: ReturnType<typeof addPhoto>, noise: () => number): void {
  const { position, rotation, intrinsics } = photo.truth
  const pixel = projectPointToPixel(xyz, position, rotation, intrinsics)
  if (!pixel) throw new Error('Point behind the camera')
  const imagePoint = ImagePoint.create(point, photo.view, pixel[0] + noise(), pixel[1] + noise())
  point.addImagePoint(imagePoint)
  photo.view.addImagePoint(imagePoint)
  project.addImagePoint(imagePoint)
}

/** A can on the origin: two circles on the ends of a vertical line, the diameter known and the height not. */
function canProject(eyes: Vec3[], noise: () => number) {
  const project = Project.create('Can')
  const base = addPoint(project, 'Base', [0, 0, 0])
  const top = addPoint(project, 'Top', [null, null, null])
  const axis = Line.create('Axis', base, top, { direction: 'y' })
  project.addLine(axis)
  const bottomRim = Circle.create('Bottom rim', base, axis)
  bottomRim.setKnownRadius(RADIUS)
  const topRim = Circle.create('Top rim', top, axis)
  topRim.setSameRadiusAs(bottomRim)
  project.addCircle(bottomRim)
  project.addCircle(topRim)
  const photos = eyes.map((eye, i) => addPhoto(project, `V${i}`, eye))
  for (const { view, truth } of photos) {
    clickOutline(bottomRim, { center: [0, 0, 0], normal: UP, radius: RADIUS }, view, 9, noise, truth)
    clickOutline(topRim, { center: [0, HEIGHT, 0], normal: UP, radius: RADIUS }, view, 9, noise, truth)
  }
  return { project, top, bottomRim, topRim, photos }
}

function expectCamera({ view, truth }: ReturnType<typeof addPhoto>, slack: number): void {
  expect(Math.abs(view.focalLength / FOCAL - 1)).toBeLessThan(slack)
  expect(distance(view.position, truth.position)).toBeLessThan(slack * Math.hypot(...truth.position))
  // |dot| of unit quaternions is the cosine of half the angle between them
  const turned = Math.abs(view.rotation.reduce((sum, q, i) => sum + q * truth.rotation[i], 0))
  expect(2 * Math.acos(Math.min(1, turned))).toBeLessThan(slack)
}

describe('circleViews', () => {
  it('has the true circle among its two candidates', () => {
    const { bottomRim, photos: [{ view, truth }] } = canProject(EYES.slice(0, 1), () => 0)
    view.focalLength = FOCAL
    const views = circleViews(bottomRim.clicks.in(view), view)
    expect(views).toHaveLength(2)
    // Straight down onto the plane of the circle, in units of its radius
    const heights = views.map(({ center, normal }) => Math.abs(dot(center, normal)) * RADIUS)
    const distances = views.map(({ center }) => Math.hypot(...center) * RADIUS)
    distances.forEach(d => expect(d).toBeCloseTo(Math.hypot(...truth.position), 3))
    expect(Math.min(...heights.map(h => Math.abs(h - truth.position[1])))).toBeLessThan(1e-3)
  })

  it('has none for four clicks', () => {
    const { bottomRim, photos: [{ view }] } = canProject(EYES.slice(0, 1), () => 0)
    expect(circleViews(bottomRim.clicks.in(view).slice(0, 4), view)).toEqual([])
  })
})

describe('optimizeProject with circles', () => {
  const MARK: Vec3 = [0, 0, RADIUS]

  it.each(EYES.map(eye => [eye]))('finds the camera of one photo of a can of known diameter, from %p', async eye => {
    const { project, top, photos } = canProject([eye], () => 0)
    // Turning the can on its axis changes no outline, so one known point off the axis holds it
    clickPoint(project, addPoint(project, 'Mark', [...MARK]), MARK, photos[0], () => 0)
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.01)
    expectCamera(photos[0], 1e-3)
    expect(top.optimizedXyz?.[1]).toBeCloseTo(HEIGHT, 2)
  })

  it('finds it from clicks that are half a pixel off', async () => {
    const noise = noiseOf(0.5)
    const { project, top, photos } = canProject(EYES.slice(0, 1), noise)
    clickPoint(project, addPoint(project, 'Mark', [...MARK]), MARK, photos[0], noise)
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.6)
    expectCamera(photos[0], 0.05)
    expect(Math.abs((top.optimizedXyz?.[1] ?? NaN) / HEIGHT - 1)).toBeLessThan(0.03)
  })

  it('finds it when only the top has a known diameter and only the bottom a known place', async () => {
    const { project, bottomRim, topRim, top, photos } = canProject(EYES.slice(0, 1), () => 0)
    topRim.setSameRadiusAs(null)
    topRim.setKnownRadius(RADIUS)
    bottomRim.setKnownRadius(null)
    clickPoint(project, addPoint(project, 'Mark', [...MARK]), MARK, photos[0], () => 0)
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.01)
    expectCamera(photos[0], 1e-3)
    expect(top.optimizedXyz?.[1]).toBeCloseTo(HEIGHT, 2)
    expect(bottomRim.radius).toBeCloseTo(RADIUS, 2)
  })

  it('finds the cameras of three photos of a can and two marks on its label', async () => {
    const noise = noiseOf(0.3)
    const { project, top, photos } = canProject(EYES, noise)
    const marks: Vec3[] = [[RADIUS * 0.6, 4, RADIUS * 0.8], [-RADIUS * 0.8, 7, RADIUS * 0.6]]
    const points = marks.map((_, i) => addPoint(project, `Mark ${i}`, [null, null, null]))
    marks.forEach((mark, i) => photos.forEach(photo => clickPoint(project, points[i], mark, photo, noise)))
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.5)
    expect(Math.abs((top.optimizedXyz?.[1] ?? NaN) - HEIGHT)).toBeLessThan(0.05)
    const solved = points.map(point => point.optimizedXyz)
    const [a, b] = solved
    if (!a || !b) throw new Error('Marks not solved')
    // Nothing says which way the can faces, so compare what a turn about its axis leaves alone
    expect(Math.abs(distance(a, b) - distance(marks[0], marks[1]))).toBeLessThan(0.05)
    photos.forEach(({ view, truth }) => {
      expect(Math.abs(view.focalLength / FOCAL - 1)).toBeLessThan(0.02)
      expect(Math.abs(view.position[1] - truth.position[1])).toBeLessThan(0.4)
      expect(Math.abs(distance(view.position, a) - distance(truth.position, marks[0]))).toBeLessThan(0.5)
    })
  })

  it.each(EYES.map(eye => [eye]))('solves one photo of a can among flat markers when only a short arc of its foot shows, from %p', async eye => {
    const project = Project.create('Can on a sheet')
    const noise = noiseOf(0.7)
    const photo = addPhoto(project, 'V', eye)
    photo.view.isPossiblyCropped = false
    const anchor = createMarker(project, 4, 3, 'floor')
    anchor.corners.forEach(corner => {
      const [x, y, z] = corner.lockedXyz
      clickPoint(project, corner, [x ?? NaN, y ?? NaN, z ?? NaN], photo, noise)
    })
    // The can stands clear of the anchor's square, with three more markers around it
    const foot: Vec3 = [6, 0, -6]
    for (const [i, [x, z]] of [[11, -8], [2, -9], [8, -1]].entries()) {
      const turn = 0.4 + i
      createMarker(project, 5 + i, 3, 'floor').corners.forEach((corner, j) => {
        const angle = turn - j * Math.PI / 2
        const reach = 3 / Math.SQRT2
        clickPoint(project, corner, [x + reach * Math.cos(angle), 0, z - reach * Math.sin(angle)], photo, noise)
      })
    }

    const base = addPoint(project, 'Base', [null, 0, null])
    const top = addPoint(project, 'Top', [null, null, null])
    const rimCenter = addPoint(project, 'Rim center', [null, null, null])
    const axis = Line.create('Axis', base, top)
    project.addLine(axis)
    axis.addCoincidentPoint(rimCenter)
    const [bottom, shoulder, rim] = [base, top, rimCenter].map(point => {
      const circle = Circle.create(`${point.name} circle`, point, axis)
      project.addCircle(circle)
      return circle
    })
    bottom.setKnownRadius(RADIUS)
    shoulder.setKnownRadius(RADIUS)
    clickOutline(shoulder, { center: [foot[0], HEIGHT, foot[2]], normal: UP, radius: RADIUS }, photo.view, 11, noise, photo.truth)
    clickOutline(rim, { center: [foot[0], HEIGHT + 1, foot[2]], normal: UP, radius: 0.9 * RADIUS }, photo.view, 14, noise, photo.truth)
    const facing = Math.atan2(eye[2] - foot[2], eye[0] - foot[0])
    for (let i = 0; i < 6; i++) {
      const angle = facing + (i - 2.5) * 0.25
      const { position, rotation, intrinsics } = photo.truth
      const pixel = projectPointToPixel(
        [foot[0] + RADIUS * Math.cos(angle), 0, foot[2] + RADIUS * Math.sin(angle)], position, rotation, intrinsics)
      if (!pixel) throw new Error('Foot behind the camera')
      bottom.clicks.add(photo.view, pixel[0] + noise(), pixel[1] + noise())
    }

    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(1)
    expectCamera(photo, 0.05)
    expect(Math.abs((rimCenter.optimizedXyz?.[1] ?? 0) - (HEIGHT + 1))).toBeLessThan(0.5)
    expect(Math.abs((rim.radius ?? 0) / (0.9 * RADIUS) - 1)).toBeLessThan(0.05)
  })

  it('solves a circle among ordinary points, its axis unknown and the scale from its diameter', async () => {
    const project = Project.create('Points and a circle')
    const truth: Vec3[] = [[0, 0, 0], [7, 0, 0], [0, 5, 0], [7, 5, -4], [0, 0, -8], [6, 1, -7], [-4, 3, 2], [3, 6, 4], [-5, 0, -3]]
    const points = truth.map((_, i) => addPoint(project, `P${i}`, i === 0 ? [0, 0, 0] : [null, null, null]))
    const shape: CircleShape = { center: [2, 3, 1], normal: [0.36, 0.8, 0.48], radius: 2.5 }
    const center = addPoint(project, 'Hub', [null, null, null])
    const circle = Circle.create('Wheel', center)
    circle.setKnownRadius(shape.radius)
    project.addCircle(circle)
    const photos = EYES.map((eye, i) => addPhoto(project, `V${i}`, eye))
    for (const photo of photos) {
      // With a free principal point, three photos of free points leave the focal length open
      photo.view.isPossiblyCropped = false
      points.forEach((point, i) => clickPoint(project, point, truth[i], photo, () => 0))
      clickOutline(circle, shape, photo.view, 8, () => 0, photo.truth)
    }
    const result = await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    expect(result.rmsReprojectionError).toBeLessThan(0.05)
    const at = (point: WorldPoint): Vec3 => {
      if (!point.optimizedXyz) throw new Error(`${point.name} not solved`)
      return point.optimizedXyz
    }
    expect(distance(at(points[1]), at(points[5]))).toBeCloseTo(distance(truth[1], truth[5]), 2)
    expect(distance(at(center), at(points[3]))).toBeCloseTo(distance(shape.center, truth[3]), 2)
    photos.forEach(({ view }) => expect(Math.abs(view.focalLength / FOCAL - 1)).toBeLessThan(1e-3))
  })
})

describe('checkOptimizationReadiness with circles', () => {
  const codesFor = (clickCount: number): string[] => {
    const { project } = canProject(EYES.slice(0, 1), () => 0)
    for (const circle of project.circles) {
      Array.from(circle.clicks).slice(clickCount).forEach(click => circle.clicks.delete(click))
    }
    return checkOptimizationReadiness(project).issues.map(issue => issue.code)
  }

  it('asks for five clicks on a circle', () => {
    expect(codesFor(5)).not.toContain('CIRCLE_CLICKS')
    expect(codesFor(4)).toContain('CIRCLE_CLICKS')
  })

  it('takes a circle of known radius as the scale', () => {
    const project = Project.create('Rim')
    const circle = Circle.create('Rim', addPoint(project, 'Hub', [null, null, null]))
    project.addCircle(circle)
    const { view, truth } = addPhoto(project, 'V', EYES[0])
    clickOutline(circle, { center: [0, 0, 0], normal: UP, radius: RADIUS }, view, 6, () => 0, truth)
    const codes = () => checkOptimizationReadiness(project).issues.map(issue => issue.code)
    expect(codes()).toContain('NO_SCALE')
    circle.setKnownRadius(RADIUS)
    expect(codes()).not.toContain('NO_SCALE')
  })
})
