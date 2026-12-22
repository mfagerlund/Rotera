/** What tests with computed photos share: where a camera looks, repeatable noise, and a check of all gradients. */
import { cross, distance, normalize, subtract } from '../../utils/vec3'
import type { AnalyticalResidualProvider, VariableLayout } from '../analytical/types'
import type { Circle } from '../../entities/circle'
import { ImagePoint } from '../../entities/imagePoint'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { projectPointToPixel } from '../analytical/project-point-plain'
import { cameraPoseOf, type CameraPose } from '../camera-pose'
import { projectCircle, type CircleShape } from '../circle-geometry'
import { matrixToQuaternion } from '../math-utils-common'

export type Vec3 = [number, number, number]
export type Vec4 = [number, number, number, number]
type Lock = [number | null, number | null, number | null]

/** The focal length, in pixels, that every computed photo was taken with. */
export const FOCAL = 1300

export function lookAt(eye: Vec3, target: Vec3): Vec4 {
  const forward = normalize(subtract(target, eye))
  const right = normalize(cross(forward, [0, 1, 0]))
  return matrixToQuaternion([right, cross(forward, right), forward])
}

/** Repeatable noise, uniform within +-`amplitude` pixels. */
export function noiseOf(amplitude: number, seed = 7): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return amplitude * (2 * state / 2147483647 - 1)
  }
}

/** A photo that knows neither its focal length nor its place, and the camera it was really taken with. */
export function addPhoto(project: Project, name: string, eye: Vec3, target: Vec3 = [0, 5, 0]): { view: Viewpoint; truth: CameraPose } {
  const view = Viewpoint.create(name, `${name}.png`, '', 1000, 800, { principalPointX: 500, principalPointY: 400 })
  project.addViewpoint(view)
  const intrinsics = { fx: FOCAL, fy: FOCAL, cx: 500, cy: 400, k1: 0, k2: 0, k3: 0, p1: 0, p2: 0 }
  return { view, truth: { position: eye, rotation: lookAt(eye, target), intrinsics } }
}

export function addPoint(project: Project, name: string, lockedXyz: Lock): WorldPoint {
  const point = WorldPoint.create(name, { lockedXyz })
  project.addWorldPoint(point)
  return point
}

export function clickPoint(project: Project, point: WorldPoint, xyz: Vec3, photo: ReturnType<typeof addPhoto>, noise: () => number): void {
  const { position, rotation, intrinsics } = photo.truth
  const pixel = projectPointToPixel(xyz, position, rotation, intrinsics)
  if (!pixel) throw new Error('Point behind the camera')
  const imagePoint = ImagePoint.create(point, photo.view, pixel[0] + noise(), pixel[1] + noise())
  point.addImagePoint(imagePoint)
  photo.view.addImagePoint(imagePoint)
  project.addImagePoint(imagePoint)
}

export function expectCamera({ view, truth }: ReturnType<typeof addPhoto>, slack: number): void {
  expect(Math.abs(view.focalLength / FOCAL - 1)).toBeLessThan(slack)
  expect(distance(view.position, truth.position)).toBeLessThan(slack * Math.hypot(...truth.position))
  // |dot| of unit quaternions is the cosine of half the angle between them
  const turned = Math.abs(view.rotation.reduce((sum, q, i) => sum + q * truth.rotation[i], 0))
  expect(2 * Math.acos(Math.min(1, turned))).toBeLessThan(slack)
}

/** Clicks `count` points along the outline of a circle, as seen from `pose`. */
export function clickOutline(
  circle: Circle, shape: CircleShape, view: Viewpoint, count: number, noise: () => number, pose: CameraPose = cameraPoseOf(view)
): void {
  projectCircle(shape, pose, count).slice(0, count).forEach(pixel => {
    if (!pixel) throw new Error('Behind the camera')
    circle.clicks.add(view, pixel[0] + noise(), pixel[1] + noise())
  })
}

/** Compares every gradient of a system with central differences, a little away from its starting values. */
export function expectNumericGradients(
  { providers, layout }: { providers: AnalyticalResidualProvider[]; layout: VariableLayout }
): void {
  const variables = Float64Array.from(layout.initialValues, (v, i) => v + 0.01 * Math.sin(i + 1))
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
}
