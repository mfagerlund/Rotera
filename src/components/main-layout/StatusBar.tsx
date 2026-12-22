import React from 'react'
import { runInAction } from 'mobx'
import { observer } from 'mobx-react-lite'
import { WorkspaceStatus } from '../WorkspaceManager'
import { VisibilityPanel } from '../VisibilityPanel'
import { EntityStatusBar } from './EntityStatusBar'
import { WORLD_UNITS, type Project, type WorldUnit } from '../../entities/project'
import { hasAbsoluteScale } from '../../optimization/project-scale'
import type { EntityPopupKey } from '../../hooks/useMainLayoutState'
import type { VisibilitySettings, LockSettings } from '../../types/visibility'

interface StatusBarProps {
  currentWorkspace: 'image' | 'world' | 'split'
  imageInfo: {
    currentImage?: string
    totalImages: number
    pointsInCurrentImage: number
  }
  worldInfo: {
    totalPoints: number
    totalConstraints: number
    optimizationStatus: string
  }
  project: Project
  selectionStats: {
    point: number
    line: number
    plane: number
    vanishingLine: number
    constraint: number
  }
  mousePosition: { u: number; v: number } | null
  showComponentNames: boolean
  onEntityPopupOpen: (popupName: EntityPopupKey) => void
  onComponentOverlayToggle: () => void
  onVisibilityChange: (key: keyof VisibilitySettings, value: boolean) => void
  onLockingChange: (key: keyof LockSettings, value: boolean) => void
}

export const StatusBar: React.FC<StatusBarProps> = observer(({
  currentWorkspace,
  imageInfo,
  worldInfo,
  project,
  selectionStats,
  mousePosition,
  showComponentNames,
  onEntityPopupOpen,
  onComponentOverlayToggle,
  onVisibilityChange,
  onLockingChange
}) => {
  return (
    <div className="status-bar">
      <WorkspaceStatus
        workspace={currentWorkspace}
        imageInfo={imageInfo}
        worldInfo={worldInfo}
      />

      <EntityStatusBar
        project={project}
        selectionStats={selectionStats}
        mousePosition={mousePosition}
        onEntityPopupOpen={onEntityPopupOpen}
      />

      <label
        className="status-bar__unit"
        title="The unit of every length and coordinate in this project. Changing it only changes the label; nothing is rescaled."
      >
        Unit
        <select
          value={project.worldUnit}
          onChange={e => runInAction(() => { project.worldUnit = e.target.value as WorldUnit })}
        >
          {WORLD_UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}
        </select>
        {project.worldPoints.size > 0 && !hasAbsoluteScale(project) && (
          <span
            className="status-bar__unscaled"
            title="No length in this project is known, so solved sizes and distances have an arbitrary scale. Give a line its length, add a distance, or type in the size of a marker."
          >
            unscaled
          </span>
        )}
      </label>

      <button
        type="button"
        className="status-bar__toggle"
        data-active={showComponentNames}
        aria-pressed={showComponentNames}
        onClick={onComponentOverlayToggle}
        title="Toggle component label overlay"
      >
        <span className="status-bar__toggle-indicator" aria-hidden="true" />
        <span className="status-bar__toggle-label">Component labels</span>
      </button>

      
      <VisibilityPanel
        viewSettings={project.viewSettings}
        onVisibilityChange={onVisibilityChange}
        onLockingChange={onLockingChange}
      />
    </div>
  )
})
