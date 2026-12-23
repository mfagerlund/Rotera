import { fireEvent, screen } from '@testing-library/react'
import { Line } from '../../../entities/line'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'
import { WorldPoint } from '../../../entities/world-point'
import { renderList } from './list-test-helpers'

describe('line list', () => {
  it('lists the edge clicks per image, and opens the editor or the edge tool on a line', () => {
    const project = Project.create('P')
    const line = Line.create('L', WorldPoint.create('A'), WorldPoint.create('B'))
    project.addLine(line)
    const [left, right] = ['left', 'right'].map(name => Viewpoint.create(name, `${name}.jpg`, '', 100, 100))
    line.clicks.add(left, 10, 10)
    line.clicks.add(left, 90, 10)
    line.clicks.add(right, 10, 20)
    const { context } = renderList('line', project)

    expect(screen.getByText('3 in 2').title).toBe('left: 2\nright: 1')
    fireEvent.click(screen.getByTitle('Mark edge'))
    expect(context.markEdge).toHaveBeenCalledWith(line)
    fireEvent.click(screen.getByTitle('Edit'))
    expect(context.editLine).toHaveBeenCalledWith(line)
  })
})
