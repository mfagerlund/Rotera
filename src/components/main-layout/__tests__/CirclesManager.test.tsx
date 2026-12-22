import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { CirclesManager } from '../../CirclesManager'
import { CircleTool } from '../../tools/CircleTool'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'
import { useDomainOperations } from '../../../hooks/useDomainOperations'

function cylinder() {
  const project = Project.create('P')
  project.worldUnit = 'mm'
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 100, 100)
  project.addViewpoint(viewpoint)
  const ops = useDomainOperations(project, () => {})
  const first = ops.createCircle(null)
  const second = ops.addOtherEnd(first)
  return { project, viewpoint, first, second }
}

function openList() {
  const made = cylinder()
  const onSelectCircle = jest.fn()
  render(
    <CirclesManager
      isOpen
      onClose={jest.fn()}
      project={made.project}
      selectedCircles={[]}
      onEditCircle={jest.fn()}
      onDeleteCircle={jest.fn()}
      onDeleteAllCircles={jest.fn()}
      onSelectCircle={onSelectCircle}
    />
  )
  return { ...made, onSelectCircle }
}

const diameters = () => screen.getAllByRole('spinbutton') as HTMLInputElement[]
const rows = () => Array.from(document.querySelectorAll('tbody tr'), row => row.textContent)

describe('CirclesManager', () => {
  it('lists the clicks and the axis, and follows new clicks', () => {
    const { first, viewpoint } = openList()
    expect(rows()[0]).toContain('C1 axis0 in 0Unsolved')
    act(() => { first.clicks.add(viewpoint, 1, 2) })
    expect(rows()[0]).toContain('C1 axis1 in 1Unsolved')
  })

  it('takes one diameter for both ends, and forgets it when emptied', () => {
    const { first, second, onSelectCircle } = openList()
    fireEvent.change(diameters()[1], { target: { value: '66' } })
    fireEvent.blur(diameters()[1])
    expect(first.knownRadius).toBe(33)
    expect(second.knownRadius).toBeNull()
    expect(diameters().map(input => input.value)).toEqual(['66', '66'])
    fireEvent.change(diameters()[0], { target: { value: '' } })
    fireEvent.blur(diameters()[0])
    expect(first.knownRadius).toBeNull()
    expect(onSelectCircle).not.toHaveBeenCalled()
  })
})

describe('CircleTool panel', () => {
  it('sets axis and size of the circle that takes the clicks', () => {
    const { project, viewpoint, first, second } = cylinder()
    const onSelect = jest.fn()
    render(
      <CircleTool
        tool={{
          project, viewpoint, circle: second, center: null, onSelect, addOtherEnd: jest.fn(),
          clickHandlers: { press: jest.fn(), drag: jest.fn(), release: jest.fn(), removeAt: jest.fn() }
        }}
      />
    )
    fireEvent.change(screen.getByLabelText('Same size as'), { target: { value: '-1' } })
    expect(second.sameRadiusAs).toBeNull()
    fireEvent.change(screen.getByLabelText('Axis'), { target: { value: 'z' } })
    expect(second.normalAlong).toBe('z')
    fireEvent.change(screen.getByLabelText('Circle'), { target: { value: '0' } })
    expect(onSelect).toHaveBeenCalledWith(first)
  })
})

it('gives a circle the pixel error of its clicks once they are solved', () => {
  const { first, viewpoint } = cylinder()
  const [a, b] = [first.clicks.add(viewpoint, 10, 10), first.clicks.add(viewpoint, 20, 10)]
  expect(first.clicks.rmsPixels).toBeNull()
  a.lastResiduals = [3, 4]
  b.lastResiduals = [0, 5]
  expect(first.clicks.rmsPixels).toBeCloseTo(5)
})
