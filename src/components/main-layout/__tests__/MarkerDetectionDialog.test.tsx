import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MarkerDetectionDialog } from '../../MarkerDetectionDialog'
import { detectMarkersInViewpoint, type MarkerCorners } from '../../../calibration/detect-markers'
import { Project, type WorldUnit } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'

jest.mock('../../../calibration/detect-markers', () => ({ detectMarkersInViewpoint: jest.fn() }))

const CORNERS: MarkerCorners = [{ u: 10, v: 10 }, { u: 90, v: 10 }, { u: 90, v: 90 }, { u: 10, v: 90 }]

/** Opens the dialog on a new photo in which the markers `ids` are found. */
async function openDialogOn(project: Project, ...ids: number[]) {
  jest.mocked(detectMarkersInViewpoint).mockResolvedValue(ids.map(id => ({ id, corners: CORNERS })))
  const viewpoint = Viewpoint.create('V', 'v.png', '', 1000, 800)
  project.addViewpoint(viewpoint)
  render(<MarkerDetectionDialog project={project} viewpoint={viewpoint} onClose={jest.fn()} />)
  const input = await screen.findByLabelText<HTMLInputElement>(`Size of ArUco ${ids[0]}`)
  const apply = screen.getByRole<HTMLButtonElement>('button', { name: /^Apply/ })
  return { project, input, apply }
}

function openDialog(worldUnit: WorldUnit, ...ids: number[]) {
  const project = Project.create('P')
  project.worldUnit = worldUnit
  return openDialogOn(project, ...ids)
}

describe('MarkerDetectionDialog', () => {
  it('suggests the printed size in the project unit and creates the marker with the measured one', async () => {
    const { project, input, apply } = await openDialog('mm', 1)
    expect(input.value).toBe('50')
    expect(input.parentElement?.textContent).toContain('mm')
    expect(screen.getByText(/measure the black square of your print/)).toBeTruthy()

    fireEvent.change(input, { target: { value: '48.5' } })
    fireEvent.click(apply)
    expect(Array.from(project.arucoMarkers)).toMatchObject([{ markerId: 1, size: 48.5, isAnchored: true }])
    expect(project.imagePoints.size).toBe(4)
  })

  it('takes a print of unknown size, but no size that is not a length', async () => {
    const { project, input, apply } = await openDialog('in', 77)
    expect(input.value).toBe('')
    expect(input.required).toBe(false)
    fireEvent.change(input, { target: { value: '0' } })
    expect(apply.disabled).toBe(true)
    fireEvent.change(input, { target: { value: '' } })
    expect(apply.disabled).toBe(false)
    fireEvent.click(apply)
    expect(Array.from(project.arucoMarkers)).toMatchObject([{ markerId: 77, size: null, isAnchored: true }])
  })

  it('does not take text that is not a number for an unknown size', async () => {
    const { input, apply } = await openDialog('cm', 1)
    // What a browser reports for "5e": no value, and a bad input
    Object.defineProperty(input, 'validity', { value: { badInput: true } })
    fireEvent.change(input, { target: { value: '' } })
    expect(apply.disabled).toBe(true)
  })

  it('says that a marker is square and what an empty size means', async () => {
    await openDialog('cm', 77)
    expect(screen.getByText(/scale is arbitrary until you give a size or a distance/)).toBeTruthy()
    expect(screen.getByText(/The marker is printed square/)).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it.each([true, false])('lets the markers of unknown size share one: %s', async share => {
    const { project, apply } = await openDialog('cm', 77, 78, 1)
    const checkbox = screen.getByRole<HTMLInputElement>('checkbox')
    expect(checkbox.checked).toBe(true)
    if (!share) fireEvent.click(checkbox)
    fireEvent.click(apply)
    const [first, second, sized] = project.arucoMarkers
    expect([first, second, sized].map(marker => marker.size)).toEqual([null, null, 5])
    expect(first.sameSizeMarkers).toEqual(share ? [second] : [])
    expect(sized.sameSizeMarkers).toEqual([])
  })

  it('shares the unknown size with a marker found in an earlier photo', async () => {
    const { project, apply } = await openDialog('cm', 77)
    fireEvent.click(apply)
    cleanup()
    const { apply: applyAgain } = await openDialogOn(project, 78)
    fireEvent.click(applyAgain)
    const [first, second] = project.arucoMarkers
    expect(second.sameSizeMarkers).toEqual([first])
  })
})
