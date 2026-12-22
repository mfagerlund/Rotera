// ImageNavigationToolbar types

import type { Project } from '../../entities/project'
import type { Viewpoint } from '../../entities/viewpoint'
import type { ArucoMarker } from '../../entities/aruco-marker'
import type { WorldPoint } from '../../entities/world-point'

export interface ImageNavigationToolbarRef {
  triggerAddImage: () => void
}

export interface ImageNavigationToolbarProps {
  project: Project
  images: Viewpoint[]
  currentViewpoint: Viewpoint | null
  worldPoints: WorldPoint[]
  selectedWorldPoints: WorldPoint[]
  hoveredWorldPoint: WorldPoint | null
  isCreatingConstraint: boolean
  onImageSelect: (viewpoint: Viewpoint) => void
  onImageAdd: (file: File) => Promise<Viewpoint | undefined>
  onImageRename: (viewpoint: Viewpoint, newName: string) => void
  onImageDelete: (viewpoint: Viewpoint) => void
  getImagePointCount: (viewpoint: Viewpoint) => number
  getSelectedPointsInImage: (viewpoint: Viewpoint) => number
  imageHeights: Record<string, number>
  onImageHeightChange: (viewpoint: Viewpoint, height: number) => void
  imageSortOrder: string[]
  onImageReorder: (newOrder: string[]) => void
  onWorldPointHover?: (worldPoint: WorldPoint | null) => void
  onWorldPointClick?: (worldPoint: WorldPoint, ctrlKey: boolean, shiftKey: boolean) => void
  onWorldPointRightClick?: (worldPoint: WorldPoint) => void
  onCopyPointsToCurrentImage?: (sourceViewpoint: Viewpoint) => void
  onViewFromCamera?: (viewpoint: Viewpoint) => void
  onShowInImageView?: (viewpoint: Viewpoint) => void
  onDetectMarkers?: (viewpoint: Viewpoint) => void
}

export interface ImageNavigationItemProps {
  image: Viewpoint
  /** The ArUco markers whose corners are marked in the image */
  markers: ArucoMarker[]
  worldPoints: WorldPoint[]
  selectedWorldPoints: WorldPoint[]
  hoveredWorldPoint: WorldPoint | null
  isActive: boolean
  pointCount: number
  selectedPointCount: number
  selectedWorldPointCount: number
  onClick: () => void
  onEdit: () => void
  onRename: (newName: string) => void
  onDelete: () => void
  thumbnailHeight: number
  onThumbnailHeightChange: (height: number) => void
  isDragging: boolean
  isDragOver: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onDragOver: () => void
  onDragLeave: () => void
  onDrop: () => void
  onWorldPointHover?: (worldPoint: WorldPoint | null) => void
  onWorldPointClick?: (worldPoint: WorldPoint, ctrlKey: boolean, shiftKey: boolean) => void
  onWorldPointRightClick?: (worldPoint: WorldPoint) => void
  onCopyPointsToCurrentImage?: (sourceViewpoint: Viewpoint) => void
  onViewFromCamera?: (viewpoint: Viewpoint) => void
  onShowInImageView?: (viewpoint: Viewpoint) => void
  onDetectMarkers?: (viewpoint: Viewpoint) => void
  currentViewpoint: Viewpoint | null
}
