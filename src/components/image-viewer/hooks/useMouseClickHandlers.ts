import { useCallback, RefObject } from 'react'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import { Edge } from '../../../entities/edge'
import { PointDragState, PrecisionDragState } from './useImageViewerState'
import type { ISelectable } from '../../../types/selectable'
import type { ImageCoords } from '../types'
import { UseSelectionManagerReturn, AxisEdgePart } from './useSelectionManager'
import { UseImageTransformReturn } from './useImageTransform'
import { PrecisionModeHandlers } from '../../../hooks/usePrecisionMode'

export interface UseMouseClickHandlersParams {
  canvasRef: RefObject<HTMLCanvasElement>
  pointDragState: PointDragState
  precisionDragState: PrecisionDragState
  selectionManager: UseSelectionManagerReturn
  transform: UseImageTransformReturn
  precisionMode: PrecisionModeHandlers
  onPointClick: (worldPoint: WorldPoint, ctrlKey: boolean, shiftKey: boolean) => void
  onLineClick?: (lineEntity: Line, ctrlKey: boolean, shiftKey: boolean) => void
  onEntityClick: (entity: ISelectable, ctrlKey: boolean, shiftKey: boolean) => void
  onEmptySpaceClick?: (shiftKey: boolean) => void
  onCreatePoint?: (u: number, v: number) => void
  onPointRightClick?: (worldPoint: WorldPoint) => void
  onLineRightClick?: (lineEntity: Line) => void
  onEdgeRightClick?: (edge: Edge) => void
}

export interface UseMouseClickHandlersReturn {
  /** Selects what is at the given place, or creates a point there; returns the part of an edge along an axis it hit, if any */
  handleClick: (x: number, y: number, ctrlKey: boolean, shiftKey: boolean) => AxisEdgePart | null
  handleContextMenu: (event: React.MouseEvent) => void
  handlePlacementClick: (x: number, y: number) => void
}

export function useMouseClickHandlers({
  canvasRef,
  pointDragState,
  precisionDragState,
  selectionManager,
  transform,
  precisionMode,
  onPointClick,
  onLineClick,
  onEntityClick,
  onEmptySpaceClick,
  onCreatePoint,
  onPointRightClick,
  onLineRightClick,
  onEdgeRightClick
}: UseMouseClickHandlersParams): UseMouseClickHandlersReturn {

  const handleClick = useCallback((x: number, y: number, ctrlKey: boolean, shiftKey: boolean): AxisEdgePart | null => {
    const startDrag = (at: ImageCoords | null) => {
      pointDragState.dragStartImageCoordsRef.current = at && { ...at }
      pointDragState.draggedPointImageCoordsRef.current = at && { ...at }
      pointDragState.precisionPointerRef.current = null
      precisionDragState.setIsPrecisionToggleActive(false)
      precisionMode.resetPrecision(true)
      pointDragState.setDragStartPos({ x, y })
    }
    const clearDrag = () => {
      pointDragState.dragStartImageCoordsRef.current = null
      pointDragState.draggedPointImageCoordsRef.current = null
      pointDragState.precisionPointerRef.current = null
    }

    precisionDragState.setIsPrecisionDrag(false)
    const entity = selectionManager.findNearbyEntity(x, y)

    if (entity instanceof WorldPoint) {
      startDrag(transform.canvasToImageCoords(x, y))
      pointDragState.setDraggedPoint(entity)
      onPointClick(entity, ctrlKey, shiftKey)
      return null
    }
    if (entity instanceof Line) {
      clearDrag()
      onLineClick?.(entity, ctrlKey, shiftKey)
      return null
    }
    if (entity instanceof Edge && entity.axisStroke) {
      const part = selectionManager.findNearbyAxisEdgePart(x, y)
      const { from, to } = entity.axisStroke.segment
      if (part && transform.canvasToImageCoordsUnbounded(x, y)) startDrag(part.part === 'to' ? to : from)
      onEntityClick(entity, ctrlKey, shiftKey)
      return part
    }
    if (entity) {
      clearDrag()
      onEntityClick(entity, ctrlKey, shiftKey)
      return null
    }

    const savedDraggedRef = pointDragState.draggedPointImageCoordsRef.current
    clearDrag()
    onEmptySpaceClick?.(shiftKey)
    if (onCreatePoint) {
      const imageCoords = savedDraggedRef ?? transform.canvasToImageCoords(x, y)
      if (imageCoords) onCreatePoint(imageCoords.u, imageCoords.v)
    }
    return null
  }, [pointDragState, precisionDragState, selectionManager, transform, precisionMode, onPointClick, onLineClick, onEntityClick, onEmptySpaceClick, onCreatePoint])

  const handlePlacementClick = useCallback((x: number, y: number) => {
    if (!onCreatePoint) return

    let imageCoords = transform.canvasToImageCoords(x, y)

    if (pointDragState.draggedPointImageCoordsRef.current) {
      imageCoords = pointDragState.draggedPointImageCoordsRef.current
    }

    if (imageCoords) {
      onCreatePoint(imageCoords.u, imageCoords.v)
    }
  }, [pointDragState, transform, onCreatePoint])

  const handleContextMenu = useCallback((event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()

    const canvas = canvasRef.current
    if (!canvas) {
      return
    }

    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    const nearbyPoint = selectionManager.findNearbyPoint(x, y)
    const nearbyEdge = selectionManager.findNearbyEdge(x, y)
    const nearbyLine = selectionManager.findNearbyLine(x, y)
    const nearbyAxisEdge = selectionManager.findNearbyAxisEdgePart(x, y)?.edge

    if (nearbyPoint && onPointRightClick) {
      onPointRightClick(nearbyPoint)
    } else if (nearbyEdge && onEdgeRightClick) {
      onEdgeRightClick(nearbyEdge)
    } else if (nearbyLine && onLineRightClick) {
      onLineRightClick(nearbyLine)
    } else if (nearbyAxisEdge && onEdgeRightClick) {
      onEdgeRightClick(nearbyAxisEdge)
    }
  }, [canvasRef, selectionManager, onPointRightClick, onLineRightClick, onEdgeRightClick])

  return {
    handleClick,
    handleContextMenu,
    handlePlacementClick
  }
}
