// Keyboard shortcuts for MainLayout
import { useEffect } from 'react'
import { WorldPoint } from '../entities/world-point'
import { Line as LineEntity } from '../entities/line'
import { ImagePoint } from '../entities/imagePoint'
import { Viewpoint } from '../entities/viewpoint'
import type { Project } from '../entities/project'
import { CoplanarPointsConstraint } from '../entities/constraints/coplanar-points-constraint'
import { deleteEntities, describeDeletion } from '../components/entities/deletion'
import type { DomainOperations } from './useDomainOperations'
import { ActiveTool } from './useMainLayoutState'
import { EntitySelection, ISelectable } from '../types/selectable'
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
  selection: EntitySelection
  project: Project | null
  operations: DomainOperations
  confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>
  clearSelection: () => void
  setEditingLine: (line: LineEntity | null) => void
  setEditingCoplanarConstraint: (constraint: CoplanarPointsConstraint | null) => void
  currentVanishingLineAxis: 'x' | 'y' | 'z'
  setCurrentVanishingLineAxis: (axis: 'x' | 'y' | 'z') => void
  currentViewpoint: Viewpoint | null
}

const TYPING_ELEMENTS = ['INPUT', 'TEXTAREA', 'SELECT']

const isTyping = (): boolean => TYPING_ELEMENTS.includes(document.activeElement?.tagName ?? '')

/** The selected entities, with the clicks of the selected points in the image on screen instead of the points themselves. */
function entitiesToDelete({ items }: EntitySelection, currentViewpoint: Viewpoint | null): ISelectable[] {
  const clicksOf = (entity: ISelectable): ImagePoint[] =>
    currentViewpoint && entity instanceof WorldPoint
      ? currentViewpoint.getImagePointsForWorldPoint(entity) as ImagePoint[]
      : []
  if (!items.some(entity => clicksOf(entity).length > 0)) return items
  return Array.from(new Set(items.flatMap(entity => entity instanceof WorldPoint ? clicksOf(entity) : [entity])))
}

export function useMainLayoutKeyboard({
  isConfirmDialogOpen,
  placementMode,
  cancelPlacementMode,
  activeTool,
  setActiveTool,
  selectedPointEntities,
  selectedLineEntities,
  selection,
  project,
  operations,
  confirm,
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
      if (event.key === 'Delete' && !isTyping()) {
        if (!project) return
        const entities = entitiesToDelete(selection, currentViewpoint)
        const message = describeDeletion(entities)
        if (message === null) return
        if (await confirm(message, { variant: 'danger', confirmLabel: 'Delete', cancelLabel: 'Cancel' })) {
          deleteEntities(entities, project, operations)
          clearSelection()
        }
        return
      }

      // Ctrl+C, Ctrl+P and the like belong to the browser
      if (event.ctrlKey || event.metaKey || event.altKey) return

      // Tool activation shortcuts (only if no input is focused)
      if (!isTyping()) {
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
    selection,
    project,
    operations,
    confirm,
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
