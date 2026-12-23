import React from 'react'
import { observer } from 'mobx-react-lite'
import type { Project } from '../../entities/project'
import type { EntityPopupKey } from '../../hooks/useMainLayoutState'
import { getEntitySummaries } from './entity-summaries'

interface EntityStatusBarProps {
  project: Project
  selectionStats: {
    point: number
    line: number
    edge: number
    plane: number
    vanishingLine: number
    constraint: number
  }
  mousePosition: { u: number; v: number } | null
  onEntityPopupOpen: (popupName: EntityPopupKey) => void
}

export const EntityStatusBar: React.FC<EntityStatusBarProps> = observer(({
  project,
  selectionStats,
  mousePosition,
  onEntityPopupOpen
}) => {
  const selectedCounts: Partial<Record<EntityPopupKey, number>> = {
    showWorldPointsPopup: selectionStats.point,
    showLinesPopup: selectionStats.line,
    showEdgesPopup: selectionStats.edge
  }

  return (
    <div className="entity-status-bar">
      {getEntitySummaries(project).map(({ popup, label, statusBarLabel, count }) => {
        if (!statusBarLabel) return null
        const selectedCount = selectedCounts[popup] ?? 0
        return (
          <button
            key={popup}
            className="entity-status-item"
            onClick={() => onEntityPopupOpen(popup)}
            title={`Manage ${label.toLowerCase()}`}
          >
            <span className="entity-status-label">{statusBarLabel}</span>
            <span className="entity-status-count">{count}</span>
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
