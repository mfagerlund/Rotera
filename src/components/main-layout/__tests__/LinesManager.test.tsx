import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { LinesManager } from '../../LinesManager'
import { Line } from '../../../entities/line'
import { Project } from '../../../entities/project'
import { useDomainOperations } from '../../../hooks/useDomainOperations'
import { loadProject } from '../../../store/project-store'

describe('LinesManager', () => {
  it('writes the changes of the Edit Line popup to the line', () => {
    const project = Project.create('P')
    loadProject(project)
    const ops = useDomainOperations(project, () => {})
    const a = ops.createWorldPoint('A', [0, 0, 0])
    const b = ops.createWorldPoint('B', [0, 10, 0])
    const middle = ops.createWorldPoint('Middle', [0, 5, 0])
    const line = Line.create('L', a, b)
    project.addLine(line)
    render(
      <LinesManager
        isOpen
        onClose={jest.fn()}
        lines={new Map([['L', line]])}
        allWorldPoints={[a, b, middle]}
        onUpdateLine={ops.updateLine}
      />
    )

    fireEvent.click(screen.getByTitle('Edit'))
    fireEvent.change(screen.getByDisplayValue('L'), { target: { value: 'Axis' } })
    const selects = screen.getAllByRole<HTMLSelectElement>('combobox')
    const addPoint = selects[selects.length - 1]
    const option = Array.from(addPoint.options).find(o => o.textContent === 'Middle')!
    fireEvent.change(addPoint, { target: { value: option.value } })
    fireEvent.click(screen.getByRole('button', { name: 'Update' }))

    expect(line.name).toBe('Axis')
    expect(Array.from(line.coincidentPoints)).toEqual([middle])
    expect(screen.queryByText(/^Edit Line/)).toBeNull()
  })
})
