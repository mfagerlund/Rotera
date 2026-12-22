// Sub-pixel straight edges in an image: snap a hand-drawn stroke to the edge it runs along, and
// intersect two such edges to get a corner that is itself rounded off or hidden.
//
// Image coordinates are continuous: pixel i covers [i, i + 1], as mouse clicks do.

import type { ImageLike } from 'js-aruco2'
import type { CornerEdges, EdgeSegment } from '../entities/imagePoint'

/** A line in the image: a point on it and its unit direction. */
export interface FittedLine {
  u: number
  v: number
  du: number
  dv: number
}

export interface FittedEdge {
  /** The stroke projected onto the fitted line. */
  segment: EdgeSegment
  line: FittedLine
  /** RMS distance of the edge samples used from the line, in pixels. */
  rms: number
  sampleCount: number
}

type ImagePosition = EdgeSegment['from']

/** Shorter strokes do not fix a direction. */
export const MIN_STROKE_LENGTH = 6
export const DEFAULT_SEARCH_RADIUS = 6

/** A hand's precision, in screen pixels, and the image pixels to keep it within */
const HAND_PRECISION = 6
const MIN_SEARCH_RADIUS = 3
const MAX_SEARCH_RADIUS = 20

/** How far from a drawn stroke to look for the edge, in image pixels. `scale` is screen pixels per image pixel. */
export function edgeSearchRadius(scale: number): number {
  return Math.min(MAX_SEARCH_RADIUS, Math.max(MIN_SEARCH_RADIUS, HAND_PRECISION / scale))
}

const PROFILE_STEP = 0.25
const MAX_STATIONS = 400
/** Half-width of the band around the coarse line in which each station looks for its own edge. */
const REFINE_RADIUS = 2
/** Standard deviation of the smoothing along the profile, in pixels. */
const SMOOTHING_SIGMA = 0.7
/** Mean gradient along an edge, in linear light (0-1) per pixel. Low, as black plastic on black is ~0.003. */
const MIN_GRADIENT = 0.001
/** Mean gradient along an edge over its standard error; noise alone reaches about 4 in the best of all lines. */
const MIN_SIGNIFICANCE = 6
/** A station counts when its own gradient is at least this share of the mean along the edge. */
const MIN_STATION_SHARE = 0.3
const MIN_EDGE_SAMPLES = 6
/** Share of the stations that must agree on the line. */
const MIN_INLIER_SHARE = 0.4
/** Edges closer to parallel than this (sine of the angle) give no usable corner. */
const MIN_CORNER_SINE = 0.1

// Blur mixes light, not sRGB values, so an edge is only symmetric in linear light.
const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
})

/** Luminance in linear light at an image position, or null outside the image. */
export function sampleLuminance(image: ImageLike, u: number, v: number): number | null {
  const x = u - 0.5
  const y = v - 0.5
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  if (x0 < 0 || y0 < 0 || x0 + 1 >= image.width || y0 + 1 >= image.height) return null

  const at = (px: number, py: number) => {
    const i = (py * image.width + px) * 4
    return 0.2126 * LINEAR[image.data[i]] + 0.7152 * LINEAR[image.data[i + 1]] + 0.0722 * LINEAR[image.data[i + 2]]
  }
  const fx = x - x0
  const fy = y - y0
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy)
    + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy
}

/** Total least squares: minimizes the distances perpendicular to the line. */
function fitLine(points: ImagePosition[]): FittedLine {
  const u = points.reduce((s, p) => s + p.u, 0) / points.length
  const v = points.reduce((s, p) => s + p.v, 0) / points.length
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

function distanceToLine(line: FittedLine, p: ImagePosition): number {
  return Math.abs((p.u - line.u) * line.dv - (p.v - line.v) * line.du)
}

/** Fits a line and leaves out the points that do not belong to it. */
export function fitLineRobustly(points: ImagePosition[]): { line: FittedLine; inliers: ImagePosition[] } {
  let inliers = points
  let line = fitLine(points)
  for (let round = 0; round < 3; round++) {
    const distances = points.map(p => distanceToLine(line, p))
    const median = [...distances].sort((a, b) => a - b)[Math.floor(distances.length / 2)]
    const limit = Math.max(0.1, 3 * 1.4826 * median)
    inliers = points.filter((_, i) => distances[i] <= limit)
    line = fitLine(inliers)
  }
  return { line, inliers }
}

export function intersectLines(a: FittedLine, b: FittedLine): ImagePosition | null {
  const cross = a.du * b.dv - a.dv * b.du
  if (Math.abs(cross) < 1e-6) return null
  const t = ((b.u - a.u) * b.dv - (b.v - a.v) * b.du) / cross
  return { u: a.u + t * a.du, v: a.v + t * a.dv }
}

export function lineOfSegment({ from, to }: EdgeSegment): FittedLine {
  const length = Math.hypot(to.u - from.u, to.v - from.v)
  return { u: from.u, v: from.v, du: (to.u - from.u) / length, dv: (to.v - from.v) / length }
}

/**
 * Snaps a stroke to the edge it runs along. Only the image beside the stroke itself is used, so a stroke
 * that stops short of a rounded corner is not pulled by the rounding. Null when there is no clear edge
 * within `searchRadius` pixels.
 */
export function fitEdgeToStroke(
  image: ImageLike,
  stroke: EdgeSegment,
  searchRadius = DEFAULT_SEARCH_RADIUS
): FittedEdge | null {
  const length = Math.hypot(stroke.to.u - stroke.from.u, stroke.to.v - stroke.from.v)
  if (length < MIN_STROKE_LENGTH) return null
  const along = lineOfSegment(stroke)

  // Rows: signed gradient across the stroke, one row per station along it.
  const stations = Math.min(MAX_STATIONS, Math.floor(length) + 1)
  const half = Math.ceil((searchRadius + REFINE_RADIUS) / PROFILE_STEP)
  const gradients: Float64Array[] = []
  for (let i = 0; i < stations; i++) {
    const s = (i / (stations - 1)) * length
    gradients.push(gradientAcross(image, along.u + s * along.du, along.v + s * along.dv, along, half))
  }

  const coarse = findCoarseLine(gradients, half, searchRadius)
  if (!coarse) return null

  const points: ImagePosition[] = []
  gradients.forEach((row, i) => {
    const t = i / (stations - 1)
    const offset = findPeak(row, half, coarse.start + t * (coarse.end - coarse.start), coarse.gradient)
    if (offset === null) return
    const s = t * length
    points.push({
      u: along.u + s * along.du - offset * along.dv,
      v: along.v + s * along.dv + offset * along.du,
    })
  })
  if (points.length < MIN_EDGE_SAMPLES) return null

  const { line, inliers } = fitLineRobustly(points)
  if (inliers.length < Math.max(MIN_EDGE_SAMPLES, MIN_INLIER_SHARE * stations)) return null

  const project = (p: ImagePosition): ImagePosition => {
    const t = (p.u - line.u) * line.du + (p.v - line.v) * line.dv
    return { u: line.u + t * line.du, v: line.v + t * line.dv }
  }
  const sumSquares = inliers.reduce((s, p) => s + distanceToLine(line, p) ** 2, 0)
  return {
    segment: { from: project(stroke.from), to: project(stroke.to) },
    line,
    rms: Math.sqrt(sumSquares / inliers.length),
    sampleCount: inliers.length,
  }
}

const KERNEL_HALF = Math.ceil((3 * SMOOTHING_SIGMA) / PROFILE_STEP)
/** Derivative of a Gaussian, scaled so that a unit ramp gives 1 per pixel. */
const KERNEL = (() => {
  const offsets = Array.from({ length: 2 * KERNEL_HALF + 1 }, (_, k) => (k - KERNEL_HALF) * PROFILE_STEP)
  const raw = offsets.map(x => x * Math.exp(-(x * x) / (2 * SMOOTHING_SIGMA * SMOOTHING_SIGMA)))
  const scale = raw.reduce((s, w, k) => s + w * offsets[k], 0)
  return raw.map(w => w / scale)
})()

/** Luminance gradient perpendicular to the stroke at one station; NaN where the image ends. */
function gradientAcross(image: ImageLike, u: number, v: number, along: FittedLine, half: number): Float64Array {
  const reach = half + KERNEL_HALF
  const profile = new Float64Array(2 * reach + 1)
  for (let k = -reach; k <= reach; k++) {
    const offset = k * PROFILE_STEP
    profile[k + reach] = sampleLuminance(image, u - offset * along.dv, v + offset * along.du) ?? NaN
  }
  return Float64Array.from({ length: 2 * half + 1 }, (_, i) =>
    KERNEL.reduce((sum, w, k) => sum + w * profile[i + k], 0))
}

interface CoarseLine {
  /** Offset from the stroke at its start and end, in pixels. */
  start: number
  end: number
  /** Mean gradient along the line, signed. */
  gradient: number
}

/**
 * The offsets at both ends of the stroke whose line collects the most gradient of one sign. Deciding on
 * the whole line keeps the stations from jumping between neighboring edges.
 */
function findCoarseLine(gradients: Float64Array[], half: number, searchRadius: number): CoarseLine | null {
  const step = 0.5
  const count = Math.floor(searchRadius / step)
  let best: CoarseLine | null = null
  let bestScore = 0

  for (let a = -count; a <= count; a++) {
    for (let b = -count; b <= count; b++) {
      const start = a * step
      const end = b * step
      let sum = 0
      let sumSquares = 0
      let valid = 0
      gradients.forEach((row, i) => {
        const offset = start + (i / (gradients.length - 1)) * (end - start)
        const g = row[Math.round(offset / PROFILE_STEP) + half]
        if (Number.isNaN(g)) return
        sum += g
        sumSquares += g * g
        valid++
      })
      if (valid < gradients.length / 2) continue
      const mean = sum / valid
      const standardError = Math.sqrt(Math.max(0, sumSquares / valid - mean * mean) / valid)
      if (Math.abs(mean) < Math.max(MIN_GRADIENT, MIN_SIGNIFICANCE * standardError)) continue
      // The edge nearest the stroke wins over a somewhat stronger one farther off.
      const distance = (Math.abs(start) + Math.abs(end)) / 2
      const score = Math.abs(mean) * (1 - 0.5 * (distance / searchRadius))
      if (score > bestScore) {
        bestScore = score
        best = { start, end, gradient: mean }
      }
    }
  }
  return best
}

/** Offset of the gradient peak near `expected`, refined with a parabola through the three top samples. */
function findPeak(row: Float64Array, half: number, expected: number, edgeGradient: number): number | null {
  const sign = Math.sign(edgeGradient)
  const center = Math.round(expected / PROFILE_STEP) + half
  const radius = Math.round(REFINE_RADIUS / PROFILE_STEP)
  let peak = -1
  for (let i = Math.max(1, center - radius); i <= Math.min(row.length - 2, center + radius); i++) {
    if (sign * row[i] >= sign * row[i - 1] && sign * row[i] > sign * row[i + 1]
      && (peak < 0 || sign * row[i] > sign * row[peak])) {
      peak = i
    }
  }
  if (peak < 0 || sign * row[peak] < MIN_STATION_SHARE * Math.abs(edgeGradient)) return null

  const before = row[peak - 1]
  const after = row[peak + 1]
  const shift = (0.5 * (before - after)) / (before - 2 * row[peak] + after)
  return (peak - half + shift) * PROFILE_STEP
}

/** Where two edges meet, or null when they are too close to parallel to say. */
export function cornerFromEdges([a, b]: CornerEdges): ImagePosition | null {
  const lineA = lineOfSegment(a)
  const lineB = lineOfSegment(b)
  if (Math.abs(lineA.du * lineB.dv - lineA.dv * lineB.du) < MIN_CORNER_SINE) return null
  return intersectLines(lineA, lineB)
}
