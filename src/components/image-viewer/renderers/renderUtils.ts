// Utility functions for rendering

export interface Point2D {
  x: number
  y: number
}

export interface ImagePoint {
  u: number
  v: number
}

export interface Offset {
  x: number
  y: number
}

/**
 * Convert image coordinates (u, v) to canvas coordinates (x, y)
 * @param u - Image x coordinate in pixels
 * @param v - Image y coordinate in pixels
 * @param scale - Zoom scale factor
 * @param offset - Pan offset in canvas space
 * @returns Canvas coordinates
 */
export function imageToCanvas(u: number, v: number, scale: number, offset: Offset): Point2D {
  return {
    x: u * scale + offset.x,
    y: v * scale + offset.y
  }
}

/**
 * Convert an image point to canvas coordinates
 * @param point - Image point with u, v coordinates
 * @param scale - Zoom scale factor
 * @param offset - Pan offset in canvas space
 * @returns Canvas coordinates
 */
export function imagePointToCanvas(point: ImagePoint, scale: number, offset: Offset): Point2D {
  return imageToCanvas(point.u, point.v, scale, offset)
}

/**
 * Calculate the perpendicular distance from a point to a line segment.
 * Returns the closest point on the line segment and the distance to it.
 */
export function pointToLineSegmentDistance(
  pointX: number,
  pointY: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { closestX: number; closestY: number; distance: number } {
  const A = pointX - x1
  const B = pointY - y1
  const C = x2 - x1
  const D = y2 - y1

  const dot = A * C + B * D
  const lenSq = C * C + D * D

  if (lenSq === 0) {
    // Line segment is actually a point
    const distance = Math.sqrt(A * A + B * B)
    return { closestX: x1, closestY: y1, distance }
  }

  let param = dot / lenSq
  param = Math.max(0, Math.min(1, param))

  const closestX = x1 + param * C
  const closestY = y1 + param * D

  const distance = Math.sqrt(
    Math.pow(pointX - closestX, 2) + Math.pow(pointY - closestY, 2)
  )

  return { closestX, closestY, distance }
}

/** From a place to the nearest piece of an outline, where null leaves a gap. A single point is an outline too. */
export function distanceToOutline(x: number, y: number, outline: ReadonlyArray<Point2D | null>): number {
  return outline.reduce((nearest, to, i) => {
    const from = outline[i - 1] ?? to
    if (!from || !to) return nearest
    return Math.min(nearest, pointToLineSegmentDistance(x, y, from.x, from.y, to.x, to.y).distance)
  }, Infinity)
}
