/** What tests with computed photos share: where a camera looks, repeatable noise, and a check of all gradients. */
import { cross, normalize, subtract } from '../../utils/vec3'
import type { AnalyticalResidualProvider, VariableLayout } from '../analytical/types'
import type { Circle } from '../../entities/circle'
import type { Viewpoint } from '../../entities/viewpoint'
import { cameraPoseOf, type CameraPose } from '../camera-pose'
import { projectCircle, type CircleShape } from '../circle-geometry'
import { matrixToQuaternion } from '../math-utils-common'

export type Vec3 = [number, number, number]
export type Vec4 = [number, number, number, number]

export function lookAt(eye: Vec3, target: Vec3): Vec4 {
  const forward = normalize(subtract(target, eye))
  const right = normalize(cross(forward, [0, 1, 0]))
  return matrixToQuaternion([right, cross(forward, right), forward])
}

/** Repeatable noise, uniform within +-`amplitude` pixels. */
export function noiseOf(amplitude: number): () => number {
  let state = 7
  return () => {
    state = (state * 48271) % 2147483647
    return amplitude * (2 * state / 2147483647 - 1)
  }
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
