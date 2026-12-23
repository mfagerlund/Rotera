// Floating windows over the workspace: one list per entity kind, the optimization panel and the world point editor

import React from 'react'
import { observer } from 'mobx-react-lite'
import type { Viewpoint } from '../../entities/viewpoint'
import type { WorldPoint } from '../../entities/world-point'
import type { EntityPopupKey, EntityPopups } from '../../hooks/useMainLayoutState'
import { ENTITY_KIND_NAMES, type EntityListContext } from '../entities/entity-kinds'
import { EntityListWindow, type EntitySelectionProps } from '../entities/EntityListWindow'
import { OptimizationPanel } from '../OptimizationPanel'
import { WorldPointEditor } from '../WorldPointEditor'

interface BottomPanelProps extends EntitySelectionProps {
  entityPopups: EntityPopups
  onClosePopup: (popup: EntityPopupKey) => void
  listContext: EntityListContext
  optimizeTrigger: number
  onOptimizationComplete: (success: boolean) => void
  worldPointEditWindow: { isOpen: boolean; worldPoint: WorldPoint | null }
  onCloseWorldPointEdit: () => void
  onDeleteWorldPoint: (worldPoint: WorldPoint) => void
  viewpoints: Map<string, Viewpoint>
}

export const BottomPanel: React.FC<BottomPanelProps> = observer(({
  entityPopups,
  onClosePopup,
  listContext,
  optimizeTrigger,
  onOptimizationComplete,
  worldPointEditWindow,
  onCloseWorldPointEdit,
  onDeleteWorldPoint,
  viewpoints,
  ...selectionProps
}) => {
  const { project, currentViewpoint, operations, addImagePoint } = listContext
  const { selection, onSelect, onHover } = selectionProps

  return (
    <>
      {ENTITY_KIND_NAMES.map(kind => (
        <EntityListWindow
          key={kind}
          kind={kind}
          isOpen={entityPopups[kind] ?? false}
          onClose={() => onClosePopup(kind)}
          context={listContext}
          {...selectionProps}
        />
      ))}

      <OptimizationPanel
        isOpen={entityPopups.optimization ?? false}
        onClose={() => onClosePopup('optimization')}
        project={project}
        onOptimizationComplete={onOptimizationComplete}
        onSelect={(entity) => onSelect(entity, false, false)}
        onHover={onHover}
        isSelected={(entity) => selection.has(entity)}
        optimizeTrigger={optimizeTrigger}
      />

      {worldPointEditWindow.worldPoint && (
        <WorldPointEditor
          isOpen={worldPointEditWindow.isOpen}
          onClose={onCloseWorldPointEdit}
          worldPoint={worldPointEditWindow.worldPoint}
          onDeleteWorldPoint={onDeleteWorldPoint}
          onDeleteImagePoint={operations.deleteImagePointFromViewpoint}
          onAddImagePoint={addImagePoint}
          images={viewpoints}
          currentViewpoint={currentViewpoint}
        />
      )}
    </>
  )
})
