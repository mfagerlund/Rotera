import { useCallback, RefObject } from 'react'
import { edgeSearchRadius } from '../../../calibration/edge-line-fit'
import { MIN_STROKE_CANVAS, type CurveClickHandlers } from '../../../hooks/useCurveClicks'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import type { Edge } from '../../../entities/edge'
import type { EdgeSegment } from '../../../entities/imagePoint'
import { VanishingLine, VanishingLineAxis } from '../../../entities/vanishing-line'
import { ImageViewerState, DragState, PointDragState, PrecisionDragState, VanishingLineDragState } from './useImageViewerState'
import { UseSelectionManagerReturn } from './useSelectionManager'
import { UseImageTransformReturn } from './useImageTransform'
import { PrecisionModeHandlers } from '../../../hooks/usePrecisionMode'
import { useMousePanAndZoom } from './useMousePanAndZoom'
import { usePointDragHandlers } from './usePointDragHandlers'
import { useVanishingLineDragHandlers } from './useVanishingLineDragHandlers'
import { useMouseClickHandlers } from './useMouseClickHandlers'
import { useKeyboardHandlers } from './useKeyboardHandlers'

export interface UseImageViewerEventsParams {
  canvasRef: RefObject<HTMLCanvasElement>
  imageViewerState: ImageViewerState
  dragState: DragState
  pointDragState: PointDragState
  precisionDragState: PrecisionDragState
  vanishingLineDragState: VanishingLineDragState
  selectionManager: UseSelectionManagerReturn
  transform: UseImageTransformReturn
  precisionMode: PrecisionModeHandlers
  placementMode: { active: boolean; worldPoint: WorldPoint | null }
  isPointCreationActive: boolean
  isLoopTraceActive: boolean
  isVanishingLineActive: boolean
  onEdgeStroke?: (stroke: EdgeSegment, searchRadius: number) => void
  curveClickTool?: CurveClickHandlers
  currentVanishingLineAxis?: VanishingLineAxis
  onPointClick: (worldPoint: WorldPoint, ctrlKey: boolean, shiftKey: boolean) => void
  onLineClick?: (lineEntity: Line, ctrlKey: boolean, shiftKey: boolean) => void
  onEdgeClick?: (edge: Edge, ctrlKey: boolean, shiftKey: boolean) => void
  onCreatePoint?: (u: number, v: number) => void
  onMovePoint?: (worldPoint: WorldPoint, u: number, v: number) => void
  onPointHover?: (worldPoint: WorldPoint | null) => void
  onPointRightClick?: (worldPoint: WorldPoint) => void
  onLineRightClick?: (lineEntity: Line) => void
  onEdgeRightClick?: (edge: Edge) => void
  onEmptySpaceClick?: (shiftKey: boolean) => void
  onCreateVanishingLine?: (p1: { u: number; v: number }, p2: { u: number; v: number }) => void
  onVanishingLineClick?: (vanishingLine: VanishingLine, ctrlKey: boolean, shiftKey: boolean) => void
  onMousePositionChange?: (position: { u: number; v: number } | null) => void
  onEscapePressed?: () => void
}

export interface UseImageViewerEventsReturn {
  handleMouseDown: (event: React.MouseEvent) => void
  handleMouseMove: (event: React.MouseEvent) => void
  handleMouseUp: (event: React.MouseEvent) => void
  handleMouseLeave: () => void
  handleContextMenu: (event: React.MouseEvent) => void
  handleWheel: (event: React.WheelEvent) => void
}

export function useImageViewerEvents({
  canvasRef,
  imageViewerState,
  dragState,
  pointDragState,
  precisionDragState,
  vanishingLineDragState,
  selectionManager,
  transform,
  precisionMode,
  placementMode,
  isPointCreationActive,
  isLoopTraceActive,
  isVanishingLineActive,
  onEdgeStroke,
  curveClickTool,
  currentVanishingLineAxis,
  onPointClick,
  onLineClick,
  onEdgeClick,
  onCreatePoint,
  onMovePoint,
  onPointHover,
  onPointRightClick,
  onLineRightClick,
  onEdgeRightClick,
  onEmptySpaceClick,
  onCreateVanishingLine,
  onVanishingLineClick,
  onMousePositionChange,
  onEscapePressed
}: UseImageViewerEventsParams): UseImageViewerEventsReturn {

  const placementModeActive = placementMode?.active ?? false
  const creationContextActive = placementModeActive || isPointCreationActive || isLoopTraceActive || isVanishingLineActive || !!onEdgeStroke || !!curveClickTool
  const isPlacementInteractionActive = pointDragState.isDraggingPoint || precisionDragState.isDragDropActive || creationContextActive

  // Pan and zoom handlers
  const panAndZoom = useMousePanAndZoom({
    canvasRef,
    imageViewerState,
    dragState,
    transform
  })

  // Point drag handlers
  const pointDrag = usePointDragHandlers({
    pointDragState,
    precisionDragState,
    transform,
    precisionMode,
    isPlacementInteractionActive,
    onMovePoint
  })

  // Vanishing line drag handlers
  const vanishingLineDrag = useVanishingLineDragHandlers({
    pointDragState,
    precisionDragState,
    vanishingLineDragState,
    transform,
    precisionMode,
    onCreateVanishingLine
  })

  // Click handlers
  const clickHandlers = useMouseClickHandlers({
    canvasRef,
    pointDragState,
    precisionDragState,
    selectionManager,
    transform,
    precisionMode,
    pointsOnlyMode: isLoopTraceActive,
    onPointClick,
    onLineClick,
    onEdgeClick,
    onVanishingLineClick,
    onEmptySpaceClick,
    onCreatePoint,
    onPointRightClick,
    onLineRightClick,
    onEdgeRightClick
  })

  // Keyboard handlers
  useKeyboardHandlers({
    canvasRef,
    imageViewerState,
    dragState,
    pointDragState,
    precisionDragState,
    vanishingLineDragState,
    transform,
    precisionMode,
    zoomAtCenter: panAndZoom.zoomAtCenter,
    onMovePoint,
    onEscapePressed
  })

  /** Where the edge tools mark the image: the precise position while Shift slows the pointer, else under the pointer. */
  const edgePositionAt = useCallback((x: number, y: number) => {
    const precise = pointDragState.draggedPointImageCoordsRef.current
    const at = precise ? transform.imageToCanvasCoords(precise.u, precise.v) : { x, y }
    return transform.canvasToImageCoords(at.x, at.y)
  }, [pointDragState, transform])

  const handleMouseDown = useCallback((event: React.MouseEvent) => {
    const canvas = canvasRef.current
    if (!canvas) return

    pointDragState.precisionPointerRef.current = null
    pointDragState.precisionCanvasPosRef.current = null
    precisionDragState.setIsPrecisionToggleActive(false)

    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    // Pan: middle mouse button OR ctrl+left click
    if (event.button === 1 || (event.button === 0 && event.ctrlKey)) {
      panAndZoom.startPan(x, y)
      event.preventDefault()
    } else if (event.button === 0) {
      if (curveClickTool) {
        const at = edgePositionAt(x, y)
        if (at) curveClickTool.press(at, imageViewerState.scale)
      } else if (onEdgeStroke) {
        if (!vanishingLineDragState.edgeStrokeStart) {
          vanishingLineDragState.setEdgeStrokeStart(edgePositionAt(x, y))
        }
      } else if (isVanishingLineActive && onCreateVanishingLine) {
        vanishingLineDrag.handleVanishingLineClick(x, y)
      } else if (placementMode.active && onCreatePoint) {
        clickHandlers.handlePlacementClick(x, y)
      } else {
        const vanishingLinePart = clickHandlers.handleVanishingLinePartClick(x, y, event.ctrlKey, event.shiftKey)
        if (vanishingLinePart) {
          vanishingLineDragState.setDraggedVanishingLine(vanishingLinePart.line)
          vanishingLineDragState.setVanishingLineDragMode(vanishingLinePart.part)
          const imageCoords = transform.canvasToImageCoordsUnbounded(x, y)
          if (imageCoords) {
            vanishingLineDragState.vanishingLineDragStartRef.current = {
              p1: { ...vanishingLinePart.line.p1 },
              p2: { ...vanishingLinePart.line.p2 },
              mouseU: imageCoords.u,
              mouseV: imageCoords.v
            }
          }
        }
        clickHandlers.handleClick(x, y, event.ctrlKey, event.shiftKey)
      }
    }
  }, [
    canvasRef,
    pointDragState,
    precisionDragState,
    vanishingLineDragState,
    transform,
    placementMode,
    isVanishingLineActive,
    onEdgeStroke,
    curveClickTool,
    imageViewerState,
    onCreateVanishingLine,
    onCreatePoint,
    panAndZoom,
    vanishingLineDrag,
    clickHandlers,
    edgePositionAt
  ])

  const handleMouseMove = useCallback((event: React.MouseEvent) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    imageViewerState.setCurrentMousePos({ x, y })

    if (onMousePositionChange) {
      const imageCoords = transform.canvasToImageCoordsUnbounded(x, y)
      onMousePositionChange(imageCoords)
    }

    if (dragState.isDragging) {
      precisionDragState.setIsPrecisionDrag(false)
      panAndZoom.updatePan(x, y)
    } else if (vanishingLineDragState.draggedVanishingLine && vanishingLineDragState.vanishingLineDragMode && vanishingLineDragState.vanishingLineDragStartRef.current) {
      vanishingLineDrag.updateVanishingLineDrag(x, y)
    } else if (pointDragState.draggedPoint && onMovePoint) {
      pointDrag.updatePointDrag(x, y)
    } else {
      pointDrag.handleHoverDuringPlacement(x, y)
      const at = curveClickTool && edgePositionAt(x, y)
      if (at) curveClickTool?.drag(at)

      const nearbyPoint = selectionManager.findNearbyPoint(x, y)
      const nearbyEdge = selectionManager.findNearbyEdge(x, y)
      const nearbyLine = nearbyEdge ? null : selectionManager.findNearbyLine(x, y)
      const nearbyVanishingLine = selectionManager.findNearbyVanishingLine(x, y)

      pointDragState.setHoveredPoint(nearbyPoint || null)
      pointDragState.setHoveredEdge(nearbyEdge)
      pointDragState.setHoveredLine(nearbyLine || null)
      pointDragState.setHoveredVanishingLine(nearbyVanishingLine || null)

      if (onPointHover) {
        onPointHover(nearbyPoint || null)
      }
    }
  }, [
    canvasRef,
    dragState,
    imageViewerState,
    pointDragState,
    precisionDragState,
    vanishingLineDragState,
    selectionManager,
    transform,
    onMovePoint,
    curveClickTool,
    onMousePositionChange,
    onPointHover,
    panAndZoom,
    pointDrag,
    vanishingLineDrag,
    edgePositionAt
  ])

  // Ends a stroke that was dragged, or whose second end was clicked; a click in place only starts one
  const finishEdgeStroke = useCallback((event: React.MouseEvent) => {
    const from = vanishingLineDragState.edgeStrokeStart
    const canvas = canvasRef.current
    if (!onEdgeStroke || !from || !canvas || event.button !== 0 || dragState.isDragging) return

    const rect = canvas.getBoundingClientRect()
    const to = edgePositionAt(event.clientX - rect.left, event.clientY - rect.top)
    if (!to) return
    const { scale } = imageViewerState
    if (Math.hypot(to.u - from.u, to.v - from.v) * scale < MIN_STROKE_CANVAS) return

    vanishingLineDragState.setEdgeStrokeStart(null)
    onEdgeStroke({ from, to }, edgeSearchRadius(scale))
  }, [vanishingLineDragState, canvasRef, onEdgeStroke, edgePositionAt, imageViewerState, dragState])

  const handleMouseUp = useCallback((event: React.MouseEvent) => {
    finishEdgeStroke(event)
    curveClickTool?.release()
    panAndZoom.stopPan()
    pointDrag.stopPointDrag()
    vanishingLineDrag.stopVanishingLineDrag()
  }, [finishEdgeStroke, curveClickTool, panAndZoom, pointDrag, vanishingLineDrag])

  const handleMouseLeave = useCallback(() => {
    imageViewerState.setCurrentMousePos(null)
    curveClickTool?.release()
    panAndZoom.stopPan()
    pointDragState.setHoveredPoint(null)
    pointDragState.setHoveredEdge(null)
    pointDragState.setHoveredLine(null)
    pointDragState.setHoveredVanishingLine(null)

    if (onPointHover) {
      onPointHover(null)
    }

    if (onMousePositionChange) {
      onMousePositionChange(null)
    }

    pointDrag.stopPointDrag()
    vanishingLineDrag.stopVanishingLineDrag()
  }, [imageViewerState, curveClickTool, pointDragState, onPointHover, onMousePositionChange, panAndZoom, pointDrag, vanishingLineDrag])

  const handleContextMenu = useCallback((event: React.MouseEvent) => {
    const canvas = canvasRef.current
    if (!curveClickTool || !canvas) {
      clickHandlers.handleContextMenu(event)
      return
    }
    event.preventDefault()
    const rect = canvas.getBoundingClientRect()
    const at = transform.canvasToImageCoords(event.clientX - rect.left, event.clientY - rect.top)
    if (at) curveClickTool.removeAt(at, imageViewerState.scale)
  }, [canvasRef, clickHandlers, curveClickTool, transform, imageViewerState])

  const handleWheel = useCallback((event: React.WheelEvent) => {
    panAndZoom.handleWheel(event)
  }, [panAndZoom])

  return {
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
    handleContextMenu,
    handleWheel
  }
}
