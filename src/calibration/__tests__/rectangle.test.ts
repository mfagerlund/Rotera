import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { Line } from '../../entities/line'
import { WorldPoint } from '../../entities/world-point'
import type { MarkerCorners } from '../detect-markers'
import { createRectangle, orderCorners, presetSize } from '../rectangle'
import { isWorldPlaced } from '../world-anchor'

const TL = { u: 10, v: 10 }
const TR = { u: 90, v: 15 }
const BR = { u: 80, v: 70 }
const BL = { u: 5, v: 60 }
const CORNERS: MarkerCorners = [TL, TR, BR, BL]

function open() {
  const project = Project.create('P')
  project.worldUnit = 'cm'
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 100, 100)
  project.addViewpoint(viewpoint)
  return { project, viewpoint, size: presetSize('A4 portrait', 'cm') }
}

describe('orderCorners', () => {
  it('starts at the first click whichever way round the clicks went', () => {
    expect(orderCorners(CORNERS)).toEqual(CORNERS)
    expect(orderCorners([TL, BL, BR, TR])).toEqual(CORNERS)
  })

  it('refuses crossed and dented outlines', () => {
    expect(orderCorners([TL, BR, TR, BL])).toBeNull()
    expect(orderCorners([TL, TR, { u: 20, v: 20 }, BL])).toBeNull()
  })
})

describe('createRectangle', () => {
  it('locks the corners of the first rectangle on the floor or the wall', () => {
    const floor = open()
    const onFloor = createRectangle(floor.project, floor.viewpoint, CORNERS, floor.size, 'floor')
    expect(onFloor.map(point => point.lockedXyz)).toEqual([[0, 0, -29.7], [21, 0, -29.7], [21, 0, 0], [0, 0, 0]])
    const wall = open()
    const onWall = createRectangle(wall.project, wall.viewpoint, CORNERS, wall.size, 'wall')
    expect(onWall.map(point => point.lockedXyz)).toEqual([[0, 29.7, 0], [21, 29.7, 0], [21, 0, 0], [0, 0, 0]])
  })

  it('leaves the next one free, with clicks, side lengths and constraints of its own', () => {
    const { project, viewpoint, size } = open()
    createRectangle(project, viewpoint, CORNERS, size, 'floor')
    const points = createRectangle(project, viewpoint, CORNERS, size, 'floor')

    expect(points.map(point => point.name)).toEqual(['Rect2_TL', 'Rect2_TR', 'Rect2_BR', 'Rect2_BL'])
    expect(points.every(point => point.lockedXyz.every(value => value === null))).toBe(true)
    const [click] = viewpoint.getImagePointsForWorldPoint(points[2])
    expect([click.u, click.v]).toEqual([BR.u, BR.v])
    const lengths = Array.from(project.lines).filter(line => line.name.startsWith('Rect2')).map(line => line.targetLength)
    expect(lengths).toEqual([21, 29.7, 21, 29.7])
    expect(Array.from(project.constraints).filter(constraint => constraint.name.startsWith('Rect2'))).toHaveLength(4)
  })
})

describe('isWorldPlaced', () => {
  it('needs a locked coordinate, an axis line or an edge along an axis', () => {
    const { project } = open()
    const a = WorldPoint.create('A', { lockedXyz: [null, null, null] })
    const b = WorldPoint.create('B', { lockedXyz: [null, null, null] })
    project.addWorldPoint(a)
    project.addWorldPoint(b)
    const line = Line.create('L', a, b)
    project.addLine(line)
    expect(isWorldPlaced(project)).toBe(false)
    line.direction = 'x'
    expect(isWorldPlaced(project)).toBe(true)
    line.direction = 'free'
    a.lockedXyz = [null, 0, null]
    expect(isWorldPlaced(project)).toBe(true)
  })
})
