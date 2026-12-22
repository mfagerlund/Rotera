import { act, fireEvent, render, screen } from '@testing-library/react'
import { Project } from '../../../entities/project'
import { Viewpoint } from '../../../entities/viewpoint'
import { useRectangleTool, type RectangleTool as RectangleToolState } from '../../../hooks/useRectangleTool'
import { RectangleTool } from '../../tools/RectangleTool'

describe('RectangleTool', () => {
  it('takes a custom size and a placement, and adds the rectangle on Enter', () => {
    const project = Project.create('P')
    project.worldUnit = 'cm'
    const viewpoint = Viewpoint.create('V', 'v.jpg', '', 200, 200)
    project.addViewpoint(viewpoint)
    let tool!: RectangleToolState
    const Host = () => {
      tool = useRectangleTool({ isActive: true, project, viewpoint, onCreated: () => {} })
      return <RectangleTool tool={tool} />
    }
    render(<Host />)

    fireEvent.change(screen.getByLabelText('Size'), { target: { value: 'custom' } })
    const width = screen.getByLabelText('Width')
    fireEvent.change(width, { target: { value: '50' } })
    fireEvent.blur(width)
    fireEvent.change(screen.getByLabelText('Lies on'), { target: { value: 'wall' } })
    for (const [u, v] of [[10, 10], [90, 10], [90, 60], [10, 60]]) {
      act(() => { tool.clickHandlers.press({ u, v }, 1); tool.clickHandlers.release() })
    }
    fireEvent.keyDown(window, { key: 'Enter' })

    expect(Array.from(project.worldPoints, point => point.lockedXyz)).toContainEqual([50, 29.7, 0])
    expect(screen.queryByLabelText('Lies on')).toBeNull()
    expect(screen.getByText(/^Click the top left corner/)).toBeTruthy()
  })
})
