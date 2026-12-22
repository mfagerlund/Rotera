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
      expect.stringMatching(/1 cm.*0Anchor/),
      expect.stringMatching(/1 cm.*0Solved/)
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

  it('takes an empty size as unknown', () => {
    const { first } = openList()
    const [input] = sizeInputs()
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    expect(first.size).toBeNull()
    expect(input.value).toBe('')
    expect(input.placeholder).toBe('unknown')
  })

  it('does not take text that is not a number for an unknown size', () => {
    const { first } = openList()
    const [input] = sizeInputs()
    const size = first.size
    Object.defineProperty(input, 'validity', { value: { badInput: true } })
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    expect(size).not.toBeNull()
    expect(first.size).toBe(size)
  })

  it('lets a marker share its size with another, and have its own again', () => {
    const { first, second, onSelectMarker } = openList()
    const select = screen.getAllByRole<HTMLSelectElement>('combobox')[1]
    fireEvent.click(select)
    fireEvent.change(select, { target: { value: '0' } })
    expect(second.sameSizeMarkers).toEqual([first])
    const [input] = sizeInputs()
    fireEvent.change(input, { target: { value: '4.9' } })
    fireEvent.blur(input)
    expect(second.size).toBe(4.9)

    fireEvent.change(select, { target: { value: '-1' } })
    expect(second.sameSizeMarkers).toEqual([])
    expect(onSelectMarker).not.toHaveBeenCalled()
  })

  it('selects the clicked marker', () => {
    const { first, onSelectMarker } = openList()
    fireEvent.click(screen.getByText('Anchor'))
    expect(onSelectMarker).toHaveBeenCalledWith(first)
  })
})
