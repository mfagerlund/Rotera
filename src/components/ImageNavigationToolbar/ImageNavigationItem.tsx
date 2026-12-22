// Individual image navigation item component

import React from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowsUpDown, faCheck, faPencil, faTrash, faCopy, faVideo, faImage, faQrcode, faCropSimple } from '@fortawesome/free-solid-svg-icons'
import { faCircle } from '@fortawesome/free-regular-svg-icons'
import { CROPPED_IMAGE_HINT, looksCropped } from '../../utils/cropDetection'
import { getEntityKey } from '../../utils/entityKeys'
import type { ImageNavigationItemProps } from './types'
import { useImageBounds } from './hooks/useImageBounds'
import { useImageUrl } from '../../services/storage/images'
import { LinesOverlay } from './LinesOverlay'
import { VanishingLinesOverlay } from './VanishingLinesOverlay'
import { WorldPointOverlay } from './WorldPointOverlay'

export const ImageNavigationItem: React.FC<ImageNavigationItemProps> = observer(({
  image,
  markers,
  worldPoints,
  selectedWorldPoints,
  hoveredWorldPoint,
  isActive,
  pointCount,
  selectedPointCount,
  selectedWorldPointCount,
  onClick,
  onEdit,
  onRename,
  onDelete,
  thumbnailHeight,
  onThumbnailHeightChange,
  isDragging,
  isDragOver,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  onWorldPointHover,
  onWorldPointClick,
  onWorldPointRightClick,
  onCopyPointsToCurrentImage,
  onViewFromCamera,
  onShowInImageView,
  onDetectMarkers,
  currentViewpoint
}) => {
  const imgRef = React.useRef<HTMLImageElement>(null)
  const imageUrl = useImageUrl(image.imageHash)
  const { imgBounds } = useImageBounds(imgRef, image, thumbnailHeight)

  return (
    <div
      className={`image-nav-item ${isActive ? 'active' : ''} ${isDragging ? 'dragging' : ''} ${isDragOver ? 'drag-over' : ''}`}
      onClick={onClick}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        onDragOver()
      }}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
    >
      {/* Top bar with name and controls */}
      <div className="image-top-bar">
        {/* Image name */}
        <div className="image-name" title={image.getName()} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {!image.enabledInSolve && (
            <span style={{
              color: '#e74c3c',
              fontSize: '9px',
              fontWeight: 'bold',
              padding: '1px 4px',
              backgroundColor: 'rgba(231, 76, 60, 0.15)',
              borderRadius: '3px',
              flexShrink: 0
            }} title="Disabled in solve">
              OFF
            </span>
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {image.getName()}
          </span>
        </div>

        {/* Right side controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {/* Drag handle */}
          <div
            className="image-drag-handle-top"
            title="Drag to reorder images"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', image.getName())
              onDragStart()
            }}
            onDragEnd={onDragEnd}
            onClick={(e) => e.stopPropagation()}
          >
            <FontAwesomeIcon icon={faArrowsUpDown} />
          </div>

          {/* Action buttons */}
          <div className="image-top-actions">
            {/* Copy points button */}
            <button
              className="btn-image-top-action"
              disabled={!currentViewpoint || image === currentViewpoint || pointCount === 0}
              onClick={(e) => {
                e.stopPropagation()
                if (onCopyPointsToCurrentImage) {
                  onCopyPointsToCurrentImage(image)
                }
              }}
              title={
                !currentViewpoint
                  ? 'Select a target image first'
                  : image === currentViewpoint
                  ? "Can't copy to self"
                  : pointCount === 0
                  ? 'No points to copy'
                  : `Copy ${pointCount} point${pointCount === 1 ? '' : 's'} to current image`
              }
            >
              <FontAwesomeIcon icon={faCopy} />
            </button>
            {/* View from camera in WorldView button */}
            <button
              className="btn-image-top-action"
              onClick={(e) => {
                e.stopPropagation()
                if (onViewFromCamera) {
                  onViewFromCamera(image)
                }
              }}
              title="View from this camera in WorldView"
            >
              <FontAwesomeIcon icon={faVideo} />
            </button>
            {/* Show in ImageView button */}
            <button
              className="btn-image-top-action"
              onClick={(e) => {
                e.stopPropagation()
                if (onShowInImageView) {
                  onShowInImageView(image)
                }
              }}
              title="Show in ImageView"
            >
              <FontAwesomeIcon icon={faImage} />
            </button>
            {/* Detect markers button */}
            <button
              className="btn-image-top-action"
              onClick={(e) => {
                e.stopPropagation()
                if (onDetectMarkers) {
                  onDetectMarkers(image)
                }
              }}
              title="Detect calibration markers"
              style={{ color: '#00e5ff' }}
            >
              <FontAwesomeIcon icon={faQrcode} />
            </button>
            <button
              className="btn-image-top-action"
              onClick={(e) => {
                e.stopPropagation()
                onEdit()
              }}
              title="Edit image"
            >
              <FontAwesomeIcon icon={faPencil} />
            </button>
            <button
              className="btn-image-top-action"
              onClick={(e) => {
                e.stopPropagation()
                onDelete()
              }}
              title="Delete image"
            >
              <FontAwesomeIcon icon={faTrash} />
            </button>
          </div>

          {/* Image select button */}
          <button
            className={`image-select-button ${isActive ? 'selected' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              onClick()
            }}
            title={isActive ? "Currently selected" : "Click to select this image"}
          >
            {isActive ? <FontAwesomeIcon icon={faCheck} /> : <FontAwesomeIcon icon={faCircle} />}
          </button>
        </div>
      </div>

      {/* Selected world points indicator */}
      {selectedWorldPointCount > 0 && (
        <div className="selected-wp-indicator">
          <span className="selected-wp-count">{selectedWorldPointCount}</span>
        </div>
      )}

      <div
        className="image-thumbnail"
        style={{ height: `${thumbnailHeight}px`, position: 'relative' }}
      >
        <img
          ref={imgRef}
          src={imageUrl ?? undefined}
          alt={image.getName()}
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          style={{ opacity: image.enabledInSolve ? 1 : 0.4 }}
        />
        {markers.length > 0 && (
          <div className="marker-badge" title={markers.map(m => `${m.getName()} (${m.label})`).join(', ')}>
            <FontAwesomeIcon icon={faQrcode} />
            {markers.length > 1 && <span>{markers.length}</span>}
          </div>
        )}
        {/* Disabled overlay */}
        {!image.enabledInSolve && (
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}>
            <span style={{
              color: '#e74c3c',
              fontSize: '11px',
              fontWeight: 'bold',
              backgroundColor: 'rgba(255, 255, 255, 0.85)',
              padding: '2px 8px',
              borderRadius: '4px',
            }}>
              DISABLED
            </span>
          </div>
        )}

        {/* Resize handle */}
        <div
          className="thumbnail-resize-handle"
          onMouseDown={(e) => {
            e.stopPropagation()
            const startY = e.clientY
            const startHeight = thumbnailHeight

            const handleMouseMove = (moveEvent: MouseEvent) => {
              const deltaY = moveEvent.clientY - startY
              const newHeight = Math.max(60, Math.min(400, startHeight + deltaY))
              onThumbnailHeightChange(newHeight)
            }

            const handleMouseUp = () => {
              document.removeEventListener('mousemove', handleMouseMove)
              document.removeEventListener('mouseup', handleMouseUp)
            }

            document.addEventListener('mousemove', handleMouseMove)
            document.addEventListener('mouseup', handleMouseUp)
          }}
          title="Drag to resize"
        />

        {/* Lines overlay (renders behind points) */}
        <LinesOverlay
          image={image}
          imgRef={imgRef}
          imgBounds={imgBounds}
        />

        {/* Vanishing lines overlay (renders behind points) */}
        <VanishingLinesOverlay
          image={image}
          imgRef={imgRef}
          imgBounds={imgBounds}
        />

        {/* World point locations overlay */}
        <WorldPointOverlay
          image={image}
          imgRef={imgRef}
          imgBounds={imgBounds}
          selectedWorldPoints={selectedWorldPoints}
          hoveredWorldPoint={hoveredWorldPoint}
          onWorldPointHover={onWorldPointHover}
          onWorldPointClick={onWorldPointClick}
          onWorldPointRightClick={onWorldPointRightClick}
        />

        {looksCropped(image) && (
          <span
            title={CROPPED_IMAGE_HINT}
            style={{
              position: 'absolute',
              left: '4px',
              bottom: '8px',
              zIndex: 101,
              padding: '2px 5px',
              fontSize: '11px',
              color: 'var(--warning-color)',
              backgroundColor: 'rgba(0, 0, 0, 0.75)',
              borderRadius: '3px'
            }}
          >
            <FontAwesomeIcon icon={faCropSimple} />
          </span>
        )}
      </div>
    </div>
  )
})
