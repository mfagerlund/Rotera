import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { ArucoMarkersManager } from '../../ArucoMarkersManager'
import { createMarker } from '../../../calibration/apply-marker'
import { Project } from '../../../entities/project'

function openList() {
  const project = Project.create('P')
  const [first, second] = [1, 1].map(id => createMarker(project, id, 'floor', 'cm'))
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

const rows = () => Array.from(document.querySelectorAll('tbody tr'))

describe('ArucoMarkersManager', () => {
  it('lists each placement of a print with its size and whether it is the anchor', () => {
    openList()
    expect(rows().map(row => row.textContent)).toEqual([
      expect.stringContaining('15 cm0Anchor'),
      expect.stringContaining('15 cm0Solved')
    ])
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

  it('selects the clicked marker', () => {
    const { first, onSelectMarker } = openList()
    fireEvent.click(screen.getAllByText('5 cm')[0])
    expect(onSelectMarker).toHaveBeenCalledWith(first)
  })
})
