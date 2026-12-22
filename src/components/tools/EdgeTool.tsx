// Edge tool - mark the visible part of a line whose ends may be hidden
import React from 'react'
import { observer } from 'mobx-react-lite'
import type { LineDirection } from '../../entities/line'
import type { EdgeTool as EdgeToolState } from '../../hooks/useEdgeTool'
import { EntitySelect } from './EntitySelect'
import { DIRECTION_OPTIONS, lineLabel } from './line-options'

/** Clicks in one image that fix where the line runs in it */
const MIN_EDGE_CLICKS = 2

const HIDDEN_END = 'An end of the line. It need not be visible in any image.'

const EndSelects: React.FC<{ tool: EdgeToolState }> = observer(({ tool: { project, ends: [from, to], setEnds } }) => {
  const options = Array.from(project?.worldPoints ?? [], value => ({ value, name: value.getName() }))
  return (
    <>
      <EntitySelect
        label="From" title={HIDDEN_END} noneLabel="New point"
        options={options.filter(({ value }) => value !== to)}
        value={from} onChange={(point) => setEnds([point, to])}
      />
      <EntitySelect
        label="To" title={HIDDEN_END} noneLabel="New point"
        options={options.filter(({ value }) => value !== from)}
        value={to} onChange={(point) => setEnds([from, point])}
      />
    </>
  )
})

export const EdgeTool: React.FC<{ tool: EdgeToolState }> = observer(({ tool }) => {
  const { project, viewpoint, line, onSelect, message } = tool
  if (!project) return null

  const clickCount = line && viewpoint ? line.clicks.in(viewpoint).length : 0
  const isWanting = clickCount < MIN_EDGE_CLICKS

  return (
    <div className="curve-tool">
      <EntitySelect
        label="Line"
        title="The line that takes the clicks"
        noneLabel="New line"
        options={Array.from(project.lines, value => ({ value, name: lineLabel(value) }))}
        value={line}
        onChange={onSelect}
      />
      {line ? (
        <>
          <div className="curve-tool-row"><span>Ends</span> {line.pointA.getName()} - {line.pointB.getName()}</div>
          <label title="The axis or plane the line follows. With it, one image can be enough.">
            <span>Direction</span>
            <select
              aria-label="Direction"
              value={line.direction}
              onChange={(e) => { line.direction = e.target.value as LineDirection }}
            >
              {DIRECTION_OPTIONS.map(({ value, label, tooltip }) => (
                <option key={value} value={value} title={tooltip}>{label}</option>
              ))}
            </select>
          </label>
        </>
      ) : <EndSelects tool={tool} />}
      <p className={line && isWanting ? 'curve-tool-wanting' : undefined}>
        {line ? `${clickCount} ${clickCount === 1 ? 'click' : 'clicks'} in this image. ` : ''}
        {isWanting
          ? 'Drag along the edge, or click two points on it, as far apart as you can see.'
          : 'Mark the edge in the other images too.'}
      </p>
      {message && <p>{message}</p>}
      <p>Drag a click to move it, right-click to remove it.</p>
    </div>
  )
})
