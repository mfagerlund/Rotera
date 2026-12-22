import React, { useState, useEffect } from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTimes, faCheck, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { Viewpoint } from '../entities/viewpoint'
import type { DetectedMarker } from '../calibration/detect-markers'
import { detectMarkersInViewpoint } from '../calibration/detect-markers'
import { createMarker, placeMarkerCorners, suggestMarkers, type PlacementMode } from '../calibration/apply-marker'
import { isValidMarkerSize, type ArucoMarker } from '../entities/aruco-marker'
import { getSuggestedMarkerSize } from '../calibration/marker-registry'
import type { Project } from '../entities/project'

interface MarkerDetectionDialogProps {
  project: Project
  viewpoint: Viewpoint | null
  onClose: () => void
}

/** Option value next to the indices of the existing markers */
const NEW_MARKER = -1

export const MarkerDetectionDialog: React.FC<MarkerDetectionDialogProps> = observer(({
  project,
  viewpoint,
  onClose,
}) => {
  const [detecting, setDetecting] = useState(false)
  const [markers, setMarkers] = useState<DetectedMarker[]>([])
  /** The marker each detection shows; null is a new one */
  const [choices, setChoices] = useState<(ArucoMarker | null)[]>([])
  /** The typed edge length of each detection, empty when unknown; used when it becomes a new marker */
  /** What is typed per detection: empty is an unknown size, null is text that is not a number */
  const [sizes, setSizes] = useState<(string | null)[]>([])
  const [shareUnknownSize, setShareUnknownSize] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [placement, setPlacement] = useState<PlacementMode>('floor')
  const [applied, setApplied] = useState(false)

  useEffect(() => {
    if (!viewpoint) return
    setDetecting(true)
    setMarkers([])
    setError(null)
    setApplied(false)

    detectMarkersInViewpoint(viewpoint).then(detected => {
      setMarkers(detected)
      setChoices(suggestMarkers(project, viewpoint, detected))
      setSizes(detected.map(({ id }) => String(getSuggestedMarkerSize(id, project.worldUnit) ?? '')))
      if (detected.length === 0) {
        setError('No calibration markers detected in this image.')
      }
    }).catch(err => {
      setError(`Detection failed: ${err instanceof Error ? err.message : String(err)}`)
    }).finally(() => {
      setDetecting(false)
    })
  }, [project, viewpoint])

  if (!viewpoint) return null

  const existingMarkers = Array.from(project.arucoMarkers)
  const chosenMarkers = choices.filter(choice => choice !== null)
  const chosenTwice = new Set(chosenMarkers).size !== chosenMarkers.length
  const createsAnchor = existingMarkers.length === 0
  const createsMarker = choices.includes(null)
  const sizeInvalid = choices.some((choice, i) => choice === null && sizes[i] !== '' && !isValidMarkerSize(Number(sizes[i])))
  const unsizedCount = choices.filter((choice, i) => choice === null && sizes[i] === '').length
  const unsizedMarker = existingMarkers.find(marker => marker.size === null) ?? null
  const canShareSize = unsizedCount + (unsizedMarker ? 1 : 0) >= 2 && unsizedCount > 0

  const handleApply = () => {
    let sameSize = unsizedMarker
    markers.forEach((detected, i) => {
      const size = sizes[i] === '' ? null : Number(sizes[i])
      const marker = choices[i] ?? createMarker(project, detected.id, size, placement)
      if (choices[i] === null && size === null && shareUnknownSize) {
        if (sameSize) marker.setSameSizeAs(sameSize)
        sameSize = marker
      }
      placeMarkerCorners(project, viewpoint, marker, detected.corners)
    })
    project.propagateInferences()
    setApplied(true)
    setTimeout(onClose, 800)
  }

  return (
    <div className="about-modal__overlay" onClick={onClose}>
      <div
        className="about-modal"
        style={{ maxWidth: '480px' }}
        onClick={e => e.stopPropagation()}
      >
        <button className="about-modal__close" onClick={onClose}>
          <FontAwesomeIcon icon={faTimes} />
        </button>
        <div style={{ padding: '20px' }}>
          <h3 style={{ margin: '0 0 12px 0' }}>
            Detect Markers — {viewpoint.getName()}
          </h3>

          {detecting && (
            <div style={{ textAlign: 'center', padding: '30px 0', color: '#aaa' }}>
              <FontAwesomeIcon icon={faSpinner} spin style={{ fontSize: '24px', marginBottom: '12px', display: 'block' }} />
              Scanning for ArUco markers...
            </div>
          )}

          {error && !detecting && (
            <div style={{
              padding: '12px 16px',
              backgroundColor: 'rgba(231, 76, 60, 0.1)',
              border: '1px solid rgba(231, 76, 60, 0.3)',
              borderRadius: '6px',
              color: '#e74c3c',
              fontSize: '13px',
            }}>
              {error}
            </div>
          )}

          {markers.length > 0 && !detecting && (
            <>
              <div style={{
                padding: '10px 14px',
                backgroundColor: 'rgba(39, 174, 96, 0.1)',
                border: '1px solid rgba(39, 174, 96, 0.3)',
                borderRadius: '6px',
                marginBottom: '12px',
              }}>
                <div style={{ color: '#27ae60', fontWeight: 600, marginBottom: '4px' }}>
                  Found {markers.length} marker{markers.length > 1 ? 's' : ''}
                </div>
                {markers.map((m, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#ccc', marginTop: '6px' }}>
                    <span style={{ flex: 1 }}>
                      ArUco {m.id}
                    </span>
                    <select
                      aria-label={`ArUco ${m.id} is`}
                      value={choices[i] ? existingMarkers.indexOf(choices[i]) : NEW_MARKER}
                      onChange={e => {
                        const index = Number(e.target.value)
                        const choice = index === NEW_MARKER ? null : existingMarkers[index]
                        setChoices(choices.map((c, j) => (j === i ? choice : c)))
                      }}
                    >
                      {existingMarkers.map((marker, index) => (
                        <option key={index} value={index}>{marker.name} ({marker.label})</option>
                      ))}
                      <option value={NEW_MARKER}>New marker</option>
                    </select>
                    {choices[i] === null && (
                      <span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="unknown"
                          aria-label={`Size of ArUco ${m.id}`}
                          value={sizes[i] ?? ''}
                          onChange={e => {
                            const typed = e.target.validity.badInput ? null : e.target.value
                            setSizes(sizes.map((size, j) => (j === i ? typed : size)))
                          }}
                          style={{ width: '80px' }}
                        />
                        {' '}{project.worldUnit}
                      </span>
                    )}
                  </div>
                ))}
                {createsMarker && (
                  <div style={{ fontSize: '12px', color: '#888', marginTop: '6px' }}>
                    <div style={{ color: sizeInvalid ? '#e74c3c' : undefined }}>
                      Size (optional): measure the black square of your print, edge to edge. A size already filled in is that of a Rotera sheet printed at 100 %; clear it if you are not sure.
                    </div>
                    <div>
                      Leave it empty if you do not know it: the shape is still solved, but its scale is arbitrary until you give a size or a distance.
                    </div>
                    <div>
                      The marker is printed square, but a printer can stretch one page axis slightly, typically by less than 1 %, which a single size cannot express.
                    </div>
                  </div>
                )}
                {canShareSize && (
                  <label style={{ display: 'block', fontSize: '12px', color: '#ccc', marginTop: '6px' }}>
                    <input type="checkbox" checked={shareUnknownSize} onChange={e => setShareUnknownSize(e.target.checked)} />
                    {' '}All markers of unknown size are printed at the same size
                  </label>
                )}
                {chosenTwice && (
                  <div style={{ fontSize: '12px', color: '#e74c3c', marginTop: '6px' }}>
                    Two detections cannot be the same marker.
                  </div>
                )}
              </div>
              <div style={{ fontSize: '12px', color: '#888', marginBottom: '12px' }}>
                A marker must stay in the same place relative to the subject in every image. If this print was moved, choose “New marker”.
              </div>

              {createsAnchor && (
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', color: '#888', marginBottom: '6px' }}>
                  Placement mode
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    className={`btn-tool ${placement === 'floor' ? 'active' : ''}`}
                    style={{
                      flex: 1,
                      padding: '8px',
                      border: `1px solid ${placement === 'floor' ? '#00e5ff' : '#444'}`,
                      backgroundColor: placement === 'floor' ? 'rgba(0, 229, 255, 0.1)' : 'transparent',
                      color: placement === 'floor' ? '#00e5ff' : '#aaa',
                      borderRadius: '6px',
                      cursor: 'pointer',
                    }}
                    onClick={() => setPlacement('floor')}
                  >
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>Floor</div>
                    <div style={{ fontSize: '11px', opacity: 0.7 }}>Sheet on table/floor (Y=0)</div>
                  </button>
                  <button
                    className={`btn-tool ${placement === 'wall' ? 'active' : ''}`}
                    style={{
                      flex: 1,
                      padding: '8px',
                      border: `1px solid ${placement === 'wall' ? '#00e5ff' : '#444'}`,
                      backgroundColor: placement === 'wall' ? 'rgba(0, 229, 255, 0.1)' : 'transparent',
                      color: placement === 'wall' ? '#00e5ff' : '#aaa',
                      borderRadius: '6px',
                      cursor: 'pointer',
                    }}
                    onClick={() => setPlacement('wall')}
                  >
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>Wall</div>
                    <div style={{ fontSize: '11px', opacity: 0.7 }}>Sheet on vertical surface</div>
                  </button>
                </div>
              </div>
              )}

              {!applied ? (
                <button
                  onClick={handleApply}
                  disabled={chosenTwice || sizeInvalid}
                  style={{
                    width: '100%',
                    padding: '10px',
                    backgroundColor: '#00e5ff',
                    color: '#000',
                    border: 'none',
                    borderRadius: '6px',
                    fontWeight: 600,
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  Apply {markers.length} Marker{markers.length > 1 ? 's' : ''}
                </button>
              ) : (
                <div style={{ textAlign: 'center', padding: '10px', color: '#27ae60', fontWeight: 600 }}>
                  <FontAwesomeIcon icon={faCheck} style={{ marginRight: '6px' }} />
                  Applied successfully
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
})
