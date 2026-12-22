import type { WorldPointDto } from '../world-point/WorldPointDto'
import type { LineDto } from '../line/LineDto'
import type { ViewpointDto } from '../viewpoint/ViewpointDto'
import type { ImagePointDto } from '../imagePoint/ImagePointDto'
import type { ConstraintDto } from '../constraints/ConstraintDto'
import type { VanishingLineDto } from '../vanishing-line/VanishingLineDto'
import type { MeasurementUnits, Theme, WorkspaceType, VisualFeedbackLevel, ImageSortOrder } from './Project'
import type { ViewSettings } from '../../types/visibility'

// Format 2: line directions are 'free', 'x', 'y', 'z', 'xy', 'xz', 'yz'; the stored solution belongs to
// the right-handed camera. The app opens this format only: scripts/convert-to-format-2.ts rewrites
// files of formats 0 and 1.
export const CURRENT_FORMAT_VERSION = 2

export interface ProjectDto {
  formatVersion: number
  name: string
  worldPoints: WorldPointDto[]
  lines: LineDto[]
  viewpoints: ViewpointDto[]
  imagePoints: ImagePointDto[]
  constraints: ConstraintDto[]
  vanishingLines?: VanishingLineDto[]

  showPointNames: boolean
  autoSave: boolean
  theme: Theme
  measurementUnits: MeasurementUnits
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
