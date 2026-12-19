import React from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faFile,
  faCamera,
  faCircle,
  faCopy,
  faArrowRight,
  faPencil,
  faTrash,
  faBolt,
  faClock
} from '@fortawesome/free-solid-svg-icons'
import type { DocEntry } from '../../docstore/core/types.ts'
import type { ProjectStats } from '../../services/storage/project-storage'
import { InlineRenameInput } from './InlineRenameInput'
import { getSolveQuality, formatRmsError } from '../../optimization/optimize-project'
import type { BatchOptimizationResult, EditingItem } from './useProjectBrowser'

interface ProjectCardProps {
  project: DocEntry
  thumbnailUrl: string | null
  stats: ProjectStats | null | undefined
  isDragging: boolean
  isLastOpened: boolean
  isOptimizing: boolean
  isQueued: boolean
  isJustCompleted: boolean
  batchResult: BatchOptimizationResult | undefined
  editingItem: EditingItem | null
  onOpen: (project: DocEntry) => void
  onDragStart: (e: React.DragEvent, project: DocEntry) => void
  onDragEnd: () => void
  onCopy: (project: DocEntry) => void
  onMove: (project: DocEntry) => void
  onRename: (project: DocEntry) => void
  onDelete: (project: DocEntry) => void
  onEditChange: (name: string) => void
  onEditConfirm: () => void
  onEditCancel: () => void
  formatDate: (iso: string) => string
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  thumbnailUrl,
  stats,
  isDragging,
  isLastOpened,
  isOptimizing,
  isQueued,
  isJustCompleted,
  batchResult,
  editingItem,
  onOpen,
  onDragStart,
  onDragEnd,
  onCopy,
  onMove,
  onRename,
  onDelete,
  onEditChange,
  onEditConfirm,
  onEditCancel,
  formatDate
}) => {
  const isEditing = editingItem?.type === 'project' && editingItem.path === project.path

  const renderOptimizationStatus = () => {
    // Show optimizing state
    if (isOptimizing) {
      return (
        <span
          className="project-browser__item-optimization"
          title="Optimizing..."
        >
          <FontAwesomeIcon icon={faBolt} spin style={{ color: '#3498db' }} />
          <span style={{ color: '#3498db' }}>Optimizing...</span>
        </span>
      )
    }

    // Show queued state
    if (isQueued) {
      return (
        <span
          className="project-browser__item-optimization"
          title="Queued for optimization"
        >
          <FontAwesomeIcon icon={faClock} style={{ color: '#95a5a6' }} />
          <span style={{ color: '#95a5a6' }}>Queued</span>
        </span>
      )
    }

    // This session's batch result when there is one, otherwise the RMS stored with the project.
    const rms = batchResult ? batchResult.rmsReprojectionError : stats?.rmsReprojectionError
    if (!batchResult && rms === undefined) return null
    const quality = getSolveQuality(rms)
    const rmsDisplay = formatRmsError(rms)
    const title = batchResult
      ? batchResult.errorMessage || `${quality.label}: ${rmsDisplay}, Time: ${batchResult.solveTimeMs.toFixed(0)}ms${batchResult.converged ? '' : ' (not converged)'}`
      : `${quality.label}: ${rmsDisplay}`

    return (
      <span className="project-browser__item-optimization" title={title}>
        <span style={{ color: quality.vividColor }}>{quality.starDisplay}</span>
        <span style={{ color: quality.vividColor }}>{rmsDisplay}</span>
        {batchResult && <span className="project-browser__item-time">{batchResult.solveTimeMs.toFixed(0)}ms</span>}
      </span>
    )
  }

  return (
    <div
      className={`project-browser__item project-browser__item--project ${isDragging ? 'project-browser__item--dragging' : ''} ${
        isLastOpened ? 'project-browser__item--last-opened' : ''
      } ${isJustCompleted ? 'project-browser__item--just-completed' : ''}`}
      draggable
      onDragStart={e => onDragStart(e, project)}
      onDragEnd={onDragEnd}
      onClick={() => !editingItem && onOpen(project)}
    >
      {thumbnailUrl ? (
        <img
          src={thumbnailUrl}
          alt=""
          className="project-browser__item-thumbnail"
        />
      ) : (
        <FontAwesomeIcon
          icon={faFile}
          className="project-browser__item-icon project-browser__item-icon--project"
        />
      )}
      {isEditing ? (
        <InlineRenameInput
          value={editingItem.name}
          onChange={onEditChange}
          onConfirm={onEditConfirm}
          onCancel={onEditCancel}
        />
      ) : (
        <>
          <span className="project-browser__item-name">{project.name}</span>
          {stats && (
            <span className="project-browser__item-meta">
              <FontAwesomeIcon icon={faCamera} /> {stats.viewpointCount}
              <FontAwesomeIcon icon={faCircle} style={{ fontSize: '8px', margin: '0 4px' }} /> {stats.worldPointCount} pts
            </span>
          )}
          <span className="project-browser__item-date">
            {formatDate(project.updated)}
          </span>
          {renderOptimizationStatus()}
        </>
      )}
      <div className="project-browser__item-actions">
            <button
              title="Copy project..."
              onClick={e => {
                e.stopPropagation()
                onCopy(project)
              }}
            >
              <FontAwesomeIcon icon={faCopy} />
            </button>
            <button
              title="Move to folder..."
              onClick={e => {
                e.stopPropagation()
                onMove(project)
              }}
            >
              <FontAwesomeIcon icon={faArrowRight} />
            </button>
            <button
              title="Rename"
              onClick={e => {
                e.stopPropagation()
                onRename(project)
              }}
            >
              <FontAwesomeIcon icon={faPencil} />
            </button>
            <button
              title="Delete"
              onClick={e => {
                e.stopPropagation()
                onDelete(project)
              }}
            >
              <FontAwesomeIcon icon={faTrash} />
            </button>
      </div>
    </div>
  )
}
