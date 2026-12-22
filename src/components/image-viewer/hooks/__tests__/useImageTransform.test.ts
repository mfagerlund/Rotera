import { useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { Viewpoint } from '../../../../entities/viewpoint'
import type { CanvasOffset } from '../../types'
import { useImageTransform } from '../useImageTransform'

jest.mock('../../../../services/storage/images', () => ({ loadImageUrl: async () => null }))

const IMAGE = { width: 1000, height: 500 }
const originalResizeObserver = global.ResizeObserver
let notifyResize: () => void

beforeEach(() => {
  global.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      notifyResize = () => callback([], this)
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

afterEach(() => {
  global.ResizeObserver = originalResizeObserver
})

/** The image view with a loaded 1000x500 photo in an 800x600 panel */
function renderView() {
  const canvas = document.createElement('canvas')
  const container = document.createElement('div')
  const img = new Image(IMAGE.width, IMAGE.height)
  const viewpoint = Viewpoint.create('photo', 'photo.jpg', 'hash', IMAGE.width, IMAGE.height)
  const refs = { canvasRef: { current: canvas }, containerRef: { current: container }, imageRef: { current: img } }
  const setSize = (width: number, height: number) => {
    container.getBoundingClientRect = () => ({ width, height }) as DOMRect
  }
  setSize(800, 600)

  const { result } = renderHook(() => {
    const [scale, setScale] = useState(1)
    const [offset, setOffset] = useState<CanvasOffset>({ x: 0, y: 0 })
    const [imageLoaded, setImageLoaded] = useState(false)
    const transform = useImageTransform({
      ...refs, scale, setScale, offset, setOffset, imageLoaded, setImageLoaded,
      image: viewpoint, selectedPoints: [], worldPoints: new Set()
    })
    return { scale, offset, setOffset, transform }
  })
  act(() => { img.onload?.(new Event('load')) })

  return {
    canvas,
    view: () => ({ scale: result.current.scale, ...result.current.offset }),
    setOffset: (offset: CanvasOffset) => act(() => result.current.setOffset(offset)),
    transform: () => result.current.transform,
    /** Every size arrives before React draws again, as in a fast drag of the sidebar edge */
    resize: (...sizes: [number, number][]) => act(() => {
      for (const [width, height] of sizes) {
        setSize(width, height)
        notifyResize()
      }
    })
  }
}

describe('resizing the image view', () => {
  it('refits a photo that was fitted', () => {
    const { canvas, view, resize } = renderView()
    expect(view()).toEqual({ scale: 0.8, x: 0, y: 100 })

    resize([500, 600])
    expect(canvas.width).toBe(500)
    expect(view()).toEqual({ scale: 0.5, x: 0, y: 175 })
  })

  it('keeps refitting through a drag with several sizes per frame', () => {
    const { view, resize } = renderView()
    resize([700, 600], [600, 600], [500, 600])
    resize([400, 600])
    expect(view()).toEqual({ scale: 0.4, x: 0, y: 200 })
  })

  it('keeps the zoom and position the user chose', () => {
    const { canvas, view, transform, resize } = renderView()
    act(() => transform().setScaleValue(2))
    const zoomed = view()

    resize([500, 600])
    expect(canvas.width).toBe(500)
    expect(view()).toEqual(zoomed)
  })

  it('keeps a pan at the fitted zoom', () => {
    const { view, setOffset, resize } = renderView()
    setOffset({ x: 30, y: 40 })
    resize([500, 600])
    expect(view()).toEqual({ scale: 0.8, x: 30, y: 40 })
  })

  it('refits again once the user has pressed fit', () => {
    const { view, transform, resize } = renderView()
    act(() => transform().setScaleValue(2))
    act(() => transform().zoomFit())
    resize([500, 600])
    expect(view()).toEqual({ scale: 0.5, x: 0, y: 175 })
  })

  it('is still fitted after the panel was hidden', () => {
    const { view, resize } = renderView()
    resize([0, 0])
    expect(view().scale).toBe(0.8)
    resize([500, 600])
    expect(view()).toEqual({ scale: 0.5, x: 0, y: 175 })
  })
})
