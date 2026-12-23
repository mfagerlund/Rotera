import { useCallback } from 'react'
import type { Line } from '../../../entities/line'
import type { WorldPoint } from '../../../entities/world-point'
import type { Circle } from '../../../entities/circle'
import type { CoplanarPointsConstraint } from '../../../entities/constraints/coplanar-points-constraint'
import type { ISelectable } from '../../../types/selectable'
import type { WorldViewRef } from '../../WorldView'
import type { ActiveTool } from '../../../hooks/useMainLayoutState'

interface UseBottomPanelHandlersProps {
  deleteWorldPoint: (worldPoint: WorldPoint) => void
  handleEntityClick: (entity: ISelectable, ctrlKey: boolean, shiftKey: boolean) => void
  setEditingCoplanarConstraint: (constraint: CoplanarPointsConstraint | null) => void
  setActiveTool: (tool: ActiveTool) => void
  closeWorldPointEdit: () => void
  worldViewRef: React.RefObject<WorldViewRef>
}

export const useBottomPanelHandlers = ({
  deleteWorldPoint,
  handleEntityClick,
  setEditingCoplanarConstraint,
  setActiveTool,
  closeWorldPointEdit,
  worldViewRef,
}: UseBottomPanelHandlersProps) => {
  const handleEditCoplanarConstraint = useCallback((constraint: CoplanarPointsConstraint) => {
    setEditingCoplanarConstraint(constraint)
    setActiveTool('plane')
  }, [setEditingCoplanarConstraint, setActiveTool])

  const handleMarkEdge = useCallback((line: Line) => {
    handleEntityClick(line, false, false)
    setActiveTool('edge')
  }, [handleEntityClick, setActiveTool])

  const handleEditCircle = useCallback((circle: Circle) => {
    handleEntityClick(circle, false, false)
    setActiveTool('circle')
  }, [handleEntityClick, setActiveTool])

  const handleOptimizationComplete = useCallback((success: boolean) => {
    const worldView = worldViewRef.current
    if (!success || !worldView) return
    // The camera looked through may have moved
    if (worldView.getViewedViewpoint()) worldView.refreshCameraView()
    else worldView.zoomFit()
  }, [worldViewRef])

  const handleDeleteWorldPoint = useCallback((worldPoint: WorldPoint) => {
    deleteWorldPoint(worldPoint)
    closeWorldPointEdit()
  }, [deleteWorldPoint, closeWorldPointEdit])

  return {
    handleEditCoplanarConstraint,
    handleEditCircle,
    handleMarkEdge,
    handleOptimizationComplete,
    handleDeleteWorldPoint
  }
}
