import { act, renderHook } from '@testing-library/react'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { useRectangleTool } from '../useRectangleTool'

function openTool() {
  const project = Project.create('P')
  project.worldUnit = 'cm'
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 200, 200)
  project.addViewpoint(viewpoint)
  const onCreated = jest.fn()
  const hook = renderHook(({ isActive }) => useRectangleTool({ isActive, project, viewpoint, onCreated }), { initialProps: { isActive: true } })
  const tool = () => hook.result.current
  const stroke = (...places: [number, number][]) => {
    const [[u, v], ...rest] = places
    act(() => tool().clickHandlers.press({ u, v }, 1))
    rest.forEach(([u, v]) => act(() => tool().clickHandlers.drag({ u, v })))
    act(() => tool().clickHandlers.release())
  }
  const clickAll = () => { for (const at of [[10, 10], [90, 10], [90, 120], [10, 120]] as [number, number][]) stroke(at) }
  return { project, onCreated, hook, tool, stroke, clickAll }
}

describe('useRectangleTool', () => {
  it('adds the rectangle of the chosen size once four corners are there', () => {
    const { project, onCreated, tool, stroke, clickAll } = openTool()
    act(() => tool().confirm())
    expect(project.worldPoints.size).toBe(0)

    clickAll()
    stroke([150, 150])
    expect(tool().corners).toHaveLength(4)
    expect(tool().preview.sideLabels).toEqual(['21 cm', '29.7 cm'])
    act(() => tool().setChoice('custom'))
    act(() => tool().setCustomSize({ width: 40, height: 60 }))
    act(() => tool().confirm())

    expect(Array.from(project.lines, line => line.targetLength)).toEqual([40, 60, 40, 60])
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(tool().corners).toEqual([])
  })

  it('moves a corner that is dragged and removes one that is right-clicked', () => {
    const { tool, stroke, clickAll } = openTool()
    clickAll()
    stroke([12, 12], [20, 30])
    expect(tool().corners[0]).toEqual({ u: 20, v: 30 })
    act(() => tool().clickHandlers.removeAt({ u: 150, v: 60 }, 1))
    expect(tool().corners).toHaveLength(4)
    act(() => tool().clickHandlers.removeAt({ u: 91, v: 10 }, 1))
    expect(tool().corners).toEqual([{ u: 20, v: 30 }, { u: 90, v: 120 }, { u: 10, v: 120 }])
  })

  it('refuses corners that cross, and forgets them when it closes', () => {
    const { hook, tool, stroke } = openTool()
    for (const at of [[10, 10], [90, 120], [90, 10], [10, 120]] as [number, number][]) stroke(at)
    expect(tool().canConfirm).toBe(false)
    expect(tool().message).toMatch(/do not outline/)
    hook.rerender({ isActive: false })
    expect(tool().corners).toEqual([])
  })
})
