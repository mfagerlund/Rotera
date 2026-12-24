// Corner from edges - place an image point where two stroked edges intersect
import React, { useEffect } from 'react'
import { observer } from 'mobx-react-lite'
import type { EdgeCornerTool as EdgeCornerToolState } from '../../hooks/useEdgeCornerTool'

interface EdgeCornerToolProps {
  tool: EdgeCornerToolState
}

export const EdgeCornerTool: React.FC<EdgeCornerToolProps> = observer(({ tool }) => {
  const { target, edges, corner, message, storedEdges, confirm, clear, resnap, findCornerAtTarget } = tool

  useEffect(() => {
    if (!corner) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.target instanceof HTMLInputElement) return
      event.preventDefault()
      confirm()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [corner, confirm])

  const instruction = corner
    ? 'Press Enter or OK to place the point. A new stroke starts over.'
    : edges.length === 1 ? 'Drag along the second edge, on a straight part away from the corner.'
    : 'Double-click near the corner to find it, or drag along its first edge, on a straight part away from the corner.'

  return (
    <div style={{ fontSize: '12px', maxWidth: '260px' }}>
      <div style={{ marginBottom: '8px' }}>
        {target ? <>Placing <strong>{target.name}</strong></> : 'Placing a new point'}
      </div>
      <div style={{ marginBottom: '8px', color: '#aaa' }}>{instruction}</div>
      {edges.map((edge, index) => (
        <div key={index}>
          Edge {index + 1}: {edge.rms.toFixed(2)} px rms over {edge.sampleCount} samples
        </div>
      ))}
      {corner && <div>Corner: {corner.u.toFixed(2)}, {corner.v.toFixed(2)}</div>}
      {message && <div style={{ marginTop: '8px', color: '#ffb347' }}>{message}</div>}
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
        {findCornerAtTarget && (
          <button onClick={findCornerAtTarget} title="Look for a corner where the point is now">Find corner at point</button>
        )}
        {storedEdges && (
          <button onClick={resnap} title="Fit the edges this point was inferred from again">Snap stored edges</button>
        )}
        {edges.length > 0 && <button onClick={clear}>Start over</button>}
      </div>
    </div>
  )
})

export default EdgeCornerTool
