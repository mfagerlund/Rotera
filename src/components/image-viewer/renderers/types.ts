import { MutableRefObject, RefObject } from 'react'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import type { Edge } from '../../../entities/edge'
import { VanishingLine } from '../../../entities/vanishing-line'
import type { ArucoMarker } from '../../../entities/aruco-marker'
import type { Circle } from '../../../entities/circle'
import { Viewpoint } from '../../../entities/viewpoint'
import { CanvasToImage, ImageToCanvas, ConstructionPreview } from '../types'
import { AXIS_COLORS } from '../../../constants/visualLanguage'

export { AXIS_COLORS }

export interface RenderParams {
  ctx: CanvasRenderingContext2D
  canvasEl: HTMLCanvasElement
  imageEl: HTMLImageElement
  viewpoint: Viewpoint
  worldPoints: Set<WorldPoint>
  lines: Map<string, Line>
  scale: number
  offset: { x: number; y: number }
  selectedPoints: WorldPoint[]
  selectedLines: Line[]
  selectedVanishingLines: VanishingLine[]
  markers: Set<ArucoMarker>
  selectedMarkers: ArucoMarker[]
  circles: Set<Circle>
  selectedCircles: Circle[]
  selectedEdges: Edge[]
  constraintHighlightedPoints: WorldPoint[]
  hoveredWorldPoint: WorldPoint | null
  hoveredPoint: WorldPoint | null
  hoveredEdge: Edge | null
  hoveredLine: Line | null
  isDraggingPoint: boolean
  draggedPoint: WorldPoint | null
  isDragging: boolean
  panVelocity: { x: number; y: number }
  constructionPreview: ConstructionPreview | null
  currentMousePos: { x: number; y: number } | null
  isPrecisionDrag: boolean
  isDragDropActive: boolean
  isPlacementModeActive: boolean
  isPointCreationActive: boolean
  isLoopTraceActive: boolean
  isVanishingLineActive: boolean
  isEdgeCornerActive: boolean
  isCurveClickActive: boolean
  isDraggingVanishingLine: boolean
  draggedVanishingLine: VanishingLine | null
  visibility: {
    worldPoints: boolean
    lines: boolean
    vanishingLines: boolean
    vanishingPoints: boolean
    perspectiveGrid: boolean
    cameraVanishingGeometry: boolean
    reprojectionErrors: boolean
  }
  canvasToImageCoords: CanvasToImage
  imageToCanvasCoords: ImageToCanvas
  precisionCanvasPosRef: MutableRefObject<{ x: number; y: number } | null>
  draggedPointImageCoordsRef: MutableRefObject<{ u: number; v: number } | null>
  onMovePoint: ((wp: WorldPoint, newU: number, newV: number) => void) | null
  canvasRef: RefObject<HTMLCanvasElement>
  imageRef: RefObject<HTMLImageElement>
}

