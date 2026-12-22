// Circle tool - mark the outline of a circle, and say what is known about it
import React from 'react'
import { observer } from 'mobx-react-lite'
import type { AxisName, Circle } from '../../entities/circle'
import { Line } from '../../entities/line'
import type { Project } from '../../entities/project'
import { hasFreeEnd, type CircleTool as CircleToolState } from '../../hooks/useCircleTool'
import { MIN_CLICKS_TO_PLACE } from '../../optimization/circle-view'
import { getEntityKey } from '../../utils/entityKeys'
import { CircleDiameterInput } from '../CircleDiameterInput'
import { EntitySelect } from './EntitySelect'
import { lineLabel } from './line-options'

const AXES: AxisName[] = ['x', 'y', 'z']

const NormalSelect: React.FC<{ circle: Circle; project: Project }> = observer(({ circle, project }) => {
  const lines = Array.from(project.lines)
  const { normalAlong } = circle
  return (
    <label title="The direction the circle's flat side faces. A line through its center makes it the end of a cylinder or cone.">
      <span>Axis</span>
      <select
        aria-label="Axis"
        value={normalAlong instanceof Line ? lines.indexOf(normalAlong) : normalAlong ?? ''}
        onChange={(e) => circle.setNormalAlong(
          AXES.find(axis => axis === e.target.value) ?? (e.target.value === '' ? null : lines[Number(e.target.value)])
        )}
      >
        <option value="">Solved</option>
        {AXES.map(axis => <option key={axis} value={axis}>{axis.toUpperCase()} axis</option>)}
        {lines.map((line, index) => <option key={getEntityKey(line)} value={index}>{lineLabel(line)}</option>)}
      </select>
    </label>
  )
})

const CircleProperties: React.FC<{ circle: Circle; project: Project }> = observer(({ circle, project }) => {
  const others = Array.from(project.circles).filter(other => other.radiusOwner !== circle)
  return (
    <>
      <div className="curve-tool-row"><span>Center</span> {circle.center.getName()}</div>
      <NormalSelect circle={circle} project={project} />
      <div className="curve-tool-row"><span>Diameter</span> <CircleDiameterInput circle={circle} project={project} /></div>
      {(others.length > 0) && (
        <EntitySelect
          label="Same size as"
          title="Two circles of one size, like the ends of a cylinder. Leave it off for a cone."
          noneLabel="Its own size"
          options={others.map(value => ({ value, name: value.getName() }))}
          value={circle.sameRadiusAs}
          onChange={(other) => circle.setSameRadiusAs(other)}
        />
      )}
    </>
  )
})

export const CircleTool: React.FC<{ tool: CircleToolState }> = observer(({ tool }) => {
  const { project, viewpoint, circle, center, onSelect, addOtherEnd } = tool
  if (!project) return null

  const clickCount = circle && viewpoint ? circle.clicks.in(viewpoint).length : 0

  return (
    <div className="curve-tool">
      <EntitySelect
        label="Circle"
        title="The circle that takes the clicks"
        noneLabel="New circle"
        options={Array.from(project.circles, value => ({ value, name: value.getName() }))}
        value={circle}
        onChange={onSelect}
      />
      {circle ? <CircleProperties circle={circle} project={project} /> : (
        <EntitySelect
          label="Center"
          title="The point in the middle of the circle. It need not be visible in any image."
          noneLabel="New point"
          options={Array.from(project.worldPoints, value => ({ value, name: value.getName() }))}
          value={center}
          onChange={onSelect}
        />
      )}
      <p className={circle && clickCount < MIN_CLICKS_TO_PLACE ? 'curve-tool-wanting' : undefined}>
        {circle ? `${clickCount} ${clickCount === 1 ? 'click' : 'clicks'} in this image. ` : ''}
        {clickCount < MIN_CLICKS_TO_PLACE
          ? `Click at least ${MIN_CLICKS_TO_PLACE} points on the outline, spread as far around it as you can see.`
          : 'Mark the outline in the other images too.'}
      </p>
      <p>Drag a click to move it, right-click to remove it.</p>
      {circle && hasFreeEnd(circle, project) && (
        <button onClick={addOtherEnd} title="A second circle of the same size on the same axis. Give it its own size for a cone.">
          Add the other end of a cylinder
        </button>
      )}
    </div>
  )
})

export default CircleTool
