import { renderHook } from '@testing-library/react'
import { Project } from '../../../../entities/project/Project'
import { Viewpoint } from '../../../../entities/viewpoint/Viewpoint'
import { Edge } from '../../../../entities/edge'
import { useDomainOperations } from '../../../../hooks/useDomainOperations'
import { useBottomPanelHandlers } from '../useBottomPanelHandlers'

const noop = () => {}

function setup() {
  const project = Project.create('Test')
  const ops = useDomainOperations(project, noop)
  const vp1 = Viewpoint.create('VP1', 'vp1.jpg', 'url1', 100, 100)
  const vp2 = Viewpoint.create('VP2', 'vp2.jpg', 'url2', 100, 100)
  const wp = ops.createWorldPoint('WP', [0, 0, 0])
  ops.addImagePointToWorldPoint(wp, vp1, 10, 10)
  ops.addImagePointToWorldPoint(wp, vp2, 10, 10)

  const handleEntityClick = jest.fn()
  const setActiveTool = jest.fn()
  const setCurrentViewpoint = jest.fn()
  const { result } = renderHook(() => useBottomPanelHandlers({
    project,
    deleteLine: ops.deleteLine,
    deleteConstraint: ops.deleteConstraint,
    deleteWorldPoint: ops.deleteWorldPoint,
    deleteArucoMarker: ops.deleteArucoMarker,
    deleteCircle: ops.deleteCircle,
    deleteEdge: ops.deleteEdge,
    deleteImagePointFromViewpoint: ops.deleteImagePointFromViewpoint,
    handleEntityClick,
    handleEditLineOpen: noop,
    setEntityPopup: noop,
    setEditingCoplanarConstraint: noop,
    setActiveTool,
    setCurrentViewpoint,
    closeWorldPointEdit: noop,
    worldViewRef: { current: null },
  }))
  return { project, ops, vp1, vp2, wp, handlers: result.current, handleEntityClick, setActiveTool, setCurrentViewpoint }
}

describe('image point deletion from the panel', () => {
  test('one image point leaves the project, its viewpoint and its world point', () => {
    const { project, vp1, vp2, wp, handlers } = setup()

    handlers.handleDeleteImagePoint({ worldPoint: wp, viewpoint: vp1 })

    expect(project.imagePoints.size).toBe(1)
    expect(vp1.imagePoints.size).toBe(0)
    expect(vp2.imagePoints.size).toBe(1)
    expect(wp.imagePoints.size).toBe(1)
  })

  test('all image points leave the project and every viewpoint', () => {
    const { project, vp1, vp2, wp, handlers } = setup()

    handlers.handleDeleteAllImagePoints()

    expect(project.imagePoints.size).toBe(0)
    expect(vp1.imagePoints.size).toBe(0)
    expect(vp2.imagePoints.size).toBe(0)
    expect(wp.imagePoints.size).toBe(0)
  })
})

describe('edges from the panel', () => {
  test('selecting shows the image; editing opens the tool on the line; delete all keeps the endpoints', () => {
    const { project, ops, vp1, vp2, wp, handlers, handleEntityClick, setActiveTool, setCurrentViewpoint } = setup()
    const line = ops.createLine(wp, ops.createWorldPoint('B', [1, 0, 0]))
    line.clicks.add(vp2, 10, 20)
    const edge = Edge.ofLine(line, vp2)

    handlers.handleSelectEdge(edge)
    expect(setCurrentViewpoint).toHaveBeenLastCalledWith(vp2)
    expect(handleEntityClick).toHaveBeenLastCalledWith(edge, false, false)

    handlers.handleEditEdge(edge)
    expect(handleEntityClick).toHaveBeenLastCalledWith(line, false, false)
    expect(setActiveTool).toHaveBeenLastCalledWith('edge')

    project.addViewpoint(vp1)
    project.addViewpoint(vp2)
    handlers.handleDeleteAllEdges()
    expect(edge.exists).toBe(false)
    expect(project.lines.has(line)).toBe(true)
  })
})
