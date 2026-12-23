import { useState, useRef, MutableRefObject } from 'react'
import { CanvasOffset, CanvasPoint, ImageCoords, PanVelocity } from '../types'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import type { Edge } from '../../../entities/edge'

export interface ImageViewerState {
  scale: number
  setScale: (scale: number) => void
  offset: CanvasOffset
  setOffset: (offset: CanvasOffset | ((prev: CanvasOffset) => CanvasOffset)) => void
  imageLoaded: boolean
  setImageLoaded: (loaded: boolean) => void
  currentMousePos: CanvasPoint | null
  setCurrentMousePos: (pos: CanvasPoint | null) => void
  panVelocity: PanVelocity
  setPanVelocity: (velocity: PanVelocity) => void
}

export interface DragState {
  isDragging: boolean
  setIsDragging: (dragging: boolean) => void
  lastMousePos: CanvasPoint
  setLastMousePos: (pos: CanvasPoint) => void
  lastPanTime: number
  setLastPanTime: (time: number) => void
  isCtrlKeyPressed: boolean
  setIsCtrlKeyPressed: (pressed: boolean) => void
}

export interface PointDragState {
  isDraggingPoint: boolean
  setIsDraggingPoint: (dragging: boolean) => void
  draggedPoint: WorldPoint | null
  setDraggedPoint: (point: WorldPoint | null) => void
  dragStartPos: CanvasPoint
  setDragStartPos: (pos: CanvasPoint) => void
  isDragOverTarget: boolean
  setIsDragOverTarget: (isOver: boolean) => void
  dragStartImageCoordsRef: MutableRefObject<ImageCoords | null>
  draggedPointImageCoordsRef: MutableRefObject<ImageCoords | null>
  precisionPointerRef: MutableRefObject<ImageCoords | null>
  precisionCanvasPosRef: MutableRefObject<CanvasPoint | null>
}

export interface PrecisionDragState {
  isPrecisionDrag: boolean
  setIsPrecisionDrag: (isPrecision: boolean) => void
  isPrecisionToggleActive: boolean
  setIsPrecisionToggleActive: (isActive: boolean) => void
  isDragDropActive: boolean
  setIsDragDropActive: (isActive: boolean) => void
}

export interface AxisEdgeDragState {
  axisEdgeStart: ImageCoords | null
  setAxisEdgeStart: (start: ImageCoords | null) => void
  edgeStrokeStart: ImageCoords | null
  setEdgeStrokeStart: (start: ImageCoords | null) => void
  isDraggingAxisEdge: boolean
  setIsDraggingAxisEdge: (dragging: boolean) => void
  draggedAxisEdge: Edge | null
  setDraggedAxisEdge: (edge: Edge | null) => void
  axisEdgeDragMode: 'whole' | 'from' | 'to' | null
  setAxisEdgeDragMode: (mode: 'whole' | 'from' | 'to' | null) => void
  axisEdgeDragStartRef: MutableRefObject<{ from: ImageCoords; to: ImageCoords; mouseU: number; mouseV: number } | null>
}

export interface UseImageViewerStateReturn {
  imageViewerState: ImageViewerState
  dragState: DragState
  pointDragState: PointDragState
  precisionDragState: PrecisionDragState
  axisEdgeDragState: AxisEdgeDragState
}

export function useImageViewerState(): UseImageViewerStateReturn {
  const [scale, setScale] = useState<number>(1)
  const [offset, setOffset] = useState<CanvasOffset>({ x: 0, y: 0 })
  const [imageLoaded, setImageLoaded] = useState(false)
  const [currentMousePos, setCurrentMousePos] = useState<CanvasPoint | null>(null)
  const [panVelocity, setPanVelocity] = useState<PanVelocity>({ x: 0, y: 0 })

  const [isDragging, setIsDragging] = useState(false)
  const [lastMousePos, setLastMousePos] = useState<CanvasPoint>({ x: 0, y: 0 })
  const [lastPanTime, setLastPanTime] = useState(0)
  const [isCtrlKeyPressed, setIsCtrlKeyPressed] = useState(false)

  const [isDraggingPoint, setIsDraggingPoint] = useState(false)
  const [draggedPoint, setDraggedPoint] = useState<WorldPoint | null>(null)
  const [dragStartPos, setDragStartPos] = useState<CanvasPoint>({ x: 0, y: 0 })
  const [isDragOverTarget, setIsDragOverTarget] = useState(false)

  const dragStartImageCoordsRef = useRef<ImageCoords | null>(null)
  const draggedPointImageCoordsRef = useRef<ImageCoords | null>(null)
  const precisionPointerRef = useRef<ImageCoords | null>(null)
  const precisionCanvasPosRef = useRef<CanvasPoint | null>(null)

  const [isPrecisionDrag, setIsPrecisionDrag] = useState(false)
  const [isPrecisionToggleActive, setIsPrecisionToggleActive] = useState(false)
  const [isDragDropActive, setIsDragDropActive] = useState(false)

  const [axisEdgeStart, setAxisEdgeStart] = useState<ImageCoords | null>(null)
  const [edgeStrokeStart, setEdgeStrokeStart] = useState<ImageCoords | null>(null)
  const [isDraggingAxisEdge, setIsDraggingAxisEdge] = useState(false)
  const [draggedAxisEdge, setDraggedAxisEdge] = useState<Edge | null>(null)
  const [axisEdgeDragMode, setAxisEdgeDragMode] = useState<'whole' | 'from' | 'to' | null>(null)

  const axisEdgeDragStartRef = useRef<{ from: ImageCoords; to: ImageCoords; mouseU: number; mouseV: number } | null>(null)

  return {
    imageViewerState: {
      scale,
      setScale,
      offset,
      setOffset,
      imageLoaded,
      setImageLoaded,
      currentMousePos,
      setCurrentMousePos,
      panVelocity,
      setPanVelocity
    },
    dragState: {
      isDragging,
      setIsDragging,
      lastMousePos,
      setLastMousePos,
      lastPanTime,
      setLastPanTime,
      isCtrlKeyPressed,
      setIsCtrlKeyPressed
    },
    pointDragState: {
      isDraggingPoint,
      setIsDraggingPoint,
      draggedPoint,
      setDraggedPoint,
      dragStartPos,
      setDragStartPos,
      isDragOverTarget,
      setIsDragOverTarget,
      dragStartImageCoordsRef,
      draggedPointImageCoordsRef,
      precisionPointerRef,
      precisionCanvasPosRef
    },
    precisionDragState: {
      isPrecisionDrag,
      setIsPrecisionDrag,
      isPrecisionToggleActive,
      setIsPrecisionToggleActive,
      isDragDropActive,
      setIsDragDropActive
    },
    axisEdgeDragState: {
      axisEdgeStart,
      setAxisEdgeStart,
      edgeStrokeStart,
      setEdgeStrokeStart,
      isDraggingAxisEdge,
      setIsDraggingAxisEdge,
      draggedAxisEdge,
      setDraggedAxisEdge,
      axisEdgeDragMode,
      setAxisEdgeDragMode,
      axisEdgeDragStartRef
    }
  }
}
