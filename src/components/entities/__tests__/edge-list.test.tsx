import { act, fireEvent, screen } from '@testing-library/react'
import { Edge } from '../../../entities/edge'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'
import { useDomainOperations } from '../../../hooks/useDomainOperations'
import { deleteEntities } from '../deletion'
import { listRows, renderList } from './list-test-helpers'

function buildProject() {
  const project = Project.create('P')
  const ops = useDomainOperations(project, () => {})
  const viewpoint = Viewpoint.create('V', 'v.jpg', '', 100, 100)
  project.addViewpoint(viewpoint)
  const [a, b] = ['A', 'B'].map(name => ops.createWorldPoint(name, [0, 0, 0]))
  ops.addImagePointToWorldPoint(a, viewpoint, 20, 20, [{ from: { u: 0, v: 20 }, to: { u: 40, v: 20 } }, { from: { u: 20, v: 0 }, to: { u: 20, v: 40 } }])
  ops.addImagePointToWorldPoint(b, viewpoint, 80, 20)
  const line = ops.createLine(a, b, { name: 'Rim' })
  line.clicks.add(viewpoint, 30, 20)
  const [corner] = viewpoint.getImagePointsForWorldPoint(a)
  return { project, ops, viewpoint, a, line, lineEdge: Edge.ofLine(line, viewpoint), cornerEdge: Edge.ofCorner(corner) }
}

describe('edge list', () => {
  it('lists line edges and corners, follows new clicks and opens the tool', () => {
    const { project, viewpoint, line, lineEdge } = buildProject()
    const { context } = renderList('edge', project)
    expect(listRows()).toHaveLength(2)
    expect(listRows()[0].textContent).toContain('1 click')
    expect(listRows()[1].textContent).toContain('2 strokes')
    act(() => { line.clicks.add(viewpoint, 60, 20) })
    expect(listRows()[0].textContent).toContain('2 clicks')
    fireEvent.click(screen.getAllByTitle('Edit')[0])
    expect(context.editEdge).toHaveBeenCalledWith(lineEdge)
  })

  it('renames the line, not the image', () => {
    const { project, line } = buildProject()
    renderList('edge', project)
    const input = listRows()[0].querySelector<HTMLInputElement>('input.name-input')!
    expect(input.value).toBe('Rim')
    fireEvent.change(input, { target: { value: 'Lid' } })
    expect(line.name).toBe('Lid')
  })

  it('is deleted without its line or its corner point', () => {
    const { project, ops, viewpoint, a, line, lineEdge, cornerEdge } = buildProject()
    deleteEntities([lineEdge, cornerEdge], project, ops)
    renderList('edge', project)
    expect(listRows()).toHaveLength(0)
    expect(project.lines.has(line)).toBe(true)
    expect(viewpoint.getImagePointsForWorldPoint(a)).toHaveLength(1)
  })
})
