/** The buttons that only one kind of entity has in its list, besides Edit and Delete. */
import React, { useState } from 'react'
import { observer } from 'mobx-react-lite'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons'
import { faCrosshairs, faGripLines, faLocationDot } from '@fortawesome/free-solid-svg-icons'
import { redetectMarker } from '../../calibration/redetect-marker'
import type { ArucoMarker } from '../../entities/aruco-marker'
import type { Line } from '../../entities/line'
import type { Viewpoint } from '../../entities/viewpoint'
import type { WorldPoint } from '../../entities/world-point'
import { clearDraggingWorldPoint, setDraggingWorldPoint } from '../../utils/dragContext'
import { getEntityKey } from '../../utils/entityKeys'
import { hasValidCameraPose, projectWorldPointToPixel } from '../../utils/projection'
import type { EntityActionProps, EntityListContext } from './entity-kinds'

interface RowButtonProps {
  icon: IconDefinition
  title: string
  onClick: () => void
  className?: string
  disabled?: boolean
  spin?: boolean
}

/** A button in a list row; it does not select the row. */
export const RowButton: React.FC<RowButtonProps> = ({ icon, title, onClick, className = '', disabled, spin }) => (
  <button
    className={`btn-icon ${className}`.trim()}
    title={title}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation()
      onClick()
    }}
  >
    <FontAwesomeIcon icon={icon} spin={spin} />
  </button>
)

export const LineEdgeButton: React.FC<EntityActionProps<Line>> = ({ item, context }) => (
  <RowButton icon={faGripLines} title="Mark edge" onClick={() => context.markEdge(item)} />
)

const isMissing = (worldPoint: WorldPoint, viewpoint: Viewpoint | null): viewpoint is Viewpoint =>
  viewpoint !== null && viewpoint.getImagePointsForWorldPoint(worldPoint).length === 0

/** Where the solve puts the point in the image, if that is inside it. */
function reprojectedPosition(worldPoint: WorldPoint, viewpoint: Viewpoint): { u: number; v: number } | null {
  if (!hasValidCameraPose(viewpoint) || !worldPoint.optimizedXyz) return null
  const pixel = projectWorldPointToPixel(worldPoint, viewpoint)
  const isInside = pixel && pixel.u >= 0 && pixel.u <= viewpoint.imageWidth &&
    pixel.v >= 0 && pixel.v <= viewpoint.imageHeight
  return isInside ? pixel : null
}

export const WorldPointPlaceButtons: React.FC<EntityActionProps<WorldPoint>> = observer(({ item, context }) => {
  const { currentViewpoint } = context
  if (!isMissing(item, currentViewpoint)) return null
  const position = reprojectedPosition(item, currentViewpoint)
  return (
    <>
      {position && (
        <RowButton
          icon={faCrosshairs}
          className="btn-auto-place"
          title="Auto-place at reprojected position"
          onClick={() => context.addImagePoint(item, currentViewpoint, position.u, position.v)}
        />
      )}
      <RowButton
        icon={faLocationDot}
        className="btn-place"
        title="Place on current image"
        onClick={() => context.startPlacement(item)}
      />
    </>
  )
})

/** A world point's row can be dragged onto the image. */
export function worldPointRowProps(worldPoint: WorldPoint, { currentViewpoint }: EntityListContext): React.HTMLAttributes<HTMLTableRowElement> {
  const missing = isMissing(worldPoint, currentViewpoint)
  return {
    className: missing ? 'missing-from-image' : '',
    draggable: true,
    onDragStart: (e) => {
      const action = missing ? 'place' : 'move'
      e.dataTransfer.setData('application/json', JSON.stringify({
        type: 'world-point',
        worldPointKey: getEntityKey(worldPoint),
        action
      }))
      e.dataTransfer.effectAllowed = 'copy'
      e.currentTarget.style.opacity = '0.5'
      setDraggingWorldPoint(worldPoint, action)
    },
    onDragEnd: (e) => {
      e.currentTarget.style.opacity = '1'
      clearDraggingWorldPoint()
    }
  }
}

export const MarkerRedetectButton: React.FC<EntityActionProps<ArucoMarker>> = observer(({ item, context, report }) => {
  const [isDetecting, setIsDetecting] = useState(false)

  const redetect = async () => {
    setIsDetecting(true)
    report('')
    try {
      const { updated, missed } = await redetectMarker(context.project, item)
      const total = updated.length + missed.length
      const missedNames = missed.map(viewpoint => viewpoint.getName()).join(', ')
      report(`${item.getName()}: corners updated in ${updated.length} of ${total} images` +
        (missed.length > 0 ? `; not found in ${missedNames}` : ''))
    } catch (error) {
      report(`${item.getName()}: detection failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setIsDetecting(false)
    }
  }

  return (
    <RowButton
      icon={faCrosshairs}
      spin={isDetecting}
      title="Detect again and refine the corners in every image"
      disabled={isDetecting || item.viewpoints.length === 0}
      onClick={() => void redetect()}
    />
  )
})
