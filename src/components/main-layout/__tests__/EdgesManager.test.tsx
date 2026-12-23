import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EdgesManager } from '../../EdgesManager'
import { Edge, edgesOf } from '../../../entities/edge'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'
import { useDomainOperations } from '../../../hooks/useDomainOperations'

function openList() {
  const project = Project.create('P')
  const ops = useDomainOperations(project, () => {})
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 100, 100)
  project.addViewpoint(viewpoint)
  const [a, b] = ['A', 'B'].map(name => ops.createWorldPoint(name, [0, 0, 0]))
  ops.addImagePointToWorldPoint(a, viewpoint, 20, 20, [{ from: { u: 0, v: 20 }, to: { u: 40, v: 20 } }, { from: { u: 20, v: 0 }, to: { u: 20, v: 40 } }])
  ops.addImagePointToWorldPoint(b, viewpoint, 80, 20)
  const line = ops.createLine(a, b, { name: 'Rim' })
  line.clicks.add(viewpoint, 30, 20)
  const lineEdge = Edge.ofLine(line, viewpoint)
  const onSelectEdge = jest.fn()
  render(
    <EdgesManager
      isOpen
      onClose={jest.fn()}
      project={project}
      selectedEdges={[lineEdge]}
      onEditEdge={jest.fn()}
      onDeleteEdge={ops.deleteEdge}
      onDeleteAllEdges={jest.fn()}
      onSelectEdge={onSelectEdge}
    />
  )
  return { project, viewpoint, a, line, lineEdge, onSelectEdge }
}

const rows = () => Array.from(document.querySelectorAll('tbody tr'))

describe('EdgesManager', () => {
  it('lists line edges and corners, follows new clicks and marks the selected one', () => {
    const { viewpoint, line } = openList()
    expect(rows().map(row => row.textContent)).toEqual([
      expect.stringContaining('Line edgeV1 clicks'), expect.stringContaining('CornerV2 strokes')
    ])
    expect(rows().map(row => row.className.includes('selected'))).toEqual([true, false])
    act(() => { line.clicks.add(viewpoint, 60, 20) })
    expect(rows()[0].textContent).toContain('2 clicks')
  })

  it('renames the line, and selects on a click in the row', () => {
    const { line, lineEdge, onSelectEdge } = openList()
    fireEvent.change(screen.getByLabelText('Name of Rim @ V'), { target: { value: 'Lid' } })
    expect(line.name).toBe('Lid')
    expect(onSelectEdge).not.toHaveBeenCalled()
    fireEvent.click(rows()[0])
    expect(onSelectEdge).toHaveBeenCalledWith(lineEdge)
  })

  it('deletes after a question, keeping the line and the corner point', async () => {
    const { project, viewpoint, a, line } = openList()
    for (const left of [1, 0]) {
      fireEvent.click(rows()[0].querySelector('button[title*="elete"]')!)
      fireEvent.click(await screen.findByTitle('Yes'))
      await waitFor(() => expect(edgesOf(project)).toHaveLength(left))
    }
    expect(project.lines.has(line)).toBe(true)
    expect(viewpoint.getImagePointsForWorldPoint(a)).toHaveLength(1)
    expect(screen.getByText(/No edges yet/)).toBeTruthy()
  })
})
