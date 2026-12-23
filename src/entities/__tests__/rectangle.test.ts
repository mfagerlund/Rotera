import { createRectangle, type RectangleSize } from '../../calibration/rectangle'
import { useDomainOperations } from '../../hooks/useDomainOperations'
import { Line } from '../line'
import { Project } from '../project'
import { findRectangles } from '../rectangle'
import { Viewpoint } from '../viewpoint'

function sheet(size: RectangleSize = { width: 20, height: 10 }) {
  const project = Project.create('P')
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 1000, 1000)
  project.addViewpoint(viewpoint)
  createRectangle(project, viewpoint,
    [{ u: 100, v: 100 }, { u: 300, v: 100 }, { u: 300, v: 200 }, { u: 100, v: 200 }], size, 'floor')
  const [rectangle] = findRectangles(project)
  return { project, viewpoint, rectangle }
}

it('is recognised as one thing, and stays the same object', () => {
  const { project, viewpoint, rectangle } = sheet()
  expect([rectangle.name, rectangle.width, rectangle.height]).toEqual(['Rect1', 20, 10])
  expect(rectangle.viewpoints).toEqual([viewpoint])
  expect(findRectangles(project)).toEqual([rectangle])
  expect(findRectangles(project)[0]).toBe(rectangle)
})

it('renames its parts with it', () => {
  const { project, rectangle } = sheet()
  rectangle.setName('Desk')
  expect(rectangle.name).toBe('Desk')
  const names = [...project.worldPoints, ...project.lines, ...project.constraints].map(part => part.name)
  expect(names.every(name => name.startsWith('Desk'))).toBe(true)
  expect(findRectangles(project)[0]).toBe(rectangle)
})

it('changes size with its locked corners', () => {
  const { rectangle } = sheet()
  rectangle.setSize(40, 5)
  expect(rectangle.sides.map(side => side.targetLength)).toEqual([40, 5, 40, 5])
  expect(rectangle.corners.map(corner => corner.lockedXyz)).toEqual([[0, 0, -5], [40, 0, -5], [40, 0, 0], [0, 0, 0]])
  expect(() => rectangle.setSize(0, 5)).toThrow('positive size')
})

it('is no rectangle once opposite sides differ', () => {
  const { project, rectangle } = sheet()
  rectangle.sides[2].targetLength = 21
  expect(findRectangles(project)).toEqual([])
})

it('leaves behind only what something else uses when deleted', () => {
  const { project, viewpoint, rectangle } = sheet()
  const ops = useDomainOperations(project, () => {})
  const kept = rectangle.corners[1]
  const other = ops.createWorldPoint('Other', [1, 2, 3])
  const line = Line.create('Used', kept, other)
  project.addLine(line)
  ops.deleteRectangle(rectangle)
  expect(Array.from(project.worldPoints)).toEqual([kept, other])
  expect(Array.from(project.lines)).toEqual([line])
  expect(project.constraints.size).toBe(0)
  expect(viewpoint.imagePoints.size).toBe(1)
})
