// ArUco Markers Management Popup

import React, { useState } from 'react'
import { Observer, observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCrosshairs } from '@fortawesome/free-solid-svg-icons'
import FloatingWindow from './FloatingWindow'
import { EntityTable, EntityTableColumn } from './EntityTable'
import { useConfirm } from './ConfirmDialog'
import type { Project } from '../entities/project'
import { isValidMarkerSize, type ArucoMarker } from '../entities/aruco-marker'
import { redetectMarker } from '../calibration/redetect-marker'

interface ArucoMarkersManagerProps {
  isOpen: boolean
  onClose: () => void
  project: Project
  selectedMarkers: ArucoMarker[]
  onDeleteMarker: (marker: ArucoMarker) => void
  onDeleteAllMarkers: () => void
  onSelectMarker: (marker: ArucoMarker) => void
}

/** Option value next to the indices of the markers */
const OWN_SIZE = -1

/** The measured edge length, empty when unknown; takes effect on Enter or when the field is left, so that half-typed sizes are never used. */
const MarkerSizeInput: React.FC<{ marker: ArucoMarker; project: Project }> = observer(({ marker, project }) => {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = (input: HTMLInputElement) => {
    const size = draft ? Number(draft) : null
    // A number field reports text that is not a number as empty, which is not the same as cleared
    if (draft !== null && !input.validity.badInput && (size === null || isValidMarkerSize(size)) && size !== marker.size) {
      marker.setSize(size)
      project.propagateInferences()
    }
    setDraft(null)
  }

  return (
    <>
      <input
        className="marker-size-input"
        type="number"
        min="0"
        step="any"
        aria-label={`Size of ${marker.label}`}
        title="Edge of the black square, measured on the print. Leave it empty if you do not know it. Optimize again after a change."
        placeholder="unknown"
        value={draft ?? marker.size ?? ''}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.currentTarget)}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget) }}
      />
      {' '}{project.worldUnit}
    </>
  )
})

/** Which marker this one shares its size with, known or not */
const SameSizeSelect: React.FC<{ marker: ArucoMarker; project: Project }> = observer(({ marker, project }) => {
  const markers = Array.from(project.arucoMarkers)
  const [shared] = marker.sameSizeMarkers
  return (
    <select
      aria-label={`Same size as ${marker.name}`}
      title="Markers printed at the same size share one size, also while it is unknown. Optimize again after a change."
      value={shared ? markers.indexOf(shared) : OWN_SIZE}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        const index = Number(e.target.value)
        marker.setSameSizeAs(index === OWN_SIZE ? null : markers[index])
        project.propagateInferences()
      }}
    >
      <option value={OWN_SIZE}>–</option>
      {markers.map((other, index) => other !== marker && <option key={index} value={index}>{other.name}</option>)}
    </select>
  )
})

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

  // EntityTable is no observer, so a cell that shows something that changes observes it itself
  const columns: EntityTableColumn<ArucoMarker>[] = [
    {
      header: 'Name',
      render: (marker) => (
        <Observer>
          {() => (
            <input
              className="marker-name-input"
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
    { header: 'Size', render: (marker) => <MarkerSizeInput marker={marker} project={project} />, className: 'length-cell' },
    { header: 'Same size as', render: (marker) => <SameSizeSelect marker={marker} project={project} /> },
    { header: 'Images', render: (marker) => <Observer>{() => <>{marker.viewpoints.length}</>}</Observer>, className: 'dir-cell' },
    { header: 'Position', render: (marker) => <Observer>{() => <>{marker.isAnchored ? 'Anchor' : 'Solved'}</>}</Observer> },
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
        width={620}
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
