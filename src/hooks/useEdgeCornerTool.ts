import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CornerEdges, EdgeSegment } from '../entities/imagePoint'
import type { Viewpoint } from '../entities/viewpoint'
import type { WorldPoint } from '../entities/world-point'
import type { ConstructionPreview, ImageCoords } from '../components/image-viewer/types'
import { getImageDataFromViewpoint } from '../calibration/detect-markers'
import { MIN_STROKE_LENGTH, cornerFromEdges, fitEdgeToStroke, type FittedEdge } from '../calibration/edge-line-fit'

interface UseEdgeCornerToolParams {
  isActive: boolean
  viewpoint: Viewpoint | null
  /** The point to place; null makes a new one. */
  target: WorldPoint | null
  onPlaceCorner: (target: WorldPoint | null, corner: ImageCoords, edges: CornerEdges) => void
}

export interface EdgeCornerTool {
  target: WorldPoint | null
  edges: FittedEdge[]
  corner: ImageCoords | null
  message: string | null
  preview: ConstructionPreview
  /** The edges the target's image point was last inferred from, if any. */
  storedEdges: CornerEdges | null
  addStroke: (stroke: EdgeSegment, searchRadius: number) => void
  resnap: () => void
  clear: () => void
  confirm: () => void
}

const NO_EDGE = 'No clear edge along that stroke. Draw it closer to the edge, on a straight part.'

function asCornerEdges(edges: FittedEdge[]): CornerEdges | null {
  return edges.length === 2 ? [edges[0].segment, edges[1].segment] : null
}

/** Infers an image point as the intersection of two edges the user strokes in the image. */
export function useEdgeCornerTool({ isActive, viewpoint, target, onPlaceCorner }: UseEdgeCornerToolParams): EdgeCornerTool {
  const [imageData, setImageData] = useState<ImageData | null>(null)
  const [edges, setEdges] = useState<FittedEdge[]>([])
  const [message, setMessage] = useState<string | null>(null)

  const clear = useCallback(() => {
    setEdges([])
    setMessage(null)
  }, [])

  useEffect(() => {
    clear()
    setImageData(null)
    if (!isActive || !viewpoint) return

    let cancelled = false
    void getImageDataFromViewpoint(viewpoint).then(data => {
      if (cancelled) return
      if (data) setImageData(data)
      else setMessage('The image could not be read.')
    })
    return () => { cancelled = true }
  }, [isActive, viewpoint, viewpoint?.imageHash, clear])

  const cornerEdges = useMemo(() => asCornerEdges(edges), [edges])
  const corner = useMemo(() => cornerEdges && cornerFromEdges(cornerEdges), [cornerEdges])
  const storedEdges = (target && viewpoint?.getImagePointsForWorldPoint(target)[0]?.cornerEdges) ?? null

  const showEdges = useCallback((next: FittedEdge[]) => {
    const pair = asCornerEdges(next)
    setEdges(next)
    setMessage(pair && !cornerFromEdges(pair) ? 'These edges are nearly parallel. Start over with two that cross.' : null)
  }, [])

  const addStroke = useCallback((stroke: EdgeSegment, searchRadius: number) => {
    if (!imageData) {
      setMessage('The image is still loading.')
      return
    }
    if (Math.hypot(stroke.to.u - stroke.from.u, stroke.to.v - stroke.from.v) < MIN_STROKE_LENGTH) {
      setMessage('That stroke is too short.')
      return
    }
    const edge = fitEdgeToStroke(imageData, stroke, searchRadius)
    if (!edge) {
      setMessage(NO_EDGE)
      return
    }
    showEdges(edges.length === 2 ? [edge] : [...edges, edge])
  }, [imageData, edges, showEdges])

  const resnap = useCallback(() => {
    if (!imageData || !storedEdges) return
    const fitted = storedEdges.map(edge => fitEdgeToStroke(imageData, edge))
    const found = fitted.filter((edge): edge is FittedEdge => edge !== null)
    if (found.length === 2) showEdges(found)
    else setMessage('The stored edges are no longer visible in this image. Draw them again.')
  }, [imageData, storedEdges, showEdges])

  const confirm = useCallback(() => {
    if (corner && cornerEdges) onPlaceCorner(target, corner, cornerEdges)
  }, [corner, cornerEdges, target, onPlaceCorner])

  const preview = useMemo((): ConstructionPreview => ({
    type: 'corner-edges',
    edges: edges.map(edge => edge.segment),
    corner
  }), [edges, corner])

  return { target, edges, corner, message, preview, storedEdges, addStroke, resnap, clear, confirm }
}
