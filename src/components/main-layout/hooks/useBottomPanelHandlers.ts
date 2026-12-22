import { useCallback } from 'react'
import type { Project } from '../../../entities/project'
import type { Line } from '../../../entities/line'
import type { WorldPoint } from '../../../entities/world-point'
import type { ArucoMarker } from '../../../entities/aruco-marker'
import type { Circle } from '../../../entities/circle'
import type { Viewpoint } from '../../../entities/viewpoint'
import type { Constraint } from '../../../entities/constraints'
import type { CoplanarPointsConstraint } from '../../../entities/constraints/coplanar-points-constraint'
import type { WorldViewRef } from '../../WorldView'
import type { ImagePointReference } from '../../ImagePointsManager'
import type { ActiveTool, EntityPopupKey } from '../../../hooks/useMainLayoutState'

interface UseBottomPanelHandlersProps {
  project: Project | null
  deleteLine: (line: Line) => void
  deleteConstraint: (constraint: Constraint) => void
  deleteWorldPoint: (worldPoint: WorldPoint) => void
  deleteArucoMarker: (marker: ArucoMarker) => void
  deleteCircle: (circle: Circle) => void
  deleteImagePointFromViewpoint: (worldPoint: WorldPoint, viewpoint: Viewpoint) => boolean
  handleEntityClick: (entity: unknown, ctrlKey: boolean, shiftKey: boolean) => void
  handleEditLineOpen: (line: Line) => void
  setEntityPopup: (popup: EntityPopupKey, value: boolean) => void
  setEditingCoplanarConstraint: (constraint: CoplanarPointsConstraint | null) => void
  setActiveTool: (tool: ActiveTool) => void
  closeWorldPointEdit: () => void
  worldViewRef: React.RefObject<WorldViewRef>
}

export const useBottomPanelHandlers = ({
  project,
  deleteLine,
  deleteConstraint,
  deleteWorldPoint,
  deleteArucoMarker,
  deleteCircle,
  deleteImagePointFromViewpoint,
  handleEntityClick,
  handleEditLineOpen,
  setEntityPopup,
  setEditingCoplanarConstraint,
  setActiveTool,
  closeWorldPointEdit,
  worldViewRef,
}: UseBottomPanelHandlersProps) => {
  const handleEditLine = useCallback((line: Line) => {
    handleEditLineOpen(line)
    setEntityPopup('showLinesPopup', false)
  }, [handleEditLineOpen, setEntityPopup])

  const handleDeleteAllLines = useCallback(() => {
    if (!project) return
    Array.from(project.lines).forEach(line => deleteLine(line))
  }, [project, deleteLine])

  const handleSelectLine = useCallback((line: Line) => {
    handleEntityClick(line, false, false)
  }, [handleEntityClick])

  const handleDeleteAllImagePoints = useCallback(() => {
    if (!project) return
    Array.from(project.imagePoints).forEach(ip =>
      deleteImagePointFromViewpoint(ip.worldPoint as WorldPoint, ip.viewpoint as Viewpoint)
    )
  }, [project, deleteImagePointFromViewpoint])

  const handleDeleteAllConstraints = useCallback(() => {
    if (!project) return
    Array.from(project.constraints).forEach(c => deleteConstraint(c))
  }, [project, deleteConstraint])

  const handleEditCoplanarConstraint = useCallback((constraint: CoplanarPointsConstraint) => {
    setEditingCoplanarConstraint(constraint)
    setActiveTool('plane')
  }, [setEditingCoplanarConstraint, setActiveTool])

  const handleDeleteAllCoplanarConstraints = useCallback(() => {
    project?.coplanarConstraints.forEach(c => deleteConstraint(c))
  }, [project, deleteConstraint])

  const handleSelectCoplanarConstraint = useCallback((constraint: CoplanarPointsConstraint) => {
    handleEntityClick(constraint, false, false)
  }, [handleEntityClick])

  const handleDeleteAllArucoMarkers = useCallback(() => {
    if (!project) return
    Array.from(project.arucoMarkers).forEach(marker => deleteArucoMarker(marker))
  }, [project, deleteArucoMarker])

  const handleSelectArucoMarker = useCallback((marker: ArucoMarker) => {
    handleEntityClick(marker, false, false)
  }, [handleEntityClick])

  const handleDeleteAllCircles = useCallback(() => {
    if (!project) return
    Array.from(project.circles).forEach(circle => deleteCircle(circle))
  }, [project, deleteCircle])

  const handleSelectCircle = useCallback((circle: Circle) => {
    handleEntityClick(circle, false, false)
  }, [handleEntityClick])

  const handleMarkEdge = useCallback((line: Line) => {
    handleEntityClick(line, false, false)
    setActiveTool('edge')
  }, [handleEntityClick, setActiveTool])

  const handleEditCircle = useCallback((circle: Circle) => {
    handleEntityClick(circle, false, false)
    setActiveTool('circle')
  }, [handleEntityClick, setActiveTool])

  const handleOptimizationStart = useCallback(() => {
    // No special handling needed - optimization will mark dirty via MobX reaction
  }, [])

  const handleOptimizationComplete = useCallback((success: boolean, message?: string) => {
    // Optimization changes entities (optimizedXyz), which triggers MobX dirty marking
    if (success && worldViewRef.current) {
      // If viewing through a camera, refresh that view (camera position may have moved)
      // Otherwise, zoom to fit
      const viewedViewpoint = worldViewRef.current.getViewedViewpoint()
      if (viewedViewpoint) {
        worldViewRef.current.refreshCameraView()
      } else {
        worldViewRef.current.zoomFit()
      }
    }
  }, [worldViewRef])

  const handleSelectWorldPoint = useCallback((worldPoint: WorldPoint) => {
    handleEntityClick(worldPoint, false, false)
  }, [handleEntityClick])

  const handleDeleteWorldPoint = useCallback((worldPoint: WorldPoint) => {
    deleteWorldPoint(worldPoint)
    closeWorldPointEdit()
  }, [deleteWorldPoint, closeWorldPointEdit])

  const handleDeleteAllWorldPoints = useCallback(() => {
    if (!project) return
    Array.from(project.worldPoints).forEach(wp => deleteWorldPoint(wp))
  }, [project, deleteWorldPoint])

  const handleDeleteImagePoint = useCallback((ref: ImagePointReference) => {
    deleteImagePointFromViewpoint(ref.worldPoint as WorldPoint, ref.viewpoint as Viewpoint)
  }, [deleteImagePointFromViewpoint])

  return {
    handleEditLine,
    handleDeleteAllLines,
    handleSelectLine,
    handleDeleteAllImagePoints,
    handleDeleteAllConstraints,
    handleEditCoplanarConstraint,
    handleDeleteAllCoplanarConstraints,
    handleSelectCoplanarConstraint,
    handleDeleteAllArucoMarkers,
    handleSelectArucoMarker,
    handleDeleteAllCircles,
    handleSelectCircle,
    handleEditCircle,
    handleMarkEdge,
    handleOptimizationStart,
    handleOptimizationComplete,
    handleSelectWorldPoint,
    handleDeleteWorldPoint,
    handleDeleteAllWorldPoints,
    handleDeleteImagePoint
  }
}
