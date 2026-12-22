// Circles Management Popup

import React from 'react'
import { Observer, observer } from 'mobx-react-lite'
import FloatingWindow from './FloatingWindow'
import { EntityTable, EntityTableColumn } from './EntityTable'
import { useConfirm } from './ConfirmDialog'
import { CircleDiameterInput } from './CircleDiameterInput'
import type { Project } from '../entities/project'
import type { Circle } from '../entities/circle'
import { solvedCircleShape } from '../optimization/circle-geometry'

interface CirclesManagerProps {
  isOpen: boolean
  onClose: () => void
  project: Project
  selectedCircles: Circle[]
  onEditCircle: (circle: Circle) => void
  onDeleteCircle: (circle: Circle) => void
  onDeleteAllCircles: () => void
  onSelectCircle: (circle: Circle) => void
}

function axisLabel({ normalAlong }: Circle): string {
  if (normalAlong === null) return 'Solved'
  return typeof normalAlong === 'string' ? normalAlong.toUpperCase() : normalAlong.getName()
}

export const CirclesManager: React.FC<CirclesManagerProps> = observer(({
  isOpen,
  onClose,
  project,
  selectedCircles,
  onEditCircle,
  onDeleteCircle,
  onDeleteAllCircles,
  onSelectCircle
}) => {
  const { confirm, dialog } = useConfirm()
  const circles = Array.from(project.circles)

  const handleDelete = async (circle: Circle) => {
    if (await confirm(`Delete circle "${circle.getName()}"? ${circle.getDeleteWarning()}`)) {
      onDeleteCircle(circle)
    }
  }

  const handleDeleteAll = async () => {
    if (await confirm(`Delete all ${circles.length} circles and their clicks in every image?`)) {
      onDeleteAllCircles()
    }
  }

  // EntityTable is no observer, so a cell that shows something that changes observes it itself
  const columns: EntityTableColumn<Circle>[] = [
    {
      header: 'Name',
      render: (circle) => (
        <Observer>
          {() => (
            <input
              className="name-input"
              aria-label={`Name of ${circle.getName()}`}
              value={circle.name}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => circle.setName(e.target.value)}
            />
          )}
        </Observer>
      )
    },
    { header: 'Diameter', render: (circle) => <CircleDiameterInput circle={circle} project={project} />, className: 'length-cell' },
    { header: 'Axis', render: (circle) => <Observer>{() => <>{axisLabel(circle)}</>}</Observer> },
    {
      header: 'Clicks',
      render: (circle) => <Observer>{() => <>{circle.clicks.size} in {circle.clicks.viewpoints.length}</>}</Observer>,
      className: 'dir-cell'
    },
    { header: 'Position', render: (circle) => <Observer>{() => <>{solvedCircleShape(circle) ? 'Known' : 'Unsolved'}</>}</Observer> }
  ]

  return (
    <>
      {dialog}
      <FloatingWindow
        title={`Circles (${circles.length})`}
        isOpen={isOpen}
        onClose={onClose}
        width={580}
        maxHeight={400}
        storageKey="circles-popup"
        showOkCancel={false}
        onDelete={circles.length > 0 ? handleDeleteAll : undefined}
      >
        <div className="lines-manager">
          <EntityTable
            items={circles}
            columns={columns}
            emptyMessage="No circles yet. Press C and click along the outline of something round."
            selectedItems={selectedCircles}
            onSelect={onSelectCircle}
            onEdit={onEditCircle}
            onDelete={handleDelete}
            getKey={(_, index) => index}
          />
        </div>
      </FloatingWindow>
    </>
  )
})

export default CirclesManager
