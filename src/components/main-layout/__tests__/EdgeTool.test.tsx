import { fireEvent, render, screen } from '@testing-library/react'
import { Line } from '../../../entities/line'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'
import { WorldPoint } from '../../../entities/world-point'
import type { EdgeTool as EdgeToolState } from '../../../hooks/useEdgeTool'
import { EdgeTool } from '../../tools/EdgeTool'

describe('EdgeTool', () => {
  it('lists an unnamed line by its ends, counts its clicks here and sets its direction', () => {
    const project = Project.create('P')
    const viewpoint = Viewpoint.create('V', 'v.jpg', '', 100, 100)
    const line = Line.create('', WorldPoint.create('A', { lockedXyz: [null, null, null] }), WorldPoint.create('B', { lockedXyz: [null, null, null] }))
    project.addLine(line)
    line.clicks.add(viewpoint, 10, 10)
    const tool: EdgeToolState = {
      project, viewpoint, line, onSelect: jest.fn(), ends: [null, null], setEnds: jest.fn(), message: null,
      clickHandlers: { press: jest.fn(), drag: jest.fn(), release: jest.fn(), removeAt: jest.fn() }
    }
    render(<EdgeTool tool={tool} />)

    expect(screen.getByRole('option', { name: 'A - B' })).toBeTruthy()
    expect(screen.getByText(/^1 click in this image/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Direction'), { target: { value: 'x' } })
    expect(line.direction).toBe('x')
  })
})
