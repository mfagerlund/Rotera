import React from 'react'
import { webcrypto } from 'crypto'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { EntitiesMenu } from '../EntitiesMenu'
import { EntityStatusBar } from '../EntityStatusBar'
import { ENTITY_KIND_NAMES, entityKind } from '../../entities/entity-kinds'
import { EntitySelection } from '../../../types/selectable'
import { Project } from '../../../entities/project'
import { edgesOf } from '../../../entities/edge'
import { WorldPoint } from '../../../entities/world-point'
import { Line } from '../../../entities/line'
import { Viewpoint } from '../../../entities/viewpoint'
import { ImagePoint } from '../../../entities/imagePoint'
import { VanishingLine } from '../../../entities/vanishing-line'
import { CoplanarPointsConstraint } from '../../../entities/constraints/coplanar-points-constraint'
import { DistanceConstraint } from '../../../entities/constraints/distance-constraint'

// VanishingLine ids come from nanoid, which needs getRandomValues
Object.assign(globalThis.crypto, { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) })

function addClick(project: Project, imagePoint: ImagePoint): void {
  (imagePoint.viewpoint as Viewpoint).addImagePoint(imagePoint)
  project.addImagePoint(imagePoint)
}

function buildProject(): Project {
  const project = Project.create('Counts')
  const origin = WorldPoint.create('O', { lockedXyz: [0, 0, 0] })
  const onX = WorldPoint.create('X', { lockedXyz: [5, null, null] })
  const free = WorldPoint.create('A', { lockedXyz: [null, null, null] })
  const free2 = WorldPoint.create('B', { lockedXyz: [null, null, null] })
  const points = [origin, onX, free, free2]
  points.forEach(point => project.addWorldPoint(point))

  // Along X from the origin: y and z of onX are inferred, so it is fully constrained but not locked
  project.addLine(Line.create('L1', origin, onX, { direction: 'x', targetLength: 5 }))
  project.addLine(Line.create('L2', free, free2))

  const viewpoints = ['V1', 'V2'].map(name => Viewpoint.create(name, `${name}.jpg`, '', 100, 100))
  viewpoints.forEach(viewpoint => {
    project.addViewpoint(viewpoint)
    addClick(project, ImagePoint.create(origin, viewpoint, 10, 10))
  })
  const corner = ImagePoint.create(free, viewpoints[0], 20, 20)
  corner.setPosition(20, 20, [{ from: { u: 30, v: 20 }, to: { u: 60, v: 20 } }, { from: { u: 20, v: 30 }, to: { u: 20, v: 60 } }])
  addClick(project, corner)
  Array.from(project.lines)[1].clicks.add(viewpoints[1], 30, 30)
  VanishingLine.create(viewpoints[0], 'x', { u: 0, v: 0 }, { u: 50, v: 5 })
  VanishingLine.create(viewpoints[1], 'z', { u: 0, v: 0 }, { u: 5, v: 50 })

  project.addConstraint(CoplanarPointsConstraint.create('C', points))
  project.addConstraint(DistanceConstraint.create('D', free, free2, 2))
  return project
}

const rowTexts = () =>
  Array.from(document.querySelectorAll('.entities-menu-dropdown button')).map(row =>
    Array.from(row.querySelectorAll('span')).map(span => span.textContent)
  )

describe('EntitiesMenu', () => {
  it('shows the counts per entity type', () => {
    render(<EntitiesMenu project={buildProject()} onEntityPopupOpen={jest.fn()} />)
    expect(rowTexts()).toEqual([])
    fireEvent.click(screen.getByText('Entities'))
    expect(rowTexts()).toEqual([
      ['World Points', '1 locked, 2 fully constrained', '4'],
      ['Image Points', 'in 2 images', '3'],
      ['Lines', '1 with direction, 1 with length', '2'],
      ['Edges', '1 along lines, 1 at corners', '2'],
      ['Vanishing Lines', 'X 1, Y 0, Z 1', '2'],
      ['Markers', '0 anchored', '0'],
      ['Circles', '0 with known diameter', '0'],
      ['Rectangles', '0'],
      ['Coplanar Constraints', '1'],
      ['Constraints', '1']
    ])
  })

  it('updates the counts while open', () => {
    const project = buildProject()
    render(<EntitiesMenu project={project} onEntityPopupOpen={jest.fn()} />)
    fireEvent.click(screen.getByText('Entities'))
    act(() => {
      project.addWorldPoint(WorldPoint.create('N', { lockedXyz: [1, 2, 3] }))
      const [viewpoint] = Array.from(project.viewpoints)
      addClick(project, ImagePoint.create(Array.from(project.worldPoints)[1], viewpoint, 30, 30))
    })
    expect(rowTexts()[0]).toEqual(['World Points', '2 locked, 3 fully constrained', '5'])
    expect(rowTexts()[1]).toEqual(['Image Points', 'in 2 images', '4'])
  })

  it('opens the list of the clicked row and closes', () => {
    const project = buildProject()
    const onEntityPopupOpen = jest.fn()
    render(<EntitiesMenu project={project} onEntityPopupOpen={onEntityPopupOpen} />)
    ENTITY_KIND_NAMES.forEach(kind => {
      fireEvent.click(screen.getByText('Entities'))
      fireEvent.click(screen.getByText(entityKind(kind).label))
      expect(rowTexts()).toEqual([])
    })
    expect(onEntityPopupOpen.mock.calls.map(([popup]) => popup)).toEqual(ENTITY_KIND_NAMES)
  })

  it('closes on a click outside', () => {
    render(<EntitiesMenu project={buildProject()} onEntityPopupOpen={jest.fn()} />)
    fireEvent.click(screen.getByText('Entities'))
    fireEvent.mouseDown(document.body)
    expect(rowTexts()).toEqual([])
  })
})

describe('EntityStatusBar', () => {
  it('shows the count of every kind, with the selected ones', () => {
    const project = buildProject()
    render(
      <EntityStatusBar
        project={project}
        selection={new EntitySelection([...Array.from(project.worldPoints).slice(0, 2), edgesOf(project)[0]])}
        mousePosition={null}
        onEntityPopupOpen={jest.fn()}
      />
    )
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual([
      'WP4(2)', 'IP3', 'Lines2', 'Edges2(1)', 'VL2', 'Markers0', 'Circles0', 'Rects0', 'Coplanar1', 'Constraints1'
    ])
  })
})
