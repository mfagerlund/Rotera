// Keyboard shortcuts for MainLayout
import { useEffect } from 'react'
import { WorldPoint } from '../entities/world-point'
import { Line as LineEntity } from '../entities/line'
import { VanishingLine } from '../entities/vanishing-line'
import type { ArucoMarker } from '../entities/aruco-marker'
import type { Circle } from '../entities/circle'
import type { Edge } from '../entities/edge'
import { Viewpoint } from '../entities/viewpoint'
import { Plane } from '../entities/plane'
import { Constraint } from '../entities/constraint'
import { CoplanarPointsConstraint } from '../entities/constraints/coplanar-points-constraint'
import { ActiveTool } from './useMainLayoutState'
import { ISelectable, SelectableType } from '../types/selectable'
import { getSelectionPoints, MIN_COPLANAR_POINTS } from '../utils/selectionPoints'

interface ConfirmOptions {
  variant?: 'danger' | 'primary'
  confirmLabel?: string
  cancelLabel?: string
  showMessage?: boolean
}

interface UseMainLayoutKeyboardParams {
  isConfirmDialogOpen: boolean
  placementMode: { active: boolean; worldPoint: WorldPoint | null }
  cancelPlacementMode: () => void
  activeTool: ActiveTool
  setActiveTool: (tool: ActiveTool) => void
  selectedPointEntities: WorldPoint[]
  selectedLineEntities: LineEntity[]
  selectedPlaneEntities: Plane[]
  selectedVanishingLineEntities: VanishingLine[]
  getSelectedByType: <T extends ISelectable>(type: SelectableType) => T[]
  confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>
  deleteConstraint: (constraint: Constraint) => void
  deleteLine: (line: LineEntity) => void
  deleteWorldPoint: (point: WorldPoint) => void
  deleteArucoMarker: (marker: ArucoMarker) => void
  deleteCircle: (circle: Circle) => void
  deleteEdge: (edge: Edge) => void
  deleteImagePointFromViewpoint: (worldPoint: WorldPoint, viewpoint: Viewpoint) => boolean
  deleteVanishingLine: (vanishingLine: VanishingLine) => void
  clearSelection: () => void
  setEditingLine: (line: LineEntity | null) => void
  setEditingCoplanarConstraint: (constraint: CoplanarPointsConstraint | null) => void
  currentVanishingLineAxis: 'x' | 'y' | 'z'
  setCurrentVanishingLineAxis: (axis: 'x' | 'y' | 'z') => void
  currentViewpoint: Viewpoint | null
}

export function useMainLayoutKeyboard({
  isConfirmDialogOpen,
  placementMode,
  cancelPlacementMode,
  activeTool,
  setActiveTool,
  selectedPointEntities,
  selectedLineEntities,
  selectedPlaneEntities,
  selectedVanishingLineEntities,
  getSelectedByType,
  confirm,
  deleteConstraint,
  deleteLine,
  deleteWorldPoint,
  deleteArucoMarker,
  deleteCircle,
  deleteEdge,
  deleteImagePointFromViewpoint,
  deleteVanishingLine,
  clearSelection,
  setEditingLine,
  setEditingCoplanarConstraint,
  currentVanishingLineAxis,
  setCurrentVanishingLineAxis,
  currentViewpoint
}: UseMainLayoutKeyboardParams) {

  useEffect(() => {
    const handleKeyDown = async (event: KeyboardEvent) => {
      // Don't handle keyboard shortcuts if confirm dialog is open
      if (isConfirmDialogOpen) {
        return
      }

      // Escape key handling - always deselect tool, also cancel placement if active
      if (event.key === 'Escape') {
        if (placementMode.active) {
          cancelPlacementMode()
        }
        if (activeTool !== 'select') {
          setActiveTool('select')
        }
        return
      }

      // Delete key handling
      if (event.key === 'Delete' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        const selectedPoints = selectedPointEntities
        const selectedLines = selectedLineEntities
        const selectedPlanes = selectedPlaneEntities
        const selectedVanishingLines = selectedVanishingLineEntities
        const selectedConstraints = getSelectedByType('constraint')
        const selectedMarkers = getSelectedByType<ArucoMarker>('arucoMarker')
        const selectedCircles = getSelectedByType<Circle>('circle')
        const selectedEdges = getSelectedByType<Edge>('edge').filter(edge => edge.exists)

        const totalSelected = selectedPoints.length + selectedLines.length + selectedPlanes.length + selectedVanishingLines.length + selectedConstraints.length + selectedMarkers.length + selectedCircles.length + selectedEdges.length

        if (totalSelected === 0) return

        // When we have a current viewpoint and selected points, delete image points from that viewpoint
        // (not the world points themselves, unless it's their last image point)
        const hasPointsInCurrentView = currentViewpoint && selectedPoints.length > 0 &&
          selectedPoints.some(point => currentViewpoint.getImagePointsForWorldPoint(point).length > 0)

        // Build message
        const parts: string[] = []
        if (selectedPoints.length > 0) {
          if (hasPointsInCurrentView) {
            parts.push(`${selectedPoints.length} image point${selectedPoints.length > 1 ? 's' : ''} from current view`)
          } else {
            parts.push(`${selectedPoints.length} world point${selectedPoints.length > 1 ? 's' : ''}`)
          }
        }
        if (selectedLines.length > 0) parts.push(`${selectedLines.length} line${selectedLines.length > 1 ? 's' : ''}`)
        if (selectedVanishingLines.length > 0) parts.push(`${selectedVanishingLines.length} vanishing line${selectedVanishingLines.length > 1 ? 's' : ''}`)
        if (selectedPlanes.length > 0) parts.push(`${selectedPlanes.length} plane${selectedPlanes.length > 1 ? 's' : ''}`)
        if (selectedConstraints.length > 0) parts.push(`${selectedConstraints.length} constraint${selectedConstraints.length > 1 ? 's' : ''}`)
        if (selectedMarkers.length > 0) parts.push(`${selectedMarkers.length} marker${selectedMarkers.length > 1 ? 's' : ''} with corner points in every image`)
        if (selectedCircles.length > 0) parts.push(`${selectedCircles.length} circle${selectedCircles.length > 1 ? 's' : ''} with clicks in every image`)
        if (selectedEdges.length > 0) parts.push(`${selectedEdges.length} edge${selectedEdges.length > 1 ? 's' : ''}`)

        const message = `Delete ${parts.join(', ')}?`

        if (await confirm(message, { variant: 'danger', confirmLabel: 'Delete', cancelLabel: 'Cancel' })) {
          selectedConstraints.forEach(constraint => deleteConstraint(constraint as Constraint))
          selectedEdges.forEach(edge => deleteEdge(edge))
          selectedLineEntities.forEach(line => deleteLine(line))
          selectedVanishingLineEntities.forEach(vl => deleteVanishingLine(vl))
          selectedMarkers.forEach(marker => deleteArucoMarker(marker))
          selectedCircles.forEach(circle => deleteCircle(circle))
          selectedPlanes.forEach(() => {
            console.warn('Plane deletion not yet implemented')
          })

          // Delete image points from current viewpoint (not world points)
          if (hasPointsInCurrentView && currentViewpoint) {
            selectedPointEntities.forEach(point => {
              deleteImagePointFromViewpoint(point, currentViewpoint)
            })
          } else {
            // Fallback: delete world points if no current viewpoint
            selectedPointEntities.forEach(point => deleteWorldPoint(point))
          }

          clearSelection()
        }
        return
      }

      // Ctrl+C, Ctrl+P and the like belong to the browser
      if (event.ctrlKey || event.metaKey || event.altKey) return

      // Tool activation shortcuts (only if no input is focused)
      if (document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        switch (event.key.toLowerCase()) {
          case 'w':
            setActiveTool(activeTool === 'point' ? 'select' : 'point')
            break
          case 'l':
            if (selectedPointEntities.length <= 2) {
              if (activeTool === 'line') {
                setActiveTool('select')
                setEditingLine(null)
              } else {
                setEditingLine(null)
                setActiveTool('line')
              }
            }
            break
          case 'o':
            setActiveTool(activeTool === 'loop' ? 'select' : 'loop')
            break
          case 'e':
            setActiveTool(activeTool === 'edgeCorner' ? 'select' : 'edgeCorner')
            break
          case 'c':
            setActiveTool(activeTool === 'circle' ? 'select' : 'circle')
            break
          case 'g':
            setActiveTool(activeTool === 'edge' ? 'select' : 'edge')
            break
          case 'r':
            setActiveTool(activeTool === 'rectangle' ? 'select' : 'rectangle')
            break
          case 'p':
            if (activeTool === 'plane') {
              setActiveTool('select')
              setEditingCoplanarConstraint(null)
            } else if (getSelectionPoints(selectedPointEntities, selectedLineEntities).length >= MIN_COPLANAR_POINTS) {
              setEditingCoplanarConstraint(null)
              setActiveTool('plane')
            }
            break
          case 'v':
            setActiveTool(activeTool === 'vanishing' ? 'select' : 'vanishing')
            break
          case 'd':
            setActiveTool(activeTool === 'orientationPaint' ? 'select' : 'orientationPaint')
            break
          case 'x':
            if (activeTool === 'vanishing') {
              setCurrentVanishingLineAxis('x')
            }
            break
          case 'y':
            if (activeTool === 'vanishing') {
              setCurrentVanishingLineAxis('y')
            }
            break
          case 'z':
            if (activeTool === 'vanishing') {
              setCurrentVanishingLineAxis('z')
            }
            break
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    placementMode.active,
    activeTool,
    selectedPointEntities,
    selectedLineEntities,
    selectedPlaneEntities,
    selectedVanishingLineEntities,
    getSelectedByType,
    confirm,
    deleteConstraint,
    deleteLine,
    deleteWorldPoint,
    deleteArucoMarker,
    deleteCircle,
    deleteEdge,
    deleteImagePointFromViewpoint,
    deleteVanishingLine,
    clearSelection,
    isConfirmDialogOpen,
    cancelPlacementMode,
    setActiveTool,
    setEditingLine,
    setEditingCoplanarConstraint,
    currentVanishingLineAxis,
    setCurrentVanishingLineAxis,
    currentViewpoint
  ])
}
