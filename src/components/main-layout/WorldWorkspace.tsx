import React from 'react'

import WorldView, { WorldViewRef } from '../WorldView'
import { Project } from '../../entities/project'
import { WorldPoint } from '../../entities/world-point'
import { Line } from '../../entities/line'
import type { ISelectable } from '../../types/selectable'

interface WorldWorkspaceProps {
  project: Project
  worldViewRef: React.RefObject<WorldViewRef>
  selectedEntities: ISelectable[]
  onPointClick: (worldPoint: WorldPoint, ctrlKey: boolean, shiftKey: boolean) => void
  onLineClick: (line: Line, ctrlKey: boolean, shiftKey: boolean) => void
  onPointRightClick?: (worldPoint: WorldPoint) => void
  onLineRightClick?: (line: Line) => void
}

const WorldWorkspace: React.FC<WorldWorkspaceProps> = ({
  project,
  worldViewRef,
  selectedEntities,
  onPointClick,
  onLineClick,
  onPointRightClick,
  onLineRightClick
}) => (
  <div className="workspace-world-view">
    <WorldView
      ref={worldViewRef}
      project={project}
      selectedEntities={selectedEntities}
      onPointClick={onPointClick}
      onLineClick={onLineClick}
      onPointRightClick={onPointRightClick}
      onLineRightClick={onLineRightClick}
    />
  </div>
)

export default WorldWorkspace
