import { useCallback } from 'react'
import { ImageCoords } from '../types'
import { PointDragState, PrecisionDragState, AxisEdgeDragState } from './useImageViewerState'
import { UseImageTransformReturn } from './useImageTransform'
import { PrecisionModeHandlers } from '../../../hooks/usePrecisionMode'

export interface UseAxisEdgeDragHandlersParams {
  pointDragState: PointDragState
  precisionDragState: PrecisionDragState
  axisEdgeDragState: AxisEdgeDragState
  transform: UseImageTransformReturn
  precisionMode: PrecisionModeHandlers
  onCreateAxisEdge?: (from: { u: number; v: number }, to: { u: number; v: number }) => void
}

export interface UseAxisEdgeDragHandlersReturn {
  handleAxisEdgeClick: (x: number, y: number) => void
  updateAxisEdgeDrag: (x: number, y: number) => void
  stopAxisEdgeDrag: () => void
}

export function useAxisEdgeDragHandlers({
  pointDragState,
  precisionDragState,
  axisEdgeDragState,
  transform,
  precisionMode,
  onCreateAxisEdge
}: UseAxisEdgeDragHandlersParams): UseAxisEdgeDragHandlersReturn {

  const handleAxisEdgeClick = useCallback((x: number, y: number) => {
    if (!onCreateAxisEdge) return

    let imageCoords = transform.canvasToImageCoordsUnbounded(x, y)
    if (!imageCoords) return

    if (pointDragState.draggedPointImageCoordsRef.current) {
      imageCoords = pointDragState.draggedPointImageCoordsRef.current
    }

    if (!axisEdgeDragState.axisEdgeStart) {
      axisEdgeDragState.setAxisEdgeStart(imageCoords)
    } else {
      onCreateAxisEdge(axisEdgeDragState.axisEdgeStart, imageCoords)
      axisEdgeDragState.setAxisEdgeStart(null)
    }
  }, [pointDragState, axisEdgeDragState, transform, onCreateAxisEdge])

  const updateAxisEdgeDrag = useCallback((x: number, y: number) => {
    if (!axisEdgeDragState.draggedAxisEdge || !axisEdgeDragState.axisEdgeDragMode || !axisEdgeDragState.axisEdgeDragStartRef.current) return

    const imageCoords = transform.canvasToImageCoordsUnbounded(x, y)
    if (!imageCoords) return

    const dragStart = axisEdgeDragState.axisEdgeDragStartRef.current
    const precState = precisionMode.getPrecisionState()

    if (!axisEdgeDragState.isDraggingAxisEdge) {
      const dragDistance = Math.sqrt(
        Math.pow(x - pointDragState.dragStartPos.x, 2) + Math.pow(y - pointDragState.dragStartPos.y, 2)
      )
      if (dragDistance > 5) {
        axisEdgeDragState.setIsDraggingAxisEdge(true)
        precisionMode.resetPrecision(false)
      }
    }

    if (axisEdgeDragState.isDraggingAxisEdge) {
      const deltaU = imageCoords.u - dragStart.mouseU
      const deltaV = imageCoords.v - dragStart.mouseV

      let newFrom: ImageCoords
      let newTo: ImageCoords

      if (axisEdgeDragState.axisEdgeDragMode === 'whole') {
        newFrom = { u: dragStart.from.u + deltaU, v: dragStart.from.v + deltaV }
        newTo = { u: dragStart.to.u + deltaU, v: dragStart.to.v + deltaV }
      } else if (axisEdgeDragState.axisEdgeDragMode === 'from') {
        newFrom = { u: dragStart.from.u + deltaU, v: dragStart.from.v + deltaV }
        newTo = dragStart.to
      } else {
        newFrom = dragStart.from
        newTo = { u: dragStart.to.u + deltaU, v: dragStart.to.v + deltaV }
      }

      if (precState.isPrecisionActive) {
        precisionDragState.setIsPrecisionDrag(true)
        const baseCoords = pointDragState.draggedPointImageCoordsRef.current || pointDragState.dragStartImageCoordsRef.current || imageCoords
        const targetCoords = precisionMode.applyPrecisionToImageDelta(imageCoords, baseCoords)

        const precDeltaU = targetCoords.u - (pointDragState.draggedPointImageCoordsRef.current?.u || newFrom.u)
        const precDeltaV = targetCoords.v - (pointDragState.draggedPointImageCoordsRef.current?.v || newFrom.v)

        if (axisEdgeDragState.axisEdgeDragMode === 'whole') {
          newFrom = { u: newFrom.u + precDeltaU, v: newFrom.v + precDeltaV }
          newTo = { u: newTo.u + precDeltaU, v: newTo.v + precDeltaV }
        } else if (axisEdgeDragState.axisEdgeDragMode === 'from') {
          newFrom = targetCoords
        } else {
          newTo = targetCoords
        }

        pointDragState.draggedPointImageCoordsRef.current = (axisEdgeDragState.axisEdgeDragMode === 'to') ? newTo : newFrom
        pointDragState.precisionCanvasPosRef.current = precState.precisionCanvasPos
      } else {
        precisionDragState.setIsPrecisionDrag(false)
        pointDragState.draggedPointImageCoordsRef.current = (axisEdgeDragState.axisEdgeDragMode === 'to') ? newTo : newFrom
      }

      axisEdgeDragState.draggedAxisEdge.axisStroke?.setSegment({ from: newFrom, to: newTo })
    }
  }, [pointDragState, precisionDragState, axisEdgeDragState, transform, precisionMode])

  const stopAxisEdgeDrag = useCallback(() => {
    if (axisEdgeDragState.isDraggingAxisEdge) {
      axisEdgeDragState.setIsDraggingAxisEdge(false)
    }
    axisEdgeDragState.setDraggedAxisEdge(null)
    axisEdgeDragState.setAxisEdgeDragMode(null)
    axisEdgeDragState.axisEdgeDragStartRef.current = null
  }, [axisEdgeDragState])

  return {
    handleAxisEdgeClick,
    updateAxisEdgeDrag,
    stopAxisEdgeDrag
  }
}
