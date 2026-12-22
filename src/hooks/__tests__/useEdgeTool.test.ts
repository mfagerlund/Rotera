import { act, renderHook } from '@testing-library/react'
import { Line } from '../../entities/line'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { getImageDataFromViewpoint } from '../../calibration/detect-markers'
import { useDomainOperations } from '../useDomainOperations'
import { useEdgeTool } from '../useEdgeTool'

jest.mock('../../calibration/detect-markers', () => ({ getImageDataFromViewpoint: jest.fn() }))

const SIZE = 200
/** Dark above row 100, light below */
function horizontalEdge(): ImageData {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255)
  for (let i = 0; i < SIZE * 100; i++) data.fill(30, i * 4, i * 4 + 3)
  return { data, width: SIZE, height: SIZE, colorSpace: 'srgb' } as ImageData
}

/** The tool with the selection it works on, as the main layout wires it */
async function openTool(imageData: ImageData | null = null) {
  jest.mocked(getImageDataFromViewpoint).mockResolvedValue(imageData)
  const project = Project.create('P')
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', SIZE, SIZE)
  project.addViewpoint(viewpoint)
  const ops = useDomainOperations(project, () => {})
  const selection: { line: Line | null; points: WorldPoint[] } = { line: null, points: [] }
  const hook = renderHook(() => useEdgeTool({
    isActive: true, project, viewpoint, ...selection,
    onSelect: (line) => { selection.line = line; selection.points = [] },
    createEdge: ops.createEdge
  }))
  await act(async () => {})
  const step = (run: () => void) => { act(run); hook.rerender() }
  return {
    project, viewpoint, ops, step,
    tool: () => hook.result.current,
    select: (line: Line | null, points: WorldPoint[] = []) => step(() => Object.assign(selection, { line, points })),
    /** Presses at the first place, drags over the others and lets go */
    stroke: (...places: Array<[number, number]>) => {
      const [[u, v], ...rest] = places
      step(() => hook.result.current.clickHandlers.press({ u, v }, 1))
      rest.forEach(([u, v]) => step(() => hook.result.current.clickHandlers.drag({ u, v })))
      step(() => hook.result.current.clickHandlers.release())
    }
  }
}

const positions = (line: Line) => Array.from(line.clicks, ({ u, v }) => [u, v])

describe('edge tool', () => {
  it('makes one line between hidden points with the first click, and gives it the next clicks', async () => {
    const { project, stroke, tool } = await openTool()
    stroke([20, 50])
    stroke([150, 60])
    expect(project.lines.size).toBe(1)
    const [line] = project.lines
    expect(tool().line).toBe(line)
    expect(line.name).toBe('E1')
    expect(positions(line)).toEqual([[20, 50], [150, 60]])
    expect(Array.from(project.worldPoints)).toEqual([line.pointA, line.pointB])
  })

  it('makes the line between the selected points, or marks the one that is there', async () => {
    const { project, ops, stroke, select } = await openTool()
    const [a, b, c] = ['A', 'B', 'C'].map(name => ops.createWorldPoint(name, [0, 0, 0]))
    const existing = ops.createLine(a, b)
    select(null, [b, a])
    stroke([20, 50])
    expect(positions(existing)).toEqual([[20, 50]])
    select(null, [c])
    stroke([20, 80])
    const created = Array.from(project.lines)[1]
    expect(created.pointA).toBe(c)
    expect(project.worldPoints.size).toBe(4)
  })

  it('snaps a stroke to the edge beside it', async () => {
    const { project, stroke, tool } = await openTool(horizontalEdge())
    stroke([20, 103], [90, 101], [170, 97])
    const [line] = project.lines
    expect(line.clicks.size).toBe(2)
    for (const { v } of line.clicks) expect(Math.abs(v - 99.5)).toBeLessThan(0.75)
    expect(tool().message).toBeNull()
  })

  it('keeps a stroke as drawn, and says so, where there is no edge', async () => {
    const { project, stroke, tool } = await openTool(horizontalEdge())
    stroke([20, 30], [170, 35])
    expect(positions(Array.from(project.lines)[0])).toEqual([[20, 30], [170, 35]])
    expect(tool().message).toMatch(/stays where you drew it/)
  })

  it('takes a stroke back to where it started as one click', async () => {
    const { project, stroke } = await openTool()
    stroke([20, 30], [60, 30], [22, 30])
    expect(positions(Array.from(project.lines)[0])).toEqual([[20, 30]])
  })

  it('moves a click by dragging it and removes one on a right-click', async () => {
    const { project, stroke, step, tool } = await openTool()
    stroke([20, 30], [170, 30])
    stroke([171, 31], [150, 40])
    const [line] = project.lines
    expect(positions(line)).toEqual([[20, 30], [150, 40]])
    step(() => tool().clickHandlers.removeAt({ u: 20, v: 30 }, 1))
    expect(positions(line)).toEqual([[150, 40]])
  })
})

describe('deleting a line marked by clicks', () => {
  it('takes along the hidden ends nothing else uses', async () => {
    const { project, ops, stroke } = await openTool()
    const shared = ops.createWorldPoint('A', [0, 0, 0])
    stroke([20, 30])
    ops.createLine(shared, Array.from(project.lines)[0].pointA)
    const [line] = project.lines
    ops.deleteLine(line)
    expect(Array.from(project.worldPoints)).toEqual([shared, line.pointA])
  })

  it('happens with an end, which takes the other end along', async () => {
    const { project, ops, stroke } = await openTool()
    stroke([20, 30])
    ops.deleteWorldPoint(Array.from(project.lines)[0].pointA)
    expect([project.lines.size, project.worldPoints.size]).toEqual([0, 0])
  })
})
