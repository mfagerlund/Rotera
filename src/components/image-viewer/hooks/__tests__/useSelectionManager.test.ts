import { renderHook } from '@testing-library/react'
import { Edge } from '../../../../entities/edge'
import { ImagePoint } from '../../../../entities/imagePoint'
import { Line } from '../../../../entities/line'
import { Project } from '../../../../entities/project'
import { Viewpoint } from '../../../../entities/viewpoint'
import { WorldPoint } from '../../../../entities/world-point'
import { DEFAULT_VIEW_SETTINGS } from '../../../../types/visibility'
import { LINE_TOOL_CONTEXT, SELECT_TOOL_CONTEXT, type ToolContext } from '../../../../types/tool-context'
import { useSelectionManager } from '../useSelectionManager'

function scene(scale: number, offset: { x: number; y: number }, toolContext: ToolContext = SELECT_TOOL_CONTEXT) {
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 400, 400)
  const [a, b] = ['A', 'B'].map(name => WorldPoint.create(name, { lockedXyz: [null, null, null] }))
  const line = Line.create('L', a, b)
  line.clicks.add(viewpoint, 100, 100)
  line.clicks.add(viewpoint, 200, 100)
  const corner = ImagePoint.create(a, viewpoint, 50, 300)
  corner.setPosition(50, 300, [{ from: { u: 60, v: 300 }, to: { u: 120, v: 300 } }, { from: { u: 50, v: 310 }, to: { u: 50, v: 360 } }])
  viewpoint.addImagePoint(corner)
  const project = Project.create('P')
  const { result } = renderHook(() => useSelectionManager({
    image: viewpoint, worldPoints: new Set([a, b]), lineEntities: new Map([['L', line]]), scale, offset,
    visibility: DEFAULT_VIEW_SETTINGS.visibility, locking: DEFAULT_VIEW_SETTINGS.locking, toolContext,
    project, pointsOnly: false
  }))
  const at = (u: number, v: number, dx = 0, dy = 0) =>
    result.current.findNearbyEdge(u * scale + offset.x + dx, v * scale + offset.y + dy)
  return { at, lineEdge: Edge.ofLine(line, viewpoint), cornerEdge: Edge.ofCorner(corner) }
}

describe.each([
  ['1x', 1, { x: 0, y: 0 }],
  ['4x, panned', 4, { x: -130, y: 45 }]
])('the edge under the pointer at %s', (_name, scale, offset) => {
  it('is found on a click, between the clicks and on a corner stroke, within a few screen pixels', () => {
    const { at, lineEdge, cornerEdge } = scene(scale, offset)
    expect(at(100, 100, 3, 3)).toBe(lineEdge)
    expect(at(150, 100, 0, 6)).toBe(lineEdge)
    expect(at(90, 300, 0, 5)).toBe(cornerEdge)
    expect(at(150, 100, 0, 30)).toBeNull()
  })

  it('is only a line edge for a tool that picks lines, and nothing for one that picks points', () => {
    const picksLines = scene(scale, offset, { activeTool: null, allowedEntityTypes: new Set(['lines']) })
    expect(picksLines.at(100, 100)).toBe(picksLines.lineEdge)
    expect(picksLines.at(90, 300)).toBeNull()
    expect(scene(scale, offset, LINE_TOOL_CONTEXT).at(100, 100)).toBeNull()
  })
})
