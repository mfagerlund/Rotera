import type { ImageLike } from 'js-aruco2'
import type { DetectedMarkerCorner, MarkerCorners } from './detect-markers'

/** A line as a point on it and a unit direction. */
interface FittedLine {
  u: number
  v: number
  du: number
  dv: number
}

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

/** sRGB byte to linear light. A blurred edge has its half-way level on the true edge only in linear light. */
const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
})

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
  const refined = corners.map((_, i) => intersect(sides[(i + 3) % 4], sides[i]))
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
  return fitLineRobustly(points)
}

/** Signed distance from (u, v) along the outward normal to where the profile passes half-way from dark to bright. */
function findEdge(image: ImageLike, u: number, v: number, nu: number, nv: number, radius: number): number | null {
  const n = Math.round(2 * radius / PROFILE_STEP) + 1
  const profile: number[] = []
  for (let i = 0; i < n; i++) {
    const s = -radius + i * PROFILE_STEP
    const value = sample(image, u + s * nu, v + s * nv)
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

/** Bilinear linear-light brightness at an image position, or null outside the image. */
function sample(image: ImageLike, u: number, v: number): number | null {
  const x = u - 0.5
  const y = v - 0.5
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  if (x0 < 0 || y0 < 0 || x0 + 1 >= image.width || y0 + 1 >= image.height) return null
  const fx = x - x0
  const fy = y - y0
  const at = (px: number, py: number) => {
    const i = (py * image.width + px) * 4
    return 0.2126 * LINEAR[image.data[i]] + 0.7152 * LINEAR[image.data[i + 1]] + 0.0722 * LINEAR[image.data[i + 2]]
  }
  return (1 - fy) * ((1 - fx) * at(x0, y0) + fx * at(x0 + 1, y0)) +
    fy * ((1 - fx) * at(x0, y0 + 1) + fx * at(x0 + 1, y0 + 1))
}

/** Total least squares line, refitted without the points that lie far from it. */
function fitLineRobustly(points: DetectedMarkerCorner[]): FittedLine {
  let line = fitLine(points)
  for (let round = 0; round < 3; round++) {
    const distance = (p: DetectedMarkerCorner) => Math.abs((p.u - line.u) * line.dv - (p.v - line.v) * line.du)
    const sorted = points.map(distance).sort((x, y) => x - y)
    const limit = Math.max(0.1, 3 * 1.4826 * sorted[sorted.length >> 1])
    line = fitLine(points.filter(p => distance(p) <= limit))
  }
  return line
}

function fitLine(points: DetectedMarkerCorner[]): FittedLine {
  const u = points.reduce((sum, p) => sum + p.u, 0) / points.length
  const v = points.reduce((sum, p) => sum + p.v, 0) / points.length
  let uu = 0
  let uv = 0
  let vv = 0
  for (const p of points) {
    uu += (p.u - u) * (p.u - u)
    uv += (p.u - u) * (p.v - v)
    vv += (p.v - v) * (p.v - v)
  }
  const angle = 0.5 * Math.atan2(2 * uv, uu - vv)
  return { u, v, du: Math.cos(angle), dv: Math.sin(angle) }
}

function intersect(a: FittedLine, b: FittedLine): DetectedMarkerCorner | null {
  const cross = a.du * b.dv - a.dv * b.du
  if (Math.abs(cross) < 1e-6) return null
  const t = ((b.u - a.u) * b.dv - (b.v - a.v) * b.du) / cross
  return { u: a.u + t * a.du, v: a.v + t * a.dv }
}
