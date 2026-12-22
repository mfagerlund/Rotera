import { useCallback, useMemo, useRef } from 'react'
import type { ClickableCurve, CurveClick } from '../entities/curve-click'
import type { Viewpoint } from '../entities/viewpoint'
import type { ImageCoords } from '../components/image-viewer/types'

/** What the image viewer reports while clicks go to a curve. `scale` is screen pixels per image pixel. */
export interface CurveClickHandlers {
  press: (at: ImageCoords, scale: number) => void
  drag: (to: ImageCoords) => void
  release: () => void
  removeAt: (at: ImageCoords, scale: number) => void
}

/** How far from a click, in screen pixels, the pointer still lands on it */
export const GRAB_CANVAS = 10
/** Screen pixels to drag away from a new click before it becomes a stroke */
const STROKE_CANVAS = 6

interface UseCurveClicksParams {
  viewpoint: Viewpoint | null
  /** The curve that takes the clicks; null makes one with the first click. */
  curve: ClickableCurve | null
  createCurve: () => ClickableCurve
  /** When given, dragging away from a new click draws a stroke: a second click at its other end. */
  onStroke?: (from: CurveClick, to: CurveClick, scale: number) => void
}

interface Held {
  click: CurveClick
  scale: number
  isNew: boolean
  /** The other end, once a stroke is being drawn */
  strokeFrom: CurveClick | null
}

export const distanceTo = (click: ImageCoords, { u, v }: ImageCoords) => Math.hypot(click.u - u, click.v - v)

function clickNear(curve: ClickableCurve, viewpoint: Viewpoint, at: ImageCoords, scale: number): CurveClick | null {
  const nearest = curve.clicks.in(viewpoint).sort((a, b) => distanceTo(a, at) - distanceTo(b, at))[0]
  return nearest && distanceTo(nearest, at) * scale <= GRAB_CANVAS ? nearest : null
}

/** Marks a curve: a press adds a click or grabs one that is there, a right-click removes one. */
export function useCurveClicks({ viewpoint, curve, createCurve, onStroke }: UseCurveClicksParams): CurveClickHandlers {
  const held = useRef<Held | null>(null)

  const press = useCallback((at: ImageCoords, scale: number) => {
    if (!viewpoint) return
    const target = curve ?? createCurve()
    const grabbed = clickNear(target, viewpoint, at, scale)
    held.current = {
      click: grabbed ?? target.clicks.add(viewpoint, at.u, at.v), scale, isNew: !grabbed, strokeFrom: null
    }
  }, [viewpoint, curve, createCurve])

  const drag = useCallback((to: ImageCoords) => {
    const current = held.current
    if (!current) return
    const { click, scale, isNew, strokeFrom } = current
    if (!onStroke || !isNew || strokeFrom) {
      click.setPosition(to.u, to.v)
    } else if (distanceTo(click, to) * scale >= STROKE_CANVAS) {
      current.strokeFrom = click
      current.click = click.curve.clicks.add(click.viewpoint, to.u, to.v)
    }
  }, [onStroke])

  const release = useCallback(() => {
    const current = held.current
    held.current = null
    if (current?.strokeFrom) onStroke?.(current.strokeFrom, current.click, current.scale)
  }, [onStroke])

  const removeAt = useCallback((at: ImageCoords, scale: number) => {
    const click = curve && viewpoint && clickNear(curve, viewpoint, at, scale)
    if (click) curve.clicks.delete(click)
  }, [curve, viewpoint])

  return useMemo(() => ({ press, drag, release, removeAt }), [press, drag, release, removeAt])
}
