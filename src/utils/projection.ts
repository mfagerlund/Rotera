/**
 * Simple camera projection utilities for UI code.
 * Uses plain numbers (not ScalarAutograd) for efficiency.
 */

import type { Viewpoint } from '../entities/viewpoint'
import type { WorldPoint } from '../entities/world-point'
import { quaternionToMatrix } from '../optimization/math-utils-common'
import { projectPointToPixel, pixelToCameraRay, type PlainCameraIntrinsics } from '../optimization/analytical/project-point-plain'

export interface ProjectionResult {
  u: number
  v: number
  depth: number
}

/**
 * Project a 3D world point to 2D pixel coordinates using a viewpoint's camera.
 * Returns null if the point is behind the camera or projection fails.
 */
export function projectToPixel(
  worldXyz: [number, number, number],
  viewpoint: Viewpoint
): ProjectionResult | null {
  const pixel = projectPointToPixel(worldXyz, viewpoint.position, viewpoint.rotation, viewpointIntrinsics(viewpoint))
  if (!pixel || !Number.isFinite(pixel[0]) || !Number.isFinite(pixel[1])) {
    return null
  }
  const depth = worldToCamera(worldXyz, viewpoint)[2]
  return { u: pixel[0], v: pixel[1], depth }
}

/**
 * Intrinsics of a viewpoint in the form the camera model takes.
 */
export function viewpointIntrinsics(viewpoint: Viewpoint): PlainCameraIntrinsics {
  return {
    fx: viewpoint.focalLength,
    fy: viewpoint.focalLength * viewpoint.aspectRatio,
    cx: viewpoint.principalPointX,
    cy: viewpoint.principalPointY,
    k1: viewpoint.radialDistortion[0],
    k2: viewpoint.radialDistortion[1],
    k3: viewpoint.radialDistortion[2],
    p1: viewpoint.tangentialDistortion[0],
    p2: viewpoint.tangentialDistortion[1],
  }
}

/**
 * World point in the viewpoint's camera frame (+X right, +Y down, +Z forward).
 */
export function worldToCamera(
  worldXyz: [number, number, number],
  viewpoint: Viewpoint
): [number, number, number] {
  const r = quaternionToMatrix(viewpoint.rotation)
  const p = viewpoint.position
  const dx = worldXyz[0] - p[0]
  const dy = worldXyz[1] - p[1]
  const dz = worldXyz[2] - p[2]
  return [
    r[0][0] * dx + r[0][1] * dy + r[0][2] * dz,
    r[1][0] * dx + r[1][1] * dy + r[1][2] * dz,
    r[2][0] * dx + r[2][1] * dy + r[2][2] * dz,
  ]
}

/**
 * Unit world-space direction of the ray through pixel (u, v) of the viewpoint (R^T * camera ray).
 */
export function pixelToWorldRay(u: number, v: number, viewpoint: Viewpoint): [number, number, number] {
  const r = quaternionToMatrix(viewpoint.rotation)
  const c = pixelToCameraRay(u, v, viewpointIntrinsics(viewpoint))
  const d: [number, number, number] = [
    r[0][0] * c[0] + r[1][0] * c[1] + r[2][0] * c[2],
    r[0][1] * c[0] + r[1][1] * c[1] + r[2][1] * c[2],
    r[0][2] * c[0] + r[1][2] * c[1] + r[2][2] * c[2],
  ]
  const n = Math.hypot(d[0], d[1], d[2])
  return [d[0] / n, d[1] / n, d[2] / n]
}

/**
 * Project a WorldPoint to pixel coordinates using a viewpoint's camera.
 * Uses the optimized position if available, otherwise returns null.
 */
export function projectWorldPointToPixel(
  worldPoint: WorldPoint,
  viewpoint: Viewpoint
): ProjectionResult | null {
  const xyz = worldPoint.optimizedXyz
  if (!xyz) {
    return null
  }
  return projectToPixel(xyz, viewpoint)
}

/**
 * Check if a viewpoint has a valid camera pose that can be used for projection.
 * A camera has a valid pose if:
 * 1. It has residuals from optimization (lastResiduals)
 * 2. OR it's pose-locked (manually set by user)
 * 3. OR it has image points (meaning it's been set up for calibration and might have a pose)
 */
export function hasValidCameraPose(viewpoint: Viewpoint): boolean {
  return viewpoint.lastResiduals.length > 0 || viewpoint.isPoseLocked || viewpoint.imagePoints.size > 0
}
