// Edges Management Popup

import React from 'react'
import { Observer, observer } from 'mobx-react-lite'
import FloatingWindow from './FloatingWindow'
import { EntityTable, EntityTableColumn } from './EntityTable'
import { useConfirm } from './ConfirmDialog'
import type { Project } from '../entities/project'
import { edgesOf, type Edge } from '../entities/edge'

interface EdgesManagerProps {
  isOpen: boolean
  onClose: () => void
  project: Project
  selectedEdges: Edge[]
  onEditEdge: (edge: Edge) => void
  onDeleteEdge: (edge: Edge) => void
  onDeleteAllEdges: () => void
  onSelectEdge: (edge: Edge) => void
}

export const EdgesManager: React.FC<EdgesManagerProps> = observer(({
  isOpen,
  onClose,
  project,
  selectedEdges,
  onEditEdge,
  onDeleteEdge,
  onDeleteAllEdges,
  onSelectEdge
}) => {
  const { confirm, dialog } = useConfirm()
  const edges = edgesOf(project)

  const handleDelete = async (edge: Edge) => {
    if (await confirm(`Delete edge "${edge.getName()}"? ${edge.getDeleteWarning()}`)) {
      onDeleteEdge(edge)
    }
  }

  const handleDeleteAll = async () => {
    if (await confirm(`Delete all ${edges.length} edges in every image?`)) {
      onDeleteAllEdges()
    }
  }

  // EntityTable is no observer, so a cell that shows something that changes observes it itself
  const columns: EntityTableColumn<Edge>[] = [
    {
      header: 'Name',
      render: (edge) => (
        <Observer>
          {() => (
            <input
              className="name-input"
              aria-label={`Name of ${edge.getName()}`}
              value={edge.owner.name}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => { edge.owner.name = e.target.value }}
            />
          )}
        </Observer>
      )
    },
    { header: 'Kind', render: (edge) => edge.line ? 'Line edge' : 'Corner' },
    { header: 'Image', render: (edge) => <Observer>{() => <>{edge.viewpoint.getName()}</>}</Observer> },
    {
      header: 'Marks',
      render: (edge) => (
        <Observer>
          {() => <>{edge.line ? `${edge.line.clicks.in(edge.viewpoint).length} clicks` : '2 strokes'}</>}
        </Observer>
      ),
      className: 'dir-cell'
    }
  ]

  return (
    <>
      {dialog}
      <FloatingWindow
        title={`Edges (${edges.length})`}
        isOpen={isOpen}
        onClose={onClose}
        width={580}
        maxHeight={400}
        storageKey="edges-popup"
        showOkCancel={false}
        onDelete={edges.length > 0 ? handleDeleteAll : undefined}
      >
        <div className="lines-manager">
          <EntityTable
            items={edges}
            columns={columns}
            emptyMessage="No edges yet. Press G and click along an edge, or press E and stroke the two edges of a corner."
            selectedItems={selectedEdges}
            onSelect={onSelectEdge}
            onEdit={onEditEdge}
            onDelete={handleDelete}
            getKey={(_, index) => index}
          />
        </div>
      </FloatingWindow>
    </>
  )
})

export default EdgesManager
