import React, { useState, useEffect } from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTimes, faCheck, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { Viewpoint } from '../entities/viewpoint'
import type { DetectedMarker } from '../calibration/detect-markers'
import { detectMarkersInViewpoint } from '../calibration/detect-markers'
import { createMarker, placeMarkerCorners, suggestMarkers, type PlacementMode } from '../calibration/apply-marker'
import { isWorldPlaced } from '../calibration/world-anchor'
import { isValidMarkerSize, type ArucoMarker } from '../entities/aruco-marker'
import { getMarkerDefinition, getSuggestedMarkerSize } from '../calibration/marker-registry'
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
  /** The edge length typed for each detection, empty when unknown; null while nothing is typed */
  const [typedSizes, setTypedSizes] = useState<(string | null)[]>([])
  /** The size typed last, taken over by the other prints that are not Rotera's: the markers of one sheet are often equal */
  const [lastTyped, setLastTyped] = useState('')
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
      setTypedSizes(detected.map(() => null))
      setLastTyped('')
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
  const createsAnchor = !isWorldPlaced(project)
  const createsMarker = choices.includes(null)
  const sizes = markers.map(({ id, dictionary }, i) => typedSizes[i] ?? (getMarkerDefinition(id, dictionary) ? '' : lastTyped))
  const sizeInvalid = choices.some((choice, i) => choice === null && sizes[i] !== '' && !isValidMarkerSize(Number(sizes[i])))
  const anchorUnsized = createsAnchor && sizes.every(size => size === '')
  const setSize = (index: number, size: string) => {
    setTypedSizes(typedSizes.map((old, j) => (j === index ? size : old)))
    if (!getMarkerDefinition(markers[index].id, markers[index].dictionary)) setLastTyped(size)
  }

  const handleApply = (event: React.FormEvent) => {
    event.preventDefault()
    markers.forEach((detected, i) => {
      const size = sizes[i] === '' ? null : Number(sizes[i])
      const marker = choices[i] ?? createMarker(project, detected.id, size, placement, detected.dictionary)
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
        <div style={{ padding: '20px', overflowY: 'auto' }}>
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
            <form onSubmit={handleApply}>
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
                  <div key={i} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#ccc', marginTop: '6px' }}>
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
                          aria-label={`Size of ArUco ${m.id}`}
                          value={sizes[i]}
                          placeholder="unknown"
                          onChange={e => setSize(i, e.target.value)}
                          style={{ width: '80px' }}
                        />
                        {' '}{project.worldUnit}
                      </span>
                    )}
                    {choices[i] === null && getMarkerDefinition(m.id, m.dictionary) && (
                      <button
                        type="button"
                        className="btn-tool"
                        style={{ marginLeft: 'auto', fontSize: '12px' }}
                        onClick={() => setSize(i, String(getSuggestedMarkerSize(m.id, project.worldUnit)))}
                      >
                        Rotera sheet printed at 100 %: {getMarkerDefinition(m.id)?.label}
                      </button>
                    )}
                  </div>
                ))}
                {createsMarker && (
                  <div style={{ fontSize: '12px', color: sizeInvalid ? '#e74c3c' : '#888', marginTop: '6px' }}>
                    Size: the black square&apos;s edge, measured on your print. Leave empty if you can&apos;t measure it: the
                    marker still fixes shape and orientation, but not scale.
                  </div>
                )}
                {anchorUnsized && (
                  <div style={{ fontSize: '12px', color: '#f39c12', marginTop: '6px' }}>
                    Without a size, the scale has to come from something else, such as a known distance. If nothing gives it, the first marker&apos;s edge counts as 1 {project.worldUnit}.
                  </div>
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
                    type="button"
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
                    type="button"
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
                  type="submit"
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
            </form>
          )}
        </div>
      </div>
    </div>
  )
})
