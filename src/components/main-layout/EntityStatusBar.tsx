import React from 'react'
import { observer } from 'mobx-react-lite'
import type { Project } from '../../entities/project'
import type { EntityPopupKey } from '../../hooks/useMainLayoutState'
import type { EntitySelection } from '../../types/selectable'
import { ENTITY_KIND_NAMES, entityKind } from '../entities/entity-kinds'

interface EntityStatusBarProps {
  project: Project
  selection: EntitySelection
  mousePosition: { u: number; v: number } | null
  onEntityPopupOpen: (popupName: EntityPopupKey) => void
}

export const EntityStatusBar: React.FC<EntityStatusBarProps> = observer(({
  project,
  selection,
  mousePosition,
  onEntityPopupOpen
}) => {
  return (
    <div className="entity-status-bar">
      {ENTITY_KIND_NAMES.map(kind => {
        const { label, statusBarLabel, items } = entityKind(kind)
        const selectedCount = selection.getByType(kind).length
        return (
          <button
            key={kind}
            className="entity-status-item"
            onClick={() => onEntityPopupOpen(kind)}
            title={`Manage ${label.toLowerCase()}`}
          >
            <span className="entity-status-label">{statusBarLabel}</span>
            <span className="entity-status-count">{items(project).length}</span>
            {selectedCount > 0 && <span className="entity-status-selected">({selectedCount})</span>}
          </button>
        )
      })}
      {mousePosition && (
        <span className="mouse-position">
          ({mousePosition.u.toFixed(0)}, {mousePosition.v.toFixed(0)})
        </span>
      )}
    </div>
  )
})
