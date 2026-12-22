import { act, renderHook } from '@testing-library/react'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { Circle } from '../../entities/circle'
import { WorldPoint } from '../../entities/world-point'
import { Line } from '../../entities/line'
import { useDomainOperations } from '../useDomainOperations'
import { hasFreeEnd, useCircleTool } from '../useCircleTool'

/** The tool with the selection it works on, as the main layout wires it */
function openTool() {
  const project = Project.create('P')
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 1000, 1000)
  project.addViewpoint(viewpoint)
  const ops = useDomainOperations(project, () => {})
  let selected: Circle | WorldPoint | null = null
  const hook = renderHook(() => useCircleTool({
    project,
    viewpoint,
    circle: selected instanceof Circle ? selected : null,
    center: selected instanceof WorldPoint ? selected : null,
    onSelect: (entity) => { selected = entity },
    createCircle: ops.createCircle,
    addOtherEnd: ops.addOtherEnd
  }))
  const step = (run: () => void) => { act(run); hook.rerender() }
  return {
    project, viewpoint, ops,
    tool: () => hook.result.current,
    select: (entity: Circle | WorldPoint | null) => step(() => { selected = entity }),
    click: (u: number, v: number) => step(() => {
      hook.result.current.clickHandlers.press({ u, v }, 10)
      hook.result.current.clickHandlers.release()
    }),
    run: step
  }
}

const positions = (circle: Circle) => Array.from(circle.clicks, ({ u, v }) => [u, v])

describe('circle tool', () => {
  it('makes one circle with the first click, with a center of its own, and gives it the next clicks', () => {
    const { project, click, tool } = openTool()
    click(100, 100)
    click(300, 100)
    const [circle] = project.circles
    expect(project.circles.size).toBe(1)
    expect(tool().circle).toBe(circle)
    expect(positions(circle)).toEqual([[100, 100], [300, 100]])
    expect(project.worldPoints.has(circle.center as WorldPoint)).toBe(true)
  })

  it('centers a new circle on the selected point', () => {
    const { project, click, select, ops } = openTool()
    const point = ops.createWorldPoint('Middle', [0, 0, 0])
    select(point)
    click(100, 100)
    expect(Array.from(project.circles, circle => circle.center)).toEqual([point])
    expect(project.worldPoints.size).toBe(1)
  })

  it('starts another circle once none is selected', () => {
    const { project, click, select } = openTool()
    click(100, 100)
    select(null)
    click(200, 200)
    expect(Array.from(project.circles, circle => circle.name)).toEqual(['C1', 'C2'])
  })

  it('drags a click it lands on instead of adding one, until released', () => {
    const { project, click, run, tool } = openTool()
    click(100, 100)
    run(() => {
      const { press, drag, release } = tool().clickHandlers
      press({ u: 106, v: 100 }, 10)
      drag({ u: 150, v: 120 })
      release()
      drag({ u: 900, v: 900 })
    })
    expect(positions([...project.circles][0])).toEqual([[150, 120]])
  })

  it('removes only a click within reach', () => {
    const { project, click, run, tool } = openTool()
    click(100, 100)
    click(300, 100)
    run(() => tool().clickHandlers.removeAt({ u: 200, v: 100 }, 10))
    expect([...project.circles][0].clicks.size).toBe(2)
    run(() => tool().clickHandlers.removeAt({ u: 303, v: 100 }, 10))
    expect(positions([...project.circles][0])).toEqual([[100, 100]])
  })

  it('adds the other end of a cylinder: same size, same axis line, and selects it', () => {
    const { project, click, run, tool } = openTool()
    click(100, 100)
    const [first] = project.circles
    first.setNormalAlong('z')
    run(() => tool().addOtherEnd())
    const second = tool().circle as Circle
    const [axis] = project.lines as Set<Line>
    expect(second).not.toBe(first)
    expect(axis.direction).toBe('z')
    expect([first.normalAlong, second.normalAlong]).toEqual([axis, axis])
    expect([axis.pointA, axis.pointB]).toEqual([first.center, second.center])
    expect(second.radiusOwner).toBe(first)
    expect([first, second].map(circle => hasFreeEnd(circle, project))).toEqual([false, false])
  })
})

describe('deleting a circle', () => {
  it('takes its center along only when nothing else uses it', () => {
    const { project, ops } = openTool()
    const lone = ops.createCircle(null)
    const locked = ops.createCircle(ops.createWorldPoint('Locked', [0, 0, 0]))
    ops.deleteCircle(lone)
    ops.deleteCircle(locked)
    expect(project.circles.size).toBe(0)
    expect(Array.from(project.worldPoints, point => point.getName())).toEqual(['Locked'])
  })

  it('leaves the other end of a cylinder with its axis', () => {
    const { project, ops } = openTool()
    const first = ops.createCircle(null)
    const second = ops.addOtherEnd(first)
    ops.deleteCircle(first)
    expect([...project.circles]).toEqual([second])
    expect(second.radiusOwner).toBe(second)
    expect(project.lines.size).toBe(1)
    expect(hasFreeEnd(second, project)).toBe(true)
  })
})
