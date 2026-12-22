import type { ImageLike } from 'js-aruco2'
import type { DetectedMarkerCorner, MarkerCorners } from './detect-markers'
import { fitLineRobustly, intersectLines, sampleLuminance, type FittedLine } from './edge-line-fit'

const PASSES = 3
const PROFILE_STEP = 0.25
const MIN_PROFILE_RADIUS = 2
const MAX_PROFILE_RADIUS = 6
const MIN_EDGE_CONTRAST = 0.05
const MIN_EDGE_POINTS = 8
/** The part of a side its line is fitted to: the ends are rounded by blur and by the neighbouring side. */
const SIDE_START = 0.06
const SIDE_END = 0.94
/** An ArUco marker is 7 cells wide; its black border and the white margin around it are one cell each. */
const CELLS_PER_SIDE = 7

/**
 * Move whole-pixel marker corners to sub-pixel ones: find the dark-to-bright edge along each side, fit a
 * line to it, and intersect neighbouring lines.
 *
 * Input corners are pixel indices from the detector. Output is in image coordinates, where pixel i covers
 * [i, i + 1], as mouse clicks are. A marker whose sides cannot all be measured keeps its detected corners.
 */
export function refineMarkerCorners(image: ImageLike, detected: MarkerCorners): MarkerCorners {
  const start = detected.map(c => ({ u: c.u + 0.5, v: c.v + 0.5 })) as MarkerCorners
  let corners = start
  for (let pass = 0; pass < PASSES; pass++) {
    const refined = refineOnce(image, corners)
    if (!refined) return start
    corners = refined
  }
  const moved = corners.some((c, i) => Math.hypot(c.u - start[i].u, c.v - start[i].v) > 2 * MAX_PROFILE_RADIUS)
  return moved ? start : corners
}

function refineOnce(image: ImageLike, corners: MarkerCorners): MarkerCorners | null {
  const centerU = corners.reduce((sum, c) => sum + c.u, 0) / 4
  const centerV = corners.reduce((sum, c) => sum + c.v, 0) / 4
  const sides: FittedLine[] = []
  for (let i = 0; i < 4; i++) {
    const line = fitSide(image, corners[i], corners[(i + 1) % 4], centerU, centerV)
    if (!line) return null
    sides.push(line)
  }
  const refined = corners.map((_, i) => intersectLines(sides[(i + 3) % 4], sides[i]))
  return refined.every(c => c !== null) ? refined as MarkerCorners : null
}

function fitSide(
  image: ImageLike,
  a: DetectedMarkerCorner,
  b: DetectedMarkerCorner,
  centerU: number,
  centerV: number
): FittedLine | null {
  const length = Math.hypot(b.u - a.u, b.v - a.v)
  if (length === 0) return null
  // Unit normal, pointing out of the marker
  let nu = (b.v - a.v) / length
  let nv = -(b.u - a.u) / length
  if ((a.u - centerU) * nu + (a.v - centerV) * nv < 0) {
    nu = -nu
    nv = -nv
  }

  const radius = Math.min(MAX_PROFILE_RADIUS, Math.max(MIN_PROFILE_RADIUS, length / CELLS_PER_SIDE / 2))
  const count = Math.max(MIN_EDGE_POINTS, Math.round(length * (SIDE_END - SIDE_START)))
  const points: DetectedMarkerCorner[] = []
  for (let i = 0; i < count; i++) {
    const t = SIDE_START + (SIDE_END - SIDE_START) * i / (count - 1)
    const u = a.u + t * (b.u - a.u)
    const v = a.v + t * (b.v - a.v)
    const offset = findEdge(image, u, v, nu, nv, radius)
    if (offset !== null) points.push({ u: u + offset * nu, v: v + offset * nv })
  }
  if (points.length < Math.max(MIN_EDGE_POINTS, count / 2)) return null
  return fitLineRobustly(points).line
}

/** Signed distance from (u, v) along the outward normal to where the profile passes half-way from dark to bright. */
function findEdge(image: ImageLike, u: number, v: number, nu: number, nv: number, radius: number): number | null {
  const n = Math.round(2 * radius / PROFILE_STEP) + 1
  const profile: number[] = []
  for (let i = 0; i < n; i++) {
    const s = -radius + i * PROFILE_STEP
    const value = sampleLuminance(image, u + s * nu, v + s * nv)
    if (value === null) return null
    profile.push(value)
  }

  const plateau = Math.max(2, Math.round(n / 5))
  const mean = (values: number[]) => values.reduce((sum, x) => sum + x, 0) / values.length
  const dark = mean(profile.slice(0, plateau))
  const bright = mean(profile.slice(-plateau))
  if (bright - dark < MIN_EDGE_CONTRAST) return null

  const half = (dark + bright) / 2
  let best: number | null = null
  for (let i = 1; i < n; i++) {
    if (profile[i - 1] < half && profile[i] >= half) {
      const s = -radius + (i - 1 + (half - profile[i - 1]) / (profile[i] - profile[i - 1])) * PROFILE_STEP
      if (best === null || Math.abs(s) < Math.abs(best)) best = s
    }
  }
  return best
}
