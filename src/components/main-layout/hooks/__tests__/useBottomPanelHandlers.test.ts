import { renderHook } from '@testing-library/react'
import { Project } from '../../../../entities/project/Project'
import { Viewpoint } from '../../../../entities/viewpoint/Viewpoint'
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

  const { result } = renderHook(() => useBottomPanelHandlers({
    project,
    deleteLine: ops.deleteLine,
    deleteConstraint: ops.deleteConstraint,
    deleteWorldPoint: ops.deleteWorldPoint,
    deleteArucoMarker: ops.deleteArucoMarker,
    deleteCircle: ops.deleteCircle,
    deleteImagePointFromViewpoint: ops.deleteImagePointFromViewpoint,
    handleEntityClick: noop,
    handleEditLineOpen: noop,
    setEntityPopup: noop,
    setEditingCoplanarConstraint: noop,
    setActiveTool: noop,
    closeWorldPointEdit: noop,
    saveProject: noop,
    worldViewRef: { current: null },
  }))
  return { project, vp1, vp2, wp, handlers: result.current }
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
