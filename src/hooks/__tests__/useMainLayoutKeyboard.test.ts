import { act, fireEvent, renderHook } from '@testing-library/react'
import { Edge } from '../../entities/edge'
import { Line } from '../../entities/line'
import { WorldPoint } from '../../entities/world-point'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { ImagePoint } from '../../entities/imagePoint'
import { EntitySelection, type ISelectable } from '../../types/selectable'
import { useDomainOperations } from '../useDomainOperations'
import { useMainLayoutKeyboard } from '../useMainLayoutKeyboard'
import type { ActiveTool } from '../useMainLayoutState'

const point = (name: string) => WorldPoint.create(name, { lockedXyz: [null, null, null] })
const [a, b, c, d] = ['A', 'B', 'C', 'D'].map(point)

const setActiveTool = jest.fn<void, [ActiveTool]>()
const setEditingCoplanarConstraint = jest.fn()

const project = Project.create('Keys')
const clearSelection = jest.fn()
const confirm = jest.fn<Promise<boolean>, [string]>()

interface KeyboardSetup {
  project?: Project
  others?: ISelectable[]
  currentViewpoint?: Viewpoint | null
}

function renderKeyboard(
  activeTool: ActiveTool,
  points: WorldPoint[] = [],
  lines: Line[] = [],
  { project: shown = project, others = [], currentViewpoint = null }: KeyboardSetup = {}
) {
  renderHook(() => useMainLayoutKeyboard({
    isConfirmDialogOpen: false,
    placementMode: { active: false, worldPoint: null },
    cancelPlacementMode: jest.fn(),
    activeTool,
    setActiveTool,
    selectedPointEntities: points,
    selectedLineEntities: lines,
    selection: new EntitySelection([...points, ...lines, ...others]),
    project: shown,
    operations: useDomainOperations(shown, jest.fn()),
    confirm,
    clearSelection,
    setEditingLine: jest.fn(),
    setEditingCoplanarConstraint,
    currentVanishingLineAxis: 'x',
    setCurrentVanishingLineAxis: jest.fn(),
    currentViewpoint
  }))
}

beforeEach(() => jest.clearAllMocks())

describe('tool keys', () => {
  const toolKeys: [string, ActiveTool][] = [
    ['w', 'point'],
    ['l', 'line'],
    ['c', 'circle'],
    ['r', 'rectangle'],
    ['o', 'loop'],
    ['e', 'edgeCorner'],
    ['v', 'vanishing'],
    ['d', 'orientationPaint']
  ]

  it.each(toolKeys)('%s opens the %s tool', (key, tool) => {
    renderKeyboard('select')
    fireEvent.keyDown(window, { key })
    expect(setActiveTool.mock.calls).toEqual([[tool]])
  })

  it.each(toolKeys)('%s closes the %s tool when it is open', (key, tool) => {
    renderKeyboard(tool)
    fireEvent.keyDown(window, { key: key.toUpperCase() })
    expect(setActiveTool.mock.calls).toEqual([['select']])
  })

  it('leaves Ctrl+C and Ctrl+P to the browser', () => {
    renderKeyboard('select', [a, b, c, d])
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'p', ctrlKey: true })
    expect(setActiveTool).not.toHaveBeenCalled()
  })

  it('ignores tool keys while typing', () => {
    renderKeyboard('select')
    const input = document.body.appendChild(document.createElement('input'))
    input.focus()
    fireEvent.keyDown(input, { key: 'c' })
    input.remove()
    expect(setActiveTool).not.toHaveBeenCalled()
  })
})

describe('P, the Coplanar tool', () => {
  it('opens on four selected points', () => {
    renderKeyboard('select', [a, b, c, d])
    fireEvent.keyDown(window, { key: 'p' })
    expect(setActiveTool.mock.calls).toEqual([['plane']])
    expect(setEditingCoplanarConstraint).toHaveBeenCalledWith(null)
  })

  it('counts the endpoints of selected lines', () => {
    renderKeyboard('select', [], [Line.create('AB', a, b), Line.create('CD', c, d)])
    fireEvent.keyDown(window, { key: 'p' })
    expect(setActiveTool.mock.calls).toEqual([['plane']])
  })

  it('does nothing with fewer than four different points, like its button', () => {
    renderKeyboard('select', [a, b, c], [Line.create('AB', a, b)])
    fireEvent.keyDown(window, { key: 'p' })
    expect(setActiveTool).not.toHaveBeenCalled()
  })

  it('closes the tool and drops the constraint being edited', () => {
    renderKeyboard('plane')
    fireEvent.keyDown(window, { key: 'p' })
    expect(setActiveTool.mock.calls).toEqual([['select']])
    expect(setEditingCoplanarConstraint).toHaveBeenCalledWith(null)
  })
})

describe('the Delete key', () => {
  const pressDelete = () => act(async () => { fireEvent.keyDown(window, { key: 'Delete' }) })

  function clickedPoint() {
    const shown = Project.create('Delete')
    const point = WorldPoint.create('P', { lockedXyz: [null, null, null] })
    shown.addWorldPoint(point)
    const viewpoints = ['V1', 'V2'].map(name => {
      const viewpoint = Viewpoint.create(name, `${name}.jpg`, '', 100, 100)
      shown.addViewpoint(viewpoint)
      const click = ImagePoint.create(point, viewpoint, 10, 10)
      point.addImagePoint(click)
      viewpoint.addImagePoint(click)
      shown.addImagePoint(click)
      return viewpoint
    })
    return { shown, point, viewpoints }
  }

  it('does nothing without a selection', async () => {
    renderKeyboard('select')
    await pressDelete()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('keeps everything when the question is answered no', async () => {
    const { shown, point } = clickedPoint()
    confirm.mockResolvedValue(false)
    renderKeyboard('select', [point], [], { project: shown })
    await pressDelete()
    expect(shown.worldPoints.has(point)).toBe(true)
    expect(clearSelection).not.toHaveBeenCalled()
  })

  it('deletes only the clicks in the image on screen', async () => {
    const { shown, point, viewpoints } = clickedPoint()
    confirm.mockResolvedValue(true)
    renderKeyboard('select', [point], [], { project: shown, currentViewpoint: viewpoints[0] })
    await pressDelete()
    expect(confirm.mock.calls[0][0]).toBe('Delete image point "P @ V1"?')
    expect(viewpoints.map(viewpoint => viewpoint.imagePoints.size)).toEqual([0, 1])
    expect(shown.worldPoints.has(point)).toBe(true)
    expect(clearSelection).toHaveBeenCalled()
  })

  it('deletes a selected edge and leaves its line', async () => {
    const { shown, point, viewpoints } = clickedPoint()
    const other = WorldPoint.create('Q', { lockedXyz: [0, 0, 0] })
    shown.addWorldPoint(other)
    const line = Line.create('L', point, other)
    shown.addLine(line)
    viewpoints.forEach(viewpoint => line.clicks.add(viewpoint, 40, 40))
    confirm.mockResolvedValue(true)
    renderKeyboard('select', [], [], { project: shown, others: [Edge.ofLine(line, viewpoints[0])] })
    await pressDelete()
    expect(confirm.mock.calls[0][0]).toContain('"L @ V1"')
    expect(line.clicks.viewpoints).toEqual([viewpoints[1]])
    expect(shown.lines.has(line)).toBe(true)
    expect(clearSelection).toHaveBeenCalled()
  })

  it('deletes the point itself when no image shows it', async () => {
    const { shown, point } = clickedPoint()
    confirm.mockResolvedValue(true)
    renderKeyboard('select', [point], [], { project: shown })
    await pressDelete()
    expect(shown.worldPoints.size).toBe(0)
    expect(shown.imagePoints.size).toBe(0)
  })
})
