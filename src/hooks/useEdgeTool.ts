import { useCallback, useEffect, useState } from 'react'
import { MIN_STROKE_LENGTH, edgeSearchRadius, fitEdgeToStroke } from '../calibration/edge-line-fit'
import type { CurveClick } from '../entities/curve-click'
import type { Line } from '../entities/line'
import type { Project } from '../entities/project'
import type { Viewpoint } from '../entities/viewpoint'
import type { WorldPoint } from '../entities/world-point'
import { MIN_STROKE_CANVAS, distanceTo, useCurveClicks, type CurveClickHandlers } from './useCurveClicks'
import { useViewpointImageData } from './useViewpointImageData'

/** The points a new line runs between; null makes a new one, which no image has to show. */
export type EdgeEnds = readonly [from: WorldPoint | null, to: WorldPoint | null]

interface UseEdgeToolParams {
  isActive: boolean
  project: Project | null
  viewpoint: Viewpoint | null
  /** The selected line takes the clicks; null makes a new one with the first click. */
  line: Line | null
  /** The selected points, which a new line runs between. */
  points: readonly WorldPoint[]
  onSelect: (line: Line | null) => void
  createEdge: (ends: EdgeEnds) => Line
}

export interface EdgeTool extends Pick<UseEdgeToolParams, 'project' | 'viewpoint' | 'line' | 'onSelect'> {
  ends: EdgeEnds
  setEnds: (ends: EdgeEnds) => void
  message: string | null
  clickHandlers: CurveClickHandlers
}

const KEPT_AS_DRAWN = 'No clear edge along that stroke, so it stays where you drew it.'
const TOO_SHORT_TO_FIT = 'That stroke covers too few pixels to find the edge, so it stays where you drew it.'

/** Marks the visible part of a line whose ends may be hidden: clicks or strokes along it, in any image. */
export function useEdgeTool({
  isActive, project, viewpoint, line, points, onSelect, createEdge
}: UseEdgeToolParams): EdgeTool {
  const { imageData } = useViewpointImageData(isActive, viewpoint)
  const [firstPoint = null, secondPoint = null] = points
  const [ends, setEnds] = useState<EdgeEnds>([firstPoint, secondPoint])
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => setEnds([firstPoint, secondPoint]), [firstPoint, secondPoint, line])
  useEffect(() => setMessage(null), [isActive, viewpoint, line])

  const createCurve = useCallback(() => {
    const created = createEdge(ends)
    onSelect(created)
    return created
  }, [createEdge, ends, onSelect])

  const snapStroke = useCallback((from: CurveClick, to: CurveClick, scale: number) => {
    const length = distanceTo(from, to)
    if (length * scale < MIN_STROKE_CANVAS) {
      to.curve.clicks.delete(to)
      return
    }
    const edge = imageData && fitEdgeToStroke(imageData, { from, to }, edgeSearchRadius(scale))
    setMessage(edge ? null : length < MIN_STROKE_LENGTH ? TOO_SHORT_TO_FIT : KEPT_AS_DRAWN)
    if (!edge) return
    from.setPosition(edge.segment.from.u, edge.segment.from.v)
    to.setPosition(edge.segment.to.u, edge.segment.to.v)
  }, [imageData])

  const clickHandlers = useCurveClicks({ viewpoint, curve: line, createCurve, onStroke: snapStroke })

  return { project, viewpoint, line, onSelect, ends, setEnds, message, clickHandlers }
}
