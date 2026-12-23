import type { EdgeSegment } from '../../entities/imagePoint'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import type { ArucoMarker } from '../../entities/aruco-marker'
import type { CurveClickHandlers } from '../../hooks/useCurveClicks'
import type { Circle } from '../../entities/circle'
import { VanishingLine, VanishingLineAxis } from '../../entities/vanishing-line'

export interface CanvasPoint {
  x: number
  y: number
}

export interface ImageCoords {
  u: number
  v: number
}

export type CanvasOffset = CanvasPoint

export type PanVelocity = CanvasPoint

export interface ConstructionPreview {
  type: 'line' | 'loop-chain' | 'vanishing-line' | 'corner-edges' | 'rectangle'
  pointA?: WorldPoint
  pointB?: WorldPoint
  showToCursor?: boolean
  // For loop-chain type
  segments?: Array<{
    pointA: WorldPoint
    pointB: WorldPoint
    status: 'new' | 'exists' | 'building'
  }>
  // For vanishing-line type
  vanishingLineStart?: ImageCoords
  vanishingLineAxis?: VanishingLineAxis
  // For corner-edges type
  edges?: EdgeSegment[]
  corner?: ImageCoords | null
  edgeStrokeStart?: ImageCoords | null
  // For rectangle type: the corners so far, the top left one first, and what to write along the top and left sides
  outline?: ImageCoords[]
  sideLabels?: [string, string]
}

import { Line } from '../../entities/line'
import type { Edge } from '../../entities/edge'
import { VisibilitySettings, LockSettings } from '../../types/visibility'
import { ToolContext } from '../../types/tool-context'

export interface ImageViewerPropsBase {
  image: Viewpoint
  worldPoints: Set<WorldPoint>
  lineEntities?: Map<string, Line>
  selectedPoints: WorldPoint[]
  selectedLines?: Line[]
  constraintHighlightedPoints?: WorldPoint[]
  hoveredConstraintId: string | null
  hoveredWorldPoint?: WorldPoint | null
  placementMode?: { active: boolean; worldPoint: WorldPoint | null }
  isPointCreationActive?: boolean
  activeConstraintType?: string | null
  constructionPreview?: ConstructionPreview | null
  isVanishingLineActive?: boolean
  /** Set while the corner tool is active: a stroke along an edge, and how far from it to look for the edge. */
  onEdgeStroke?: (stroke: EdgeSegment, searchRadius: number) => void
  /** Set while clicks go to a curve */
  curveClickTool?: CurveClickHandlers
  currentVanishingLineAxis?: VanishingLineAxis
  visibility?: VisibilitySettings
  locking?: LockSettings
  toolContext?: ToolContext
}

export interface ImageViewerRenderState {
  viewpoint: Viewpoint
  worldPoints: Set<WorldPoint>
  lines: Map<string, Line>
  scale: number
  offset: CanvasOffset
  selectedPoints: WorldPoint[]
  selectedLines: Line[]
  selectedVanishingLines: VanishingLine[]
  markers: Set<ArucoMarker>
  selectedMarkers: ArucoMarker[]
  circles: Set<Circle>
  selectedCircles: Circle[]
  selectedEdges: Edge[]
  constraintHighlightedPoints: WorldPoint[]
  hoveredConstraintId: string | null
  hoveredWorldPoint: WorldPoint | null
  hoveredPoint: WorldPoint | null
  hoveredEdge: Edge | null
  hoveredLine: Line | null
  isDraggingPoint: boolean
  draggedPoint: WorldPoint | null
  isDragging: boolean
  panVelocity: PanVelocity
  constructionPreview: ConstructionPreview | null
  currentMousePos: CanvasPoint | null
  isPrecisionDrag: boolean
  isDragDropActive: boolean
  isPlacementModeActive: boolean
  isPointCreationActive: boolean
  isLoopTraceActive: boolean
  isVanishingLineActive: boolean
  isEdgeCornerActive: boolean
  isCurveClickActive: boolean
  currentVanishingLineAxis: VanishingLineAxis | undefined
  isDraggingVanishingLine: boolean
  draggedVanishingLine: VanishingLine | null
  visibility: VisibilitySettings
}

export type CanvasToImage = (canvasX: number, canvasY: number) => ImageCoords | null
export type ImageToCanvas = (u: number, v: number) => CanvasPoint
export type OnMovePoint = ((worldPoint: WorldPoint, u: number, v: number) => void) | undefined
