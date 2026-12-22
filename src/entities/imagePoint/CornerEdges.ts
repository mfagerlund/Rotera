/** A straight piece of an edge in the image, in image coordinates. */
export interface EdgeSegment {
  from: { u: number; v: number }
  to: { u: number; v: number }
}

/** The two fitted edges a corner was inferred from. Each doubles as the stroke for snapping it again. */
export type CornerEdges = [EdgeSegment, EdgeSegment]

export function copyCornerEdges([a, b]: CornerEdges): CornerEdges {
  const copy = (e: EdgeSegment): EdgeSegment => ({ from: { ...e.from }, to: { ...e.to } })
  return [copy(a), copy(b)]
}
