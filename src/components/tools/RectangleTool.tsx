// Rectangle - four clicked corners and a known size
import React, { useEffect } from 'react'
import { observer } from 'mobx-react-lite'
import type { PlacementMode } from '../../calibration/apply-marker'
import { RECTANGLE_PRESETS } from '../../calibration/rectangle'
import { isWorldPlaced } from '../../calibration/world-anchor'
import type { RectangleSizeChoice, RectangleTool as RectangleToolState } from '../../hooks/useRectangleTool'
import { MeasureInput } from '../MeasureInput'

const NEXT_CLICK = [
  'Click the top left corner of the rectangle.',
  'Click the top right corner.',
  'Click the bottom right corner.',
  'Click the bottom left corner.',
]

export const RectangleTool: React.FC<{ tool: RectangleToolState }> = observer(({ tool }) => {
  const { project, corners, choice, setChoice, size, setCustomSize, placement, setPlacement, message, canConfirm, clear, confirm } = tool

  useEffect(() => {
    if (!canConfirm) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.target instanceof HTMLInputElement) return
      event.preventDefault()
      confirm()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canConfirm, confirm])

  return (
    <div className="curve-tool">
      <label className="curve-tool-row">
        Size
        <select value={choice} onChange={(e) => setChoice(e.target.value as RectangleSizeChoice)}>
          {Object.keys(RECTANGLE_PRESETS).map(preset => <option key={preset} value={preset}>{preset}</option>)}
          <option value="custom">Custom</option>
        </select>
      </label>
      {project && choice === 'custom' && (['width', 'height'] as const).map(side => (
        <div key={side} className="curve-tool-row">
          {side === 'width' ? 'Width' : 'Height'}
          <span>
            <MeasureInput
              project={project}
              value={size[side]}
              label={side === 'width' ? 'Width' : 'Height'}
              title={side === 'width' ? 'Length of the top and bottom edges' : 'Length of the left and right edges'}
              onCommit={(length) => { if (length !== null) setCustomSize({ ...size, [side]: length }) }}
            />
          </span>
        </div>
      ))}
      {project && !isWorldPlaced(project) && (
        <label className="curve-tool-row" title="Nothing places the world yet, so this rectangle does: its bottom left corner becomes the origin">
          Lies on
          <select value={placement} onChange={(e) => setPlacement(e.target.value as PlacementMode)}>
            <option value="floor">Floor (Y = 0)</option>
            <option value="wall">Wall (Z = 0)</option>
          </select>
        </label>
      )}
      <div>
        {NEXT_CLICK[corners.length] ?? 'Drag a corner to adjust it. Press Enter or OK to add the rectangle.'}
      </div>
      {message && <div className="curve-tool-wanting">{message}</div>}
      {corners.length > 0 && <button onClick={clear}>Start over</button>}
    </div>
  )
})
