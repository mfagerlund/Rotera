import { useCallback, RefObject } from 'react'
import { edgeSearchRadius } from '../../../calibration/edge-line-fit'
import { cornerSearchRadius } from '../../../calibration/find-corner'
import type { ImageCoords } from '../types'
import { MIN_STROKE_CANVAS, type CurveClickHandlers } from '../../../hooks/useCurveClicks'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import type { Edge } from '../../../entities/edge'
import type { EdgeSegment } from '../../../entities/imagePoint'
import type { AxisName } from '../../../entities/circle'
import type { ISelectable } from '../../../types/selectable'
import { ImageViewerState, DragState, PointDragState, PrecisionDragState, AxisEdgeDragState } from './useImageViewerState'
import { UseSelectionManagerReturn } from './useSelectionManager'
import { UseImageTransformReturn } from './useImageTransform'
import { PrecisionModeHandlers } from '../../../hooks/usePrecisionMode'
import { useMousePanAndZoom } from './useMousePanAndZoom'
import { usePointDragHandlers } from './usePointDragHandlers'
import { useAxisEdgeDragHandlers } from './useAxisEdgeDragHandlers'
import { useMouseClickHandlers } from './useMouseClickHandlers'
import { useKeyboardHandlers } from './useKeyboardHandlers'

export interface UseImageViewerEventsParams {
  canvasRef: RefObject<HTMLCanvasElement>
  imageViewerState: ImageViewerState
  dragState: DragState
  pointDragState: PointDragState
  precisionDragState: PrecisionDragState
  axisEdgeDragState: AxisEdgeDragState
  selectionManager: UseSelectionManagerReturn
  transform: UseImageTransformReturn
  precisionMode: PrecisionModeHandlers
  placementMode: { active: boolean; worldPoint: WorldPoint | null }
  isPointCreationActive: boolean
  isLoopTraceActive: boolean
  isAxisEdgeActive: boolean
  onEdgeStroke?: (stroke: EdgeSegment, searchRadius: number) => void
  onCornerClick?: (at: ImageCoords, searchRadius: number) => void
  curveClickTool?: CurveClickHandlers
  currentEdgeAxis?: AxisName
  onPointClick: (worldPoint: WorldPoint, ctrlKey: boolean, shiftKey: boolean) => void
  onLineClick?: (lineEntity: Line, ctrlKey: boolean, shiftKey: boolean) => void
  onCreatePoint?: (u: number, v: number) => void
  onMovePoint?: (worldPoint: WorldPoint, u: number, v: number) => void
  onEntityHover: (entity: ISelectable | null) => void
  onPointRightClick?: (worldPoint: WorldPoint) => void
  onLineRightClick?: (lineEntity: Line) => void
  onEdgeRightClick?: (edge: Edge) => void
  onEmptySpaceClick?: (shiftKey: boolean) => void
  onCreateAxisEdge?: (from: { u: number; v: number }, to: { u: number; v: number }) => void
  onEntityClick: (entity: ISelectable, ctrlKey: boolean, shiftKey: boolean) => void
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
  axisEdgeDragState,
  selectionManager,
  transform,
  precisionMode,
  placementMode,
  isPointCreationActive,
  isLoopTraceActive,
  isAxisEdgeActive,
  onEdgeStroke,
  onCornerClick,
  curveClickTool,
  currentEdgeAxis,
  onPointClick,
  onLineClick,
  onCreatePoint,
  onMovePoint,
  onEntityHover,
  onPointRightClick,
  onLineRightClick,
  onEdgeRightClick,
  onEmptySpaceClick,
  onCreateAxisEdge,
  onEntityClick,
  onMousePositionChange,
  onEscapePressed
}: UseImageViewerEventsParams): UseImageViewerEventsReturn {

  const placementModeActive = placementMode?.active ?? false
  const creationContextActive = placementModeActive || isPointCreationActive || isLoopTraceActive || isAxisEdgeActive || !!onEdgeStroke || !!curveClickTool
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

  // Drag handlers of edges along an axis
  const axisEdgeDrag = useAxisEdgeDragHandlers({
    pointDragState,
    precisionDragState,
    axisEdgeDragState,
    transform,
    precisionMode,
    onCreateAxisEdge
  })

  // Click handlers
  const clickHandlers = useMouseClickHandlers({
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
  })

  // Keyboard handlers
  useKeyboardHandlers({
    canvasRef,
    imageViewerState,
    dragState,
    pointDragState,
    precisionDragState,
    axisEdgeDragState,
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
        if (!axisEdgeDragState.edgeStrokeStart) {
          axisEdgeDragState.setEdgeStrokeStart(edgePositionAt(x, y))
        }
      } else if (isAxisEdgeActive && onCreateAxisEdge) {
        axisEdgeDrag.handleAxisEdgeClick(x, y)
      } else if (placementMode.active && onCreatePoint) {
        clickHandlers.handlePlacementClick(x, y)
      } else {
        const axisEdgePart = clickHandlers.handleClick(x, y, event.ctrlKey, event.shiftKey)
        const segment = axisEdgePart?.edge.axisStroke?.segment
        if (axisEdgePart && segment) {
          axisEdgeDragState.setDraggedAxisEdge(axisEdgePart.edge)
          axisEdgeDragState.setAxisEdgeDragMode(axisEdgePart.part)
          const imageCoords = transform.canvasToImageCoordsUnbounded(x, y)
          if (imageCoords) {
            axisEdgeDragState.axisEdgeDragStartRef.current = {
              from: { ...segment.from },
              to: { ...segment.to },
              mouseU: imageCoords.u,
              mouseV: imageCoords.v
            }
          }
        }
      }
    }
  }, [
    canvasRef,
    pointDragState,
    precisionDragState,
    axisEdgeDragState,
    transform,
    placementMode,
    isAxisEdgeActive,
    onEdgeStroke,
    curveClickTool,
    imageViewerState,
    onCreateAxisEdge,
    onCreatePoint,
    panAndZoom,
    axisEdgeDrag,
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
    } else if (axisEdgeDragState.draggedAxisEdge && axisEdgeDragState.axisEdgeDragMode && axisEdgeDragState.axisEdgeDragStartRef.current) {
      axisEdgeDrag.updateAxisEdgeDrag(x, y)
    } else if (pointDragState.draggedPoint && onMovePoint) {
      pointDrag.updatePointDrag(x, y)
    } else {
      pointDrag.handleHoverDuringPlacement(x, y)
      const at = curveClickTool && edgePositionAt(x, y)
      if (at) curveClickTool?.drag(at)

      onEntityHover(selectionManager.findNearbyEntity(x, y))
    }
  }, [
    canvasRef,
    dragState,
    imageViewerState,
    pointDragState,
    precisionDragState,
    axisEdgeDragState,
    selectionManager,
    transform,
    onMovePoint,
    curveClickTool,
    onMousePositionChange,
    onEntityHover,
    panAndZoom,
    pointDrag,
    axisEdgeDrag,
    edgePositionAt
  ])

  // Ends a stroke that was dragged, or whose second end was clicked. A click in place only starts one, a double
  // click in place asks for the corner there
  const finishEdgeStroke = useCallback((event: React.MouseEvent) => {
    const from = axisEdgeDragState.edgeStrokeStart
    const canvas = canvasRef.current
    if (!onEdgeStroke || !from || !canvas || event.button !== 0 || dragState.isDragging) return

    const rect = canvas.getBoundingClientRect()
    const to = edgePositionAt(event.clientX - rect.left, event.clientY - rect.top)
    if (!to) return
    const { scale } = imageViewerState
    if (Math.hypot(to.u - from.u, to.v - from.v) * scale < MIN_STROKE_CANVAS) {
      if (event.detail < 2) return
      axisEdgeDragState.setEdgeStrokeStart(null)
      onCornerClick?.(to, cornerSearchRadius(scale))
      return
    }

    axisEdgeDragState.setEdgeStrokeStart(null)
    onEdgeStroke({ from, to }, edgeSearchRadius(scale))
  }, [axisEdgeDragState, canvasRef, onEdgeStroke, onCornerClick, edgePositionAt, imageViewerState, dragState])

  const handleMouseUp = useCallback((event: React.MouseEvent) => {
    finishEdgeStroke(event)
    curveClickTool?.release()
    panAndZoom.stopPan()
    pointDrag.stopPointDrag()
    axisEdgeDrag.stopAxisEdgeDrag()
  }, [finishEdgeStroke, curveClickTool, panAndZoom, pointDrag, axisEdgeDrag])

  const handleMouseLeave = useCallback(() => {
    imageViewerState.setCurrentMousePos(null)
    curveClickTool?.release()
    panAndZoom.stopPan()
    onEntityHover(null)

    if (onMousePositionChange) {
      onMousePositionChange(null)
    }

    pointDrag.stopPointDrag()
    axisEdgeDrag.stopAxisEdgeDrag()
  }, [imageViewerState, curveClickTool, onEntityHover, onMousePositionChange, panAndZoom, pointDrag, axisEdgeDrag])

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
