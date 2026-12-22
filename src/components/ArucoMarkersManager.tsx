// ArUco Markers Management Popup

import React, { useState } from 'react'
import { Observer, observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCrosshairs } from '@fortawesome/free-solid-svg-icons'
import FloatingWindow from './FloatingWindow'
import { EntityTable, EntityTableColumn } from './EntityTable'
import { useConfirm } from './ConfirmDialog'
import { MeasureInput } from './MeasureInput'
import type { Project } from '../entities/project'
import type { ArucoMarker } from '../entities/aruco-marker'
import { redetectMarker } from '../calibration/redetect-marker'
import { isScaleUnknown } from '../optimization/marker-scale'

interface ArucoMarkersManagerProps {
  isOpen: boolean
  onClose: () => void
  project: Project
  selectedMarkers: ArucoMarker[]
  onDeleteMarker: (marker: ArucoMarker) => void
  onDeleteAllMarkers: () => void
  onSelectMarker: (marker: ArucoMarker) => void
}

export const ArucoMarkersManager: React.FC<ArucoMarkersManagerProps> = observer(({
  isOpen,
  onClose,
  project,
  selectedMarkers,
  onDeleteMarker,
  onDeleteAllMarkers,
  onSelectMarker
}) => {
  const { confirm, dialog } = useConfirm()
  const [redetecting, setRedetecting] = useState<ArucoMarker | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const markers = Array.from(project.arucoMarkers)

  const handleDelete = async (marker: ArucoMarker) => {
    if (await confirm(`Delete marker "${marker.getName()}"? ${marker.getDeleteWarning()}`)) {
      onDeleteMarker(marker)
    }
  }

  const handleDeleteAll = async () => {
    if (await confirm(`Delete all ${markers.length} markers and their corner points in every image?`)) {
      onDeleteAllMarkers()
    }
  }

  const handleRedetect = async (marker: ArucoMarker) => {
    setRedetecting(marker)
    setStatus(null)
    try {
      const { updated, missed } = await redetectMarker(project, marker)
      const notFound = missed.length > 0 ? `; not found in ${missed.map(vp => vp.getName()).join(', ')}` : ''
      setStatus(`${marker.getName()}: corners updated in ${updated.length} of ${updated.length + missed.length} images${notFound}`)
    } catch (error) {
      setStatus(`${marker.getName()}: detection failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setRedetecting(null)
    }
  }

  const positionOf = (marker: ArucoMarker): string => {
    if (!marker.isAnchored) return 'Solved'
    return marker.size === null && isScaleUnknown(project) ? 'Anchor, scale unknown' : 'Anchor'
  }

  // EntityTable is no observer, so a cell that shows something that changes observes it itself
  const columns: EntityTableColumn<ArucoMarker>[] = [
    {
      header: 'Name',
      render: (marker) => (
        <Observer>
          {() => (
            <input
              className="name-input"
              aria-label={`Name of ${marker.label}`}
              value={marker.name}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => marker.setName(e.target.value)}
            />
          )}
        </Observer>
      )
    },
    { header: 'ArUco', render: (marker) => marker.markerId, className: 'dir-cell' },
    { header: 'Size', render: (marker) => (
        <Observer>
          {() => (
            <MeasureInput
              project={project}
              value={marker.size}
              label={`Size of ${marker.label}`}
              title="The black square's edge, measured on the print. Leave empty if you can't measure it: the marker still fixes shape and orientation, but not scale. Optimize again after a change."
              placeholder="unknown"
              onCommit={(size) => marker.setSize(size)}
              optional
            />
          )}
        </Observer>
      ), className: 'length-cell' },
    { header: 'Images', render: (marker) => <Observer>{() => <>{marker.viewpoints.length}</>}</Observer>, className: 'dir-cell' },
    { header: 'Position', render: (marker) => <Observer>{() => <>{positionOf(marker)}</>}</Observer> },
    {
      header: '',
      render: (marker) => (
        <button
          className="btn-icon"
          title="Detect again and refine the corners in every image"
          disabled={redetecting !== null || marker.viewpoints.length === 0}
          onClick={(e) => {
            e.stopPropagation()
            void handleRedetect(marker)
          }}
        >
          <FontAwesomeIcon icon={faCrosshairs} spin={redetecting === marker} />
        </button>
      ),
      className: 'actions-cell'
    }
  ]

  return (
    <>
      {dialog}
      <FloatingWindow
        title={`Markers (${markers.length})`}
        isOpen={isOpen}
        onClose={onClose}
        width={500}
        maxHeight={400}
        storageKey="aruco-markers-popup"
        showOkCancel={false}
        onDelete={markers.length > 0 ? handleDeleteAll : undefined}
      >
        <div className="lines-manager">
          <EntityTable
            items={markers}
            columns={columns}
            emptyMessage="No markers yet. Use the marker button on an image to detect them."
            selectedItems={selectedMarkers}
            onSelect={onSelectMarker}
            onDelete={handleDelete}
            getKey={(_, index) => index}
          />
          {status && <div role="status">{status}</div>}
        </div>
      </FloatingWindow>
    </>
  )
})

export default ArucoMarkersManager
