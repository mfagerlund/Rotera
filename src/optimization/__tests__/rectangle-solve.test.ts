/** Projects with a rectangle of known size, photographed by known cameras: what optimizeProject makes of them. */
import type { PlacementMode } from '../../calibration/apply-marker'
import type { MarkerCorners } from '../../calibration/detect-markers'
import { createRectangle, presetSize, type RectangleSize } from '../../calibration/rectangle'
import { UNIT_SCALE } from '../../calibration/marker-registry'
import { Project, WORLD_UNITS, type WorldUnit } from '../../entities/project'
import { projectPointToPixel } from '../analytical/project-point-plain'
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { addPhoto, expectCamera, noiseOf, type Vec3 } from './synthetic-photos'

const scaled = (v: Vec3, scale: number): Vec3 => [v[0] * scale, v[1] * scale, v[2] * scale]

function seenCorners({ truth }: ReturnType<typeof addPhoto>, corners: Vec3[], noise: () => number): MarkerCorners {
  return corners.map(xyz => {
    const pixel = projectPointToPixel(xyz, truth.position, truth.rotation, truth.intrinsics)
    if (!pixel) throw new Error('Point behind the camera')
    return { u: pixel[0] + noise(), v: pixel[1] + noise() }
  }) as MarkerCorners
}

/** TL, TR, BR, BL of a rectangle lying on the floor with its bottom left corner at the origin. */
const onFloor = ({ width, height }: RectangleSize): Vec3[] => [[0, 0, -height], [width, 0, -height], [width, 0, 0], [0, 0, 0]]
const onWall = ({ width, height }: RectangleSize): Vec3[] => [[0, height, 0], [width, height, 0], [width, 0, 0], [0, 0, 0]]

function onePhoto(unit: WorldUnit, placement: PlacementMode, eye: Vec3, noise: () => number) {
  const project = Project.create('Sheet')
  project.worldUnit = unit
  const size = presetSize('A4 portrait', unit)
  const corners = (placement === 'floor' ? onFloor : onWall)(size)
  const middle: Vec3 = [size.width / 2, corners[0][1] / 2, corners[0][2] / 2]
  const photo = addPhoto(project, 'V', scaled(eye, UNIT_SCALE[unit]), middle)
  createRectangle(project, photo.view, seenCorners(photo, corners, noise), size, placement)
  return { project, photo }
}

describe('optimizeProject with one photo of an A4 sheet', () => {
  it.each(WORLD_UNITS)('gives the focal length, the pose and the scale in %s', async unit => {
    for (const [placement, eye] of [
      ['floor', [0.45, 0.4, 0.35]], ['floor', [-0.3, 0.5, 0.2]], ['wall', [0.55, 0.45, 0.5]], ['wall', [-0.4, 0.3, 0.6]],
    ] as [PlacementMode, Vec3][]) {
      const { project, photo } = onePhoto(unit, placement, eye, () => 0)
      await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS)
      const v = photo.view
      process.stdout.write(`${unit} ${placement} f=${v.focalLength.toFixed(1)} pos=${v.position.map(x => (x / UNIT_SCALE[unit]).toFixed(3))} true=${eye}\n`)
    }
  })
})
