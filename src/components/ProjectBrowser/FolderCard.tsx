import React from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faFolder,
  faFolderOpen,
  faPencil,
  faTrash,
  faSpinner
} from '@fortawesome/free-solid-svg-icons'
import type { Folder } from '../../docstore/core/paths.ts'
import type { EditingItem, FolderStats } from './useProjectBrowser'
import { InlineRenameInput } from './InlineRenameInput'
import { getSolveQuality, formatRmsError } from '../../optimization/optimize-project'

interface FolderCardProps {
  folder: Folder
  isDragOver: boolean
  isBatchOptimizing: boolean
  stats: FolderStats | undefined
  progress: { completed: number; total: number } | undefined
  isJustCompleted: boolean
  editingItem: EditingItem | null
  onOpen: (folder: string) => void
  onRename: (folder: Folder) => void
  onDelete: (folder: Folder) => void
  onEditChange: (name: string) => void
  onEditConfirm: () => void
  onEditCancel: () => void
  onDragOver: (e: React.DragEvent, folder: string) => void
  onDragLeave: () => void
  onDrop: (e: React.DragEvent, folder: string) => void
}

export const FolderCard: React.FC<FolderCardProps> = ({
  folder,
  isDragOver,
  isBatchOptimizing,
  stats,
  progress,
  isJustCompleted,
  editingItem,
  onOpen,
  onRename,
  onDelete,
  onEditChange,
  onEditConfirm,
  onEditCancel,
  onDragOver,
  onDragLeave,
  onDrop
}) => {
  const isEditing = editingItem?.type === 'folder' && editingItem.path === folder.path

  const renderStats = () => {
    if (!stats || stats.projectCount === 0) return null

    const showProgress = isBatchOptimizing && progress && progress.total > 0

    return (
      <span className="project-browser__item-meta" style={{ marginLeft: 'auto', marginRight: '8px' }}>
        {isBatchOptimizing && (
          <FontAwesomeIcon icon={faSpinner} spin style={{ color: '#3498db', marginRight: '6px' }} />
        )}
        <span style={{ color: isBatchOptimizing ? '#3498db' : 'var(--text-muted)' }}>
          {showProgress ? `${progress.completed}/${progress.total}` : stats.projectCount} projects
        </span>
        {stats.avgRms !== null && (
          <span style={{
            marginLeft: '8px',
            color: getSolveQuality(stats.avgRms).vividColor
          }}>
            avg: {formatRmsError(stats.avgRms)}
            <span style={{ opacity: 0.7, marginLeft: '4px' }}>
              ({formatRmsError(stats.minRms ?? undefined)} - {formatRmsError(stats.maxRms ?? undefined)})
            </span>
          </span>
        )}
      </span>
    )
  }

  return (
    <div
      className={`project-browser__item project-browser__item--folder ${
        isDragOver ? 'project-browser__item--drag-over' : ''
      } ${isJustCompleted ? 'project-browser__item--just-completed' : ''}`}
      onClick={() => !editingItem && onOpen(folder.path)}
      onDragOver={e => onDragOver(e, folder.path)}
      onDragLeave={onDragLeave}
      onDrop={e => onDrop(e, folder.path)}
    >
      <FontAwesomeIcon
        icon={isDragOver ? faFolderOpen : faFolder}
        className="project-browser__item-icon project-browser__item-icon--folder"
      />
      {isEditing ? (
        <InlineRenameInput
          value={editingItem.name}
          onChange={onEditChange}
          onConfirm={onEditConfirm}
          onCancel={onEditCancel}
        />
      ) : (
        <span className="project-browser__item-name">{folder.name}</span>
      )}
      {renderStats()}
      <div className="project-browser__item-actions">
        <button
          title="Rename"
          onClick={e => {
            e.stopPropagation()
            onRename(folder)
          }}
        >
          <FontAwesomeIcon icon={faPencil} />
        </button>
        <button
          title="Delete"
          onClick={e => {
            e.stopPropagation()
            onDelete(folder)
          }}
        >
          <FontAwesomeIcon icon={faTrash} />
        </button>
      </div>
    </div>
  )
}
