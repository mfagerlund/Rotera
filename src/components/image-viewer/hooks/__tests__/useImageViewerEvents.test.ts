import { useRef } from 'react'
import { act, renderHook } from '@testing-library/react'
import { usePrecisionMode } from '../../../../hooks/usePrecisionMode'
import type { CurveClickHandlers } from '../../../../hooks/useCurveClicks'
import { Edge } from '../../../../entities/edge'
import type { EdgeSegment } from '../../../../entities/imagePoint'
import { Viewpoint } from '../../../../entities/viewpoint'
import { useImageTransform } from '../useImageTransform'
import { useImageViewerEvents } from '../useImageViewerEvents'
import { useImageViewerState } from '../useImageViewerState'
import type { AxisEdgePart, UseSelectionManagerReturn } from '../useSelectionManager'

jest.mock('../../../../services/storage/images', () => ({ loadImageUrl: async () => null }))

const RECT = { left: 40, top: 30 }
const VIEWS = [
  { name: '1x', scale: 1, offset: { x: 0, y: 0 } },
  { name: '4x', scale: 4, offset: { x: -600, y: -400 } },
  { name: '4x, panned', scale: 4, offset: { x: -833.5, y: -211.25 } }
]

const nothingNearby = {
  findNearbyPoint: () => undefined,
  findNearbyLine: () => null,
  findNearbyEdge: () => null,
  findNearbyEntity: () => null,
  findNearbyAxisEdgePart: () => null
} as Partial<UseSelectionManagerReturn> as UseSelectionManagerReturn

interface Tools {
  onEdgeStroke?: (stroke: EdgeSegment, searchRadius: number) => void
  onCornerClick?: (at: { u: number; v: number }, searchRadius: number) => void
  curveClickTool?: CurveClickHandlers
  /** What of an edge along an axis is under the pointer */
  underPointer?: AxisEdgePart
}

/** The image view's mouse handling over a 1000x500 photo, at a given zoom and pan */
function renderEvents(view: typeof VIEWS[number], { underPointer, ...tools }: Tools) {
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => ({ ...RECT, width: 800, height: 600 }) as DOMRect
  const image = Viewpoint.create('photo', 'photo.jpg', 'hash', 1000, 500)
  const img = new Image(1000, 500)
  const selectionManager: UseSelectionManagerReturn = underPointer
    ? { ...nothingNearby, findNearbyEntity: () => underPointer.edge, findNearbyAxisEdgePart: () => underPointer }
    : nothingNearby
  const noPoint = { active: false, worldPoint: null }

  const { result } = renderHook(() => {
    const canvasRef = useRef(canvas)
    const state = useImageViewerState()
    const { imageViewerState } = state
    const transform = useImageTransform({
      canvasRef,
      containerRef: useRef(null),
      imageRef: useRef(img),
      scale: imageViewerState.scale,
      setScale: imageViewerState.setScale,
      offset: imageViewerState.offset,
      setOffset: imageViewerState.setOffset,
      imageLoaded: false,
      setImageLoaded: () => {},
      image,
      selectedPoints: [],
      worldPoints: new Set()
    })
    const events = useImageViewerEvents({
      ...state,
      canvasRef,
      selectionManager,
      transform,
      precisionMode: usePrecisionMode(transform.imageToCanvasCoords),
      placementMode: noPoint,
      isPointCreationActive: false,
      isLoopTraceActive: false,
      isAxisEdgeActive: false,
      onPointClick: () => {},
      onEntityClick: () => {},
      onEntityHover: () => {},
      ...tools
    })
    return { events, state }
  })
  act(() => {
    result.current.state.imageViewerState.setScale(view.scale)
    result.current.state.imageViewerState.setOffset(view.offset)
  })

  /** A mouse event over an image position */
  const at = (u: number, v: number, init: { button?: number; ctrlKey?: boolean; detail?: number } = {}) => ({
    clientX: u * view.scale + view.offset.x + RECT.left,
    clientY: v * view.scale + view.offset.y + RECT.top,
    button: 0,
    ctrlKey: false,
    shiftKey: false,
    detail: 1,
    preventDefault: () => {},
    ...init
  }) as React.MouseEvent

  return {
    down: (...position: Parameters<typeof at>) => act(() => result.current.events.handleMouseDown(at(...position))),
    move: (...position: Parameters<typeof at>) => act(() => result.current.events.handleMouseMove(at(...position))),
    up: (...position: Parameters<typeof at>) => act(() => result.current.events.handleMouseUp(at(...position))),
    holdShift: () => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })) }),
    strokeStart: () => result.current.state.axisEdgeDragState.edgeStrokeStart
  }
}

describe.each(VIEWS)('edge tools at $name', view => {
  test('a click along an edge lands under the pointer', () => {
    const press = jest.fn()
    const mouse = renderEvents(view, { curveClickTool: { press, drag: jest.fn(), release: jest.fn(), removeAt: jest.fn() } })

    mouse.move(260, 150)
    mouse.down(260, 150)

    expect(press.mock.calls[0][0].u).toBeCloseTo(260)
    expect(press.mock.calls[0][0].v).toBeCloseTo(150)
  })

  test('with Shift, a click along an edge lands at the slowed position the loupe shows', () => {
    const press = jest.fn()
    const mouse = renderEvents(view, { curveClickTool: { press, drag: jest.fn(), release: jest.fn(), removeAt: jest.fn() } })

    mouse.holdShift()
    mouse.move(260, 150)
    mouse.move(270, 160)
    mouse.down(270, 160)

    expect(press.mock.calls[0][0].u).toBeCloseTo(261.2)
    expect(press.mock.calls[0][0].v).toBeCloseTo(151.2)
  })

  test('a stroke runs from where it was pressed to where it was released', () => {
    const onEdgeStroke = jest.fn()
    const mouse = renderEvents(view, { onEdgeStroke })

    mouse.down(230, 130)
    mouse.move(280, 170)
    mouse.up(280, 170)

    const [stroke] = onEdgeStroke.mock.calls[0]
    expect(stroke.from.u).toBeCloseTo(230)
    expect(stroke.from.v).toBeCloseTo(130)
    expect(stroke.to.u).toBeCloseTo(280)
    expect(stroke.to.v).toBeCloseTo(170)
  })

  test('with Shift, a stroke ends at the slowed position', () => {
    const onEdgeStroke = jest.fn()
    const mouse = renderEvents(view, { onEdgeStroke })

    mouse.down(230, 130)
    mouse.move(280, 170)
    mouse.holdShift()
    mouse.move(280, 170)
    mouse.move(290, 180)
    mouse.up(290, 180)

    const [stroke] = onEdgeStroke.mock.calls[0]
    expect(stroke.to.u).toBeCloseTo(281.2)
    expect(stroke.to.v).toBeCloseTo(171.2)
  })

  test('a double click in place asks for the corner there, a single click starts a stroke', () => {
    const onEdgeStroke = jest.fn()
    const onCornerClick = jest.fn()
    const mouse = renderEvents(view, { onEdgeStroke, onCornerClick })

    mouse.down(230, 130)
    mouse.up(230, 130)
    expect(onCornerClick).not.toHaveBeenCalled()
    expect(mouse.strokeStart()).not.toBeNull()

    mouse.down(230, 130, { detail: 2 })
    mouse.up(230, 130, { detail: 2 })
    expect(onCornerClick).toHaveBeenCalledTimes(1)
    expect(onCornerClick.mock.calls[0][0].u).toBeCloseTo(230)
    expect(onCornerClick.mock.calls[0][0].v).toBeCloseTo(130)
    expect(onEdgeStroke).not.toHaveBeenCalled()
    expect(mouse.strokeStart()).toBeNull()
  })

  test('panning between the two ends of a stroke does not end it', () => {
    const onEdgeStroke = jest.fn()
    const mouse = renderEvents(view, { onEdgeStroke })

    mouse.down(230, 130)
    mouse.up(230, 130)
    mouse.down(260, 150, { ctrlKey: true })
    mouse.move(290, 150)
    mouse.up(290, 150, { ctrlKey: true })

    expect(onEdgeStroke).not.toHaveBeenCalled()
    expect(mouse.strokeStart()).not.toBeNull()
  })

  test.each([
    ['from', { from: { u: 220, v: 140 }, to: { u: 300, v: 150 } }],
    ['to', { from: { u: 200, v: 130 }, to: { u: 320, v: 160 } }],
    ['whole', { from: { u: 220, v: 140 }, to: { u: 320, v: 160 } }]
  ] as const)('dragging an edge along an axis by its %s moves that', (part, moved) => {
    const image = Viewpoint.create('photo', 'photo.jpg', 'hash', 1000, 500)
    const stroke = image.addAxisStroke('x', { from: { u: 200, v: 130 }, to: { u: 300, v: 150 } })
    const mouse = renderEvents(view, { underPointer: { edge: Edge.ofAxis(stroke, image), part } })

    mouse.down(250, 140)
    mouse.move(260, 145) // starts the drag
    mouse.move(270, 150)
    mouse.up(270, 150)
    mouse.move(290, 190)

    for (const end of ['from', 'to'] as const) {
      expect(stroke.segment[end].u).toBeCloseTo(moved[end].u)
      expect(stroke.segment[end].v).toBeCloseTo(moved[end].v)
    }
  })
})
