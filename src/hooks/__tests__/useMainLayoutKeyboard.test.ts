import { fireEvent, renderHook } from '@testing-library/react'
import { Line } from '../../entities/line'
import { WorldPoint } from '../../entities/world-point'
import { useMainLayoutKeyboard } from '../useMainLayoutKeyboard'
import type { ActiveTool } from '../useMainLayoutState'

const point = (name: string) => WorldPoint.create(name, { lockedXyz: [null, null, null] })
const [a, b, c, d] = ['A', 'B', 'C', 'D'].map(point)

const setActiveTool = jest.fn<void, [ActiveTool]>()
const setEditingCoplanarConstraint = jest.fn()

function renderKeyboard(activeTool: ActiveTool, points: WorldPoint[] = [], lines: Line[] = []) {
  renderHook(() => useMainLayoutKeyboard({
    isConfirmDialogOpen: false,
    placementMode: { active: false, worldPoint: null },
    cancelPlacementMode: jest.fn(),
    activeTool,
    setActiveTool,
    selectedPointEntities: points,
    selectedLineEntities: lines,
    selectedPlaneEntities: [],
    selectedVanishingLineEntities: [],
    getSelectedByType: () => [],
    confirm: jest.fn(),
    deleteConstraint: jest.fn(),
    deleteLine: jest.fn(),
    deleteWorldPoint: jest.fn(),
    deleteArucoMarker: jest.fn(),
    deleteCircle: jest.fn(),
    deleteImagePointFromViewpoint: jest.fn(),
    deleteVanishingLine: jest.fn(),
    clearSelection: jest.fn(),
    setEditingLine: jest.fn(),
    setEditingCoplanarConstraint,
    currentVanishingLineAxis: 'x',
    setCurrentVanishingLineAxis: jest.fn(),
    currentViewpoint: null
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
