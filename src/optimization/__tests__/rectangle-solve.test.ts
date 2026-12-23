/** Projects with a rectangle of known size, photographed by known cameras: what optimizeProject makes of them. */
import { createMarker, placeMarkerCorners, type PlacementMode } from '../../calibration/apply-marker'
import type { MarkerCorners } from '../../calibration/detect-markers'
import { createRectangle, presetSize, type RectangleSize } from '../../calibration/rectangle'
import { UNIT_SCALE } from '../../calibration/marker-registry'
import { Circle } from '../../entities/circle'
import { Line } from '../../entities/line'
import { Project, WORLD_UNITS, type WorldUnit } from '../../entities/project'
import type { WorldPoint } from '../../entities/world-point'
import { distance } from '../../utils/vec3'
import { projectPointToPixel } from '../analytical/project-point-plain'
import { findFreeRectangles } from '../../entities/rectangle'
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { addPhoto, addPoint, clickOutline, clickPoint, expectCamera, noiseOf, type Vec3 } from './synthetic-photos'

type Photo = ReturnType<typeof addPhoto>
type Noise = () => number

const exact: Noise = () => 0
const scaled = (v: Vec3, scale: number): Vec3 => [v[0] * scale, v[1] * scale, v[2] * scale]

function seenCorners({ truth }: Photo, corners: Vec3[], noise: Noise): MarkerCorners {
  return corners.map(xyz => {
    const pixel = projectPointToPixel(xyz, truth.position, truth.rotation, truth.intrinsics)
    if (!pixel) throw new Error('Point behind the camera')
    return { u: pixel[0] + noise(), v: pixel[1] + noise() }
  }) as MarkerCorners
}

/** TL, TR, BR, BL of a rectangle from its bottom left corner and the directions of its width and height. */
function cornersAt(origin: Vec3, across: Vec3, up: Vec3, { width, height }: RectangleSize): Vec3[] {
  const at = (s: number, t: number) => origin.map((o, i) => o + across[i] * s + up[i] * t) as Vec3
  return [at(0, height), at(width, height), at(width, 0), at(0, 0)]
}

const UP: Record<PlacementMode, Vec3> = { floor: [0, 0, -1], wall: [0, 1, 0] }
const ORIGIN: Vec3 = [0, 0, 0]
const ALONG_X: Vec3 = [1, 0, 0]

describe('optimizeProject with one photo of an A4 sheet', () => {
  const views: [PlacementMode, Vec3][] = [
    ['floor', [0.45, 0.4, 0.35]], ['floor', [-0.3, 0.5, 0.2]], ['wall', [0.55, 0.45, 0.5]], ['wall', [-0.4, 0.3, 0.6]],
  ]

  async function solve(unit: WorldUnit, placement: PlacementMode, eye: Vec3, noise: Noise): Promise<Photo> {
    const project = Project.create('Sheet')
    project.worldUnit = unit
    const size = presetSize('A4 portrait', unit)
    const corners = cornersAt(ORIGIN, ALONG_X, UP[placement], size)
    const middle = scaled(corners[1], 0.5)
    const photo = addPhoto(project, 'V', scaled(eye, UNIT_SCALE[unit]), middle)
    createRectangle(project, photo.view, seenCorners(photo, corners, noise), size, placement)
    await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    return photo
  }

  it.each(WORLD_UNITS)('gives the focal length, the pose and the scale in %s', async unit => {
    for (const [placement, eye] of views) expectCamera(await solve(unit, placement, eye, exact), 1e-4)
  })

  it('stays close with clicks half a pixel off', async () => {
    for (const [placement, eye] of views) expectCamera(await solve('cm', placement, eye, noiseOf(0.5)), 0.02)
  })
})

describe('optimizeProject with an A4 sheet the photos have to place', () => {
  const A4 = presetSize('A4 portrait', 'cm')
  const TURN = 0.5
  const across: Vec3 = [Math.cos(TURN), 0, -Math.sin(TURN)]
  const sheets: [string, Vec3[]][] = [
    ['flat', cornersAt([25, 0, -5], across, [-Math.sin(TURN), 0, -Math.cos(TURN)], A4)],
    ['tilted', cornersAt([25, 3, -5], across, [-Math.sin(TURN) * 0.6, 0.8, -Math.cos(TURN) * 0.6], A4)],
  ]

  /** One photo or two, and a project that has `anchor` in it as well as the sheet. */
  async function solve(photoCount: number, sheet: Vec3[], anchor: (project: Project, photos: Photo[]) => void) {
    const project = Project.create('Scene')
    project.worldUnit = 'cm'
    const eyes: Vec3[] = [[30, 55, 70], [-40, 50, 50]]
    const photos = eyes.slice(0, photoCount).map((eye, i) => addPhoto(project, `V${i}`, eye, [15, 5, -10]))
    anchor(project, photos)
    const points = addRectangle(project, photos, sheet, A4)
    expect(findFreeRectangles(project)).toHaveLength(1)
    await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
    return { photos, points }
  }

  function addRectangle(project: Project, photos: Photo[], corners: Vec3[], size: RectangleSize): WorldPoint[] {
    const [first, ...others] = photos
    const points = createRectangle(project, first.view, seenCorners(first, corners, exact), size, 'floor')
    for (const photo of others) points.forEach((point, i) => clickPoint(project, point, corners[i], photo, exact))
    return points
  }

  const position = (point: WorldPoint): Vec3 => {
    if (!point.optimizedXyz) throw new Error(`${point.name} was not solved`)
    return point.optimizedXyz as Vec3
  }

  const scenes = [1, 2].flatMap(count => sheets.map(([name, sheet]) => [name, count, sheet] as const))

  it.each(scenes)('finds a %s sheet beside a marker in %d photo(s)', async (_, count, sheet) => {
    const { photos, points } = await solve(count, sheet, (project, views) => {
      const marker = createMarker(project, 900, 12, 'floor')
      const corners = marker.corners.map(corner => corner.lockedXyz as Vec3)
      for (const photo of views) placeMarkerCorners(project, photo.view, marker, seenCorners(photo, corners, exact))
    })
    photos.forEach(photo => expectCamera(photo, 1e-3))
    points.forEach((point, i) => expect(distance(position(point), sheet[i])).toBeLessThan(0.05))
  })

  it.each(scenes)('finds a %s sheet beside a credit card in %d photo(s)', async (_, count, sheet) => {
    const card = presetSize('Credit card (ID-1)', 'cm')
    const { photos, points } = await solve(count, sheet, (project, views) => {
      addRectangle(project, views, cornersAt(ORIGIN, ALONG_X, UP.floor, card), card)
    })
    photos.forEach(photo => expectCamera(photo, 1e-3))
    points.forEach((point, i) => expect(distance(position(point), sheet[i])).toBeLessThan(0.05))
  })

  it.each(scenes)('finds a %s sheet beside a can in %d photo(s)', async (_, count, sheet) => {
    const { photos, points } = await solve(count, sheet, (project, views) => {
      const base = addPoint(project, 'Base', [0, 0, 0])
      const top = addPoint(project, 'Top', [null, null, null])
      const axis = Line.create('Axis', base, top, { direction: 'y' })
      project.addLine(axis)
      const bottomRim = Circle.create('Bottom', base, axis)
      bottomRim.setKnownRadius(5)
      const topRim = Circle.create('Top rim', top, axis)
      topRim.setSameRadiusAs(bottomRim)
      for (const [rim, height] of [[bottomRim, 0], [topRim, 15]] as const) {
        project.addCircle(rim)
        for (const { view, truth } of views) {
          clickOutline(rim, { center: [0, height, 0], normal: [0, 1, 0], radius: 5 }, view, 9, exact, truth)
        }
      }
    })
    // Nothing says how far the scene is turned about the can: compare what such a turn leaves alone
    for (const { view, truth } of photos) {
      expect(view.focalLength / truth.intrinsics.fx).toBeCloseTo(1, 2)
      expect(Math.abs(view.position[1] - truth.position[1])).toBeLessThan(0.1)
      points.forEach((point, i) => {
        expect(Math.abs(distance(position(point), view.position) - distance(sheet[i], truth.position))).toBeLessThan(0.1)
      })
    }
    points.forEach((point, i) => expect(Math.abs(position(point)[1] - sheet[i][1])).toBeLessThan(0.1))
  })
})
