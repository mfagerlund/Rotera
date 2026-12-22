import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MarkerDetectionDialog } from '../../MarkerDetectionDialog'
import { detectMarkersInViewpoint, type DetectedMarker, type MarkerCorners } from '../../../calibration/detect-markers'
import { Project, type WorldUnit } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'

jest.mock('../../../calibration/detect-markers', () => ({ detectMarkersInViewpoint: jest.fn() }))

const CORNERS: MarkerCorners = [{ u: 10, v: 10 }, { u: 90, v: 10 }, { u: 90, v: 90 }, { u: 10, v: 90 }]

async function openDialog(worldUnit: WorldUnit, id: number, others: DetectedMarker[] = []) {
  jest.mocked(detectMarkersInViewpoint).mockResolvedValue([{ id, dictionary: 'ARUCO', corners: CORNERS }, ...others])
  const project = Project.create('P')
  project.worldUnit = worldUnit
  const viewpoint = Viewpoint.create('V', 'v.png', '', 1000, 800)
  project.addViewpoint(viewpoint)
  render(<MarkerDetectionDialog project={project} viewpoint={viewpoint} onClose={jest.fn()} />)
  const [input] = await screen.findAllByLabelText<HTMLInputElement>(`Size of ArUco ${id}`)
  const apply = screen.getByRole<HTMLButtonElement>('button', { name: /^Apply/ })
  return { project, input, apply }
}

describe('MarkerDetectionDialog', () => {
  it('starts without a size, and fills in the one of the Rotera sheet on request', async () => {
    const { project, input, apply } = await openDialog('mm', 1)
    expect(input.value).toBe('')
    expect(input.parentElement?.textContent).toContain('mm')
    expect(screen.getByText(/Leave empty if you can't measure it/)).toBeTruthy()
    expect(screen.getByText(/Without a size/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Rotera sheet printed at 100 %: 5 cm' }))
    expect(input.value).toBe('50')
    expect(screen.queryByText(/Without a size/)).toBeNull()

    fireEvent.change(input, { target: { value: '48.5' } })
    fireEvent.click(apply)
    expect(Array.from(project.arucoMarkers)).toMatchObject([{ markerId: 1, size: 48.5, isAnchored: true }])
    expect(project.imagePoints.size).toBe(4)
  })

  it('creates a marker of unknown size when the field is left empty', async () => {
    const { project, input, apply } = await openDialog('in', 77)
    expect(screen.queryByRole('button', { name: /Rotera sheet/ })).toBeNull()
    fireEvent.change(input, { target: { value: '0' } })
    expect(apply.disabled).toBe(true)
    fireEvent.change(input, { target: { value: '' } })
    expect(apply.disabled).toBe(false)
    fireEvent.click(apply)
    expect(Array.from(project.arucoMarkers)).toMatchObject([{ markerId: 77, size: null, isAnchored: true }])
  })

  it('takes a typed size over to the other prints of unknown size', async () => {
    const { project, input, apply } = await openDialog('mm', 1, [
      { id: 1, dictionary: 'DICT_5X5_100', corners: CORNERS },
      { id: 8, dictionary: 'DICT_5X5_100', corners: CORNERS },
      { id: 9, dictionary: 'DICT_5X5_100', corners: CORNERS },
    ])
    const [, foreign] = screen.getAllByLabelText<HTMLInputElement>('Size of ArUco 1')
    const nine = screen.getByLabelText<HTMLInputElement>('Size of ArUco 9')
    expect(foreign.value).toBe('')

    fireEvent.change(nine, { target: { value: '25' } })
    fireEvent.change(foreign, { target: { value: '30' } })
    expect(input.value).toBe('')
    fireEvent.click(apply)
    expect(Array.from(project.arucoMarkers, m => m.size)).toEqual([null, 30, 30, 25])
  })
})
