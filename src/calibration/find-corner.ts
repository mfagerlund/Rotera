// Finds the corner a rough click means: the two straight edges that meet near it, fitted to sub-pixel precision.

import type { ImageLike } from 'js-aruco2'
import type { CornerEdges, EdgeSegment } from '../entities/imagePoint'
import { cornerFromEdges, fitEdgeToStroke, sampleLuminance, type FittedEdge } from './edge-line-fit'

type ImagePosition = EdgeSegment['from']

export interface FoundCorner extends ImagePosition {
  edges: [FittedEdge, FittedEdge]
}

/** How far a rough click may be off, in screen pixels, and the image pixels to keep it within */
const CLICK_PRECISION = 12
const MIN_SEARCH_RADIUS = 6
const MAX_SEARCH_RADIUS = 30

/** How far from a click to look for the corner, in image pixels. `scale` is screen pixels per image pixel. */
export function cornerSearchRadius(scale: number): number {
  return Math.min(MAX_SEARCH_RADIUS, Math.max(MIN_SEARCH_RADIUS, CLICK_PRECISION / scale))
}

/** Longest piece of each edge used, in pixels: long enough to fix a direction, short enough to stay straight. */
const ARM_LENGTH = 40
const MIN_ARM_LENGTH = 10
/** Left out next to the corner, where one edge blurs the other. */
const CORNER_GAP = 3
/** Distances from the line at which the surfaces on its two sides are compared. */
const SIDE_OFFSETS = [2, 3, 4, 5, 6]
/** Smallest difference in lightness (0-1) that makes an edge, and the grain below which differences are not told apart. */
const MIN_STEP = 0.015
const STEP_NOISE = 0.02
const MIN_STRENGTH = 6
/** Half of a symmetric Gaussian, sigma 1.2 pixels. */
const BLUR = (() => {
  const w = [0, 1, 2, 3].map(k => Math.exp(-(k * k) / (2 * 1.2 * 1.2)))
  const total = w[0] + 2 * (w[1] + w[2] + w[3])
  return w.map(x => x / total)
})()
const ANGLE_BINS = 180
const MAX_LINES = 24
/** Sine of the smallest angle between the edges of a corner. */
const MIN_SINE = 0.3
/** Gradient of lightness per pixel below which a pixel is taken as flat. */
const MIN_GRADIENT = 0.002
const FIT_RADIUS = 2
/** The fitted corner may not end up farther than this from the one that was scored. */
const MAX_FIT_SHIFT = 3
const MAX_FITS = 12
/** How far the click is moved to test the answer, as a share of the radius. */
const NUDGE = 0.4
/** Corners this close, in pixels, are the same one. */
const AGREEMENT = 1
/** Of five clicks. */
const MIN_AGREEING = 4

interface Line {
  /** Unit normal, along the gradient. */
  nu: number
  nv: number
  /** Offset along the normal, from the click. */
  rho: number
}

interface Patch {
  size: number
  /** Lightness (root of the linear light); NaN outside the image. */
  tone: Float64Array
  gu: Float64Array
  gv: Float64Array
}

/**
 * The corner within `radius` pixels of `click`, or null when no two clear edges meet there. A corner that is
 * rounded or worn is found where its edges meet. The click may not decide the answer: a corner counts only when
 * most clicks around this one lead to it too, so foliage, grain and brickwork give null instead of a wrong corner.
 */
export function findCorner(image: ImageLike, click: ImagePosition, radius: number): FoundCorner | null {
  // Whole pixels, so that every nudged click reads the same patch
  const shift = Math.round(radius * NUDGE)
  const half = Math.ceil(radius + CORNER_GAP + ARM_LENGTH)
  const patch = readPatch(image, click, half + shift)
  const found = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([u, v]) => nearestCorner(image, cutPatch(patch, (u + 1) * shift, (v + 1) * shift, 2 * half + 1),
      { u: click.u + u * shift, v: click.v + v * shift }, radius))
    .filter((corner): corner is FoundCorner => corner !== null && distanceBetween(corner, click) <= radius)

  let best: FoundCorner[] = []
  for (const corner of found) {
    const agreeing = found.filter(other => distanceBetween(corner, other) <= AGREEMENT)
    if (agreeing.length > best.length) best = agreeing
  }
  return best.length >= MIN_AGREEING ? best[0] : null
}

function distanceBetween(a: ImagePosition, b: ImagePosition): number {
  return Math.hypot(a.u - b.u, a.v - b.v)
}

/** The best corner for this one click. Sure edges and a corner near the click count for it. */
function nearestCorner(image: ImageLike, patch: Patch, click: ImagePosition, radius: number): FoundCorner | null {
  const lines = findLines(patch, radius)

  const candidates: { score: number; strokes: CornerEdges; at: ImagePosition }[] = []
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i]
      const b = lines[j]
      const cross = a.nu * b.nv - a.nv * b.nu
      if (Math.abs(cross) < MIN_SINE) continue
      const du = (a.rho * b.nv - b.rho * a.nv) / cross
      const dv = (b.rho * a.nu - a.rho * b.nu) / cross
      const distance = Math.hypot(du, dv)
      if (distance > radius) continue
      const armA = surestArm(patch, a, du, dv)
      const armB = surestArm(patch, b, du, dv)
      if (!armA || !armB) continue
      const stroke = (arm: Arm): EdgeSegment => ({
        from: { u: click.u + du + CORNER_GAP * arm.du, v: click.v + dv + CORNER_GAP * arm.dv },
        to: { u: click.u + du + arm.end * arm.du, v: click.v + dv + arm.end * arm.dv },
      })
      candidates.push({
        // The weaker edge decides: a corner is no better than its worse half.
        score: Math.min(armA.strength, armB.strength) * (1 - 0.5 * (distance / radius)),
        strokes: [stroke(armA), stroke(armB)],
        at: { u: click.u + du, v: click.v + dv },
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  for (const { strokes, at } of candidates.slice(0, MAX_FITS)) {
    const a = fitEdgeToStroke(image, strokes[0], FIT_RADIUS)
    const b = a && fitEdgeToStroke(image, strokes[1], FIT_RADIUS)
    const corner = a && b && cornerFromEdges([a.segment, b.segment])
    if (corner && distanceBetween(corner, at) <= MAX_FIT_SHIFT
      && distanceBetween(corner, click) <= radius) {
      return { ...corner, edges: [a, b] }
    }
  }
  return null
}

/** Lightness around the click and its gradient, both over a small blur against grain. */
function readPatch(image: ImageLike, click: ImagePosition, half: number): Patch {
  const size = 2 * half + 1
  const margin = BLUR.length
  const wide = size + 2 * margin
  const raw = new Float64Array(wide * wide)
  for (let y = 0; y < wide; y++) {
    for (let x = 0; x < wide; x++) {
      raw[y * wide + x] = Math.sqrt(sampleLuminance(image, click.u + x - half - margin, click.v + y - half - margin) ?? NaN)
    }
  }
  const blur = (from: Float64Array, stride: number) => from.map((_, i) =>
    BLUR.reduce((sum, w, k) => sum + w * (k === 0 ? from[i] : from[i - k * stride] + from[i + k * stride]), 0))
  const smooth = blur(blur(raw, 1), wide)
  const at = (x: number, y: number) => smooth[(y + margin) * wide + x + margin]

  const tone = new Float64Array(size * size)
  const gu = new Float64Array(size * size)
  const gv = new Float64Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      tone[y * size + x] = at(x, y)
      gu[y * size + x] = (at(x + 1, y) - at(x - 1, y)) / 2 || 0
      gv[y * size + x] = (at(x, y + 1) - at(x, y - 1)) / 2 || 0
    }
  }
  return { size, tone, gu, gv }
}

/** The square of `size` pixels whose first one is at (x0, y0). */
function cutPatch(patch: Patch, x0: number, y0: number, size: number): Patch {
  const cut = (from: Float64Array) => {
    const to = new Float64Array(size * size)
    for (let y = 0; y < size; y++) {
      const start = (y + y0) * patch.size + x0
      to.set(from.subarray(start, start + size), y * size)
    }
    return to
  }
  return { size, tone: cut(patch.tone), gu: cut(patch.gu), gv: cut(patch.gv) }
}

/** Lightness at a position relative to the middle of the patch; NaN outside it. */
function toneAt({ size, tone }: Patch, du: number, dv: number): number {
  const x = Math.round(du) + (size - 1) / 2
  const y = Math.round(dv) + (size - 1) / 2
  return x < 0 || y < 0 || x >= size || y >= size ? NaN : tone[y * size + x]
}

/** Hough transform: every pixel votes for the line through it, square to its gradient. */
function findLines({ size, gu, gv }: Patch, radius: number): Line[] {
  const half = (size - 1) / 2
  const reach = Math.ceil(radius)
  const rhoBins = 2 * reach + 1
  const votes = new Float64Array(ANGLE_BINS * rhoBins)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = gu[y * size + x]
      const v = gv[y * size + x]
      const magnitude = Math.hypot(u, v)
      if (magnitude < MIN_GRADIENT) continue
      const bin = Math.round((Math.atan2(v, u) / (2 * Math.PI)) * ANGLE_BINS)
      for (let k = -3; k <= 3; k++) {
        const t = (bin + k + ANGLE_BINS) % ANGLE_BINS
        const angle = (t / ANGLE_BINS) * 2 * Math.PI
        const rho = Math.round((x - half) * Math.cos(angle) + (y - half) * Math.sin(angle))
        // The root keeps one glaring edge from hiding the others.
        if (Math.abs(rho) <= reach) votes[t * rhoBins + rho + reach] += Math.sqrt(magnitude)
      }
    }
  }

  const lines: Line[] = []
  while (lines.length < MAX_LINES) {
    let best = 0
    for (let i = 1; i < votes.length; i++) if (votes[i] > votes[best]) best = i
    if (votes[best] <= 0) break
    const t = Math.floor(best / rhoBins)
    const r = best % rhoBins
    const angle = (t / ANGLE_BINS) * 2 * Math.PI
    lines.push({ nu: Math.cos(angle), nv: Math.sin(angle), rho: r - reach })
    for (let dt = -4; dt <= 4; dt++) {
      for (let dr = -2; dr <= 2; dr++) {
        if (r + dr >= 0 && r + dr < rhoBins) votes[((t + dt + ANGLE_BINS) % ANGLE_BINS) * rhoBins + r + dr] = 0
      }
    }
  }
  return lines
}

interface Arm {
  /** Unit direction from the corner. */
  du: number
  dv: number
  end: number
  /** How surely the two sides differ: mean difference over its standard error. */
  strength: number
}

/**
 * The surer of the two directions in which the line runs from the corner as an edge between two surfaces. A thin
 * line, such as a joint in brickwork, has the same surface on both sides and does not count.
 */
function surestArm(patch: Patch, line: Line, u: number, v: number): Arm | null {
  let best: Arm | null = null
  for (const side of [1, -1]) {
    const du = -side * line.nv
    const dv = side * line.nu
    let sum = 0
    let sumSquares = 0
    let count = 0
    for (let s = CORNER_GAP; s <= CORNER_GAP + ARM_LENGTH; s++) {
      let step = 0
      for (const d of SIDE_OFFSETS) {
        step += toneAt(patch, u + s * du + d * line.nu, v + s * dv + d * line.nv)
          - toneAt(patch, u + s * du - d * line.nu, v + s * dv - d * line.nv)
      }
      step /= SIDE_OFFSETS.length
      if (Number.isNaN(step)) break
      sum += step
      sumSquares += step * step
      count++
      if (count < MIN_ARM_LENGTH) continue
      const mean = sum / count
      if (mean < MIN_STEP) continue
      const deviation = Math.sqrt(Math.max(0, sumSquares / count - mean * mean) + STEP_NOISE * STEP_NOISE)
      const strength = (mean / deviation) * Math.sqrt(count)
      if (strength >= MIN_STRENGTH && (!best || strength > best.strength)) best = { du, dv, end: s, strength }
    }
  }
  return best
}
