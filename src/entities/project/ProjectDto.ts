import type { WorldPointDto } from '../world-point/WorldPointDto'
import type { LineDto } from '../line/LineDto'
import type { ViewpointDto } from '../viewpoint/ViewpointDto'
import type { ImagePointDto } from '../imagePoint/ImagePointDto'
import type { ConstraintDto } from '../constraints/ConstraintDto'
import type { ArucoMarkerDto } from '../aruco-marker/ArucoMarkerDto'
import type { CircleDto } from '../circle'
import type { VanishingLineDto } from '../vanishing-line/VanishingLineDto'
import type { WorldUnit, Theme, WorkspaceType, VisualFeedbackLevel, ImageSortOrder } from './Project'
import type { ViewSettings } from '../../types/visibility'

// Format 2: line directions are 'free', 'x', 'y', 'z', 'xy', 'xz', 'yz'; the stored solution belongs to
// the right-handed camera. Format 3: ArUco markers are entities (arucoMarkers). Format 4: the
// project has one worldUnit, and marker sizes are in it. Format 5: circles. Format 6: a marker's size may be null, and
// markers can share one. The app opens the current format only: scripts/convert-project-format.ts rewrites older files.
export const CURRENT_FORMAT_VERSION = 6

export interface ProjectDto {
  formatVersion: number
  name: string
  worldPoints: WorldPointDto[]
  lines: LineDto[]
  viewpoints: ViewpointDto[]
  imagePoints: ImagePointDto[]
  constraints: ConstraintDto[]
  arucoMarkers: ArucoMarkerDto[]
  circles: CircleDto[]
  vanishingLines?: VanishingLineDto[]

  showPointNames: boolean
  autoSave: boolean
  theme: Theme
  worldUnit: WorldUnit
  precisionDigits: number
  showConstraintGlyphs: boolean
  showMeasurements: boolean
  autoOptimize: boolean
  gridVisible: boolean
  snapToGrid: boolean
  defaultWorkspace: WorkspaceType
  showConstructionGeometry: boolean
  enableSmartSnapping: boolean
  constraintPreview: boolean
  visualFeedbackLevel: VisualFeedbackLevel
  viewSettings?: ViewSettings
  imageSortOrder?: ImageSortOrder
  optimizationMaxIterations?: number
  leftSidebarWidth?: number
  imageHeights?: Record<string, number>
  lockCameraPoses?: boolean
  lastMedianReprojectionError?: number
  lastRmsReprojectionError?: number
}
