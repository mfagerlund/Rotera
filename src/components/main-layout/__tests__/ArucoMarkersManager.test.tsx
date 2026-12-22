import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { ArucoMarkersManager } from '../../ArucoMarkersManager'
import { createMarker } from '../../../calibration/apply-marker'
import { Project } from '../../../entities/project'

function openList() {
  const project = Project.create('P')
  project.worldUnit = 'cm'
  const [first, second] = [1, 1].map(id => createMarker(project, id, 5, 'floor'))
  const onSelectMarker = jest.fn()
  const onDeleteMarker = jest.fn()
  render(
    <ArucoMarkersManager
      isOpen
      onClose={jest.fn()}
      project={project}
      selectedMarkers={[]}
      onDeleteMarker={onDeleteMarker}
      onDeleteAllMarkers={jest.fn()}
      onSelectMarker={onSelectMarker}
    />
  )
  return { first, second, onSelectMarker, onDeleteMarker }
}

const sizeInputs = () => screen.getAllByRole('spinbutton') as HTMLInputElement[]
const rows = () => Array.from(document.querySelectorAll('tbody tr'))

describe('ArucoMarkersManager', () => {
  it('lists each placement of a print with its size and whether it is the anchor', () => {
    openList()
    expect(rows().map(row => row.textContent)).toEqual([
      expect.stringContaining('1 cm0Anchor'),
      expect.stringContaining('1 cm0Solved')
    ])
    expect(sizeInputs().map(input => input.value)).toEqual(['5', '5'])
  })

  it('renames in place, without selecting the row', () => {
    const { second, onSelectMarker } = openList()
    const input = screen.getAllByRole('textbox')[1] as HTMLInputElement
    fireEvent.click(input)
    fireEvent.change(input, { target: { value: 'On the lid' } })
    expect(second.name).toBe('On the lid')
    expect(input.value).toBe('On the lid')
    expect(onSelectMarker).not.toHaveBeenCalled()
  })

  it('takes a measured size when the field is left or Enter is pressed, without selecting the row', () => {
    const { first, second, onSelectMarker } = openList()
    const [anchorSize, secondSize] = sizeInputs()
    fireEvent.click(anchorSize)
    fireEvent.change(anchorSize, { target: { value: '4.9' } })
    expect(first.size).toBe(5)
    fireEvent.blur(anchorSize)
    expect(first.size).toBe(4.9)
    expect(first.corners[0].lockedXyz[0]).toBeCloseTo(-5.9)

    secondSize.focus()
    fireEvent.change(secondSize, { target: { value: '4.8' } })
    fireEvent.keyDown(secondSize, { key: 'Enter' })
    expect(second.size).toBe(4.8)
    expect(onSelectMarker).not.toHaveBeenCalled()
  })

  it('goes back to the old size when the typed one is not a length', () => {
    const { first } = openList()
    const [input] = sizeInputs()
    fireEvent.change(input, { target: { value: '0' } })
    fireEvent.blur(input)
    expect(first.size).toBe(5)
    expect(input.value).toBe('5')
  })

  it('takes an empty size as unknown, and says so for the anchor when nothing else gives the scale', () => {
    const { first, second } = openList()
    const [anchorSize, secondSize] = sizeInputs()
    fireEvent.change(anchorSize, { target: { value: '' } })
    fireEvent.blur(anchorSize)
    fireEvent.change(secondSize, { target: { value: '' } })
    fireEvent.blur(secondSize)
    expect([first.size, second.size]).toEqual([null, null])
    expect(anchorSize.value).toBe('')
    expect(rows().map(row => row.textContent)).toEqual([
      expect.stringContaining('Anchor, scale unknown'),
      expect.stringContaining('Solved')
    ])
  })

  it('selects the clicked marker', () => {
    const { first, onSelectMarker } = openList()
    fireEvent.click(screen.getByText('Anchor'))
    expect(onSelectMarker).toHaveBeenCalledWith(first)
  })
})
