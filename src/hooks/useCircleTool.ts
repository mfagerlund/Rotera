import { useCallback, useMemo, useRef } from 'react'
import type { Circle } from '../entities/circle'
import type { CurveClick } from '../entities/curve-click'
import { Line } from '../entities/line'
import type { Project } from '../entities/project'
import type { Viewpoint } from '../entities/viewpoint'
import type { WorldPoint } from '../entities/world-point'
import type { ImageCoords } from '../components/image-viewer/types'

/** What the image viewer reports while clicks go to a curve. Radii are in image pixels. */
export interface CurveClickHandlers {
  press: (at: ImageCoords, grabRadius: number) => void
  drag: (to: ImageCoords) => void
  release: () => void
  removeAt: (at: ImageCoords, grabRadius: number) => void
}

interface UseCircleToolParams {
  project: Project | null
  viewpoint: Viewpoint | null
  /** The selected circle takes the clicks; null makes a new one with the first click. */
  circle: Circle | null
  /** The point a new circle is centered on; null makes a new one. */
  center: WorldPoint | null
  onSelect: (entity: Circle | WorldPoint | null) => void
  createCircle: (center: WorldPoint | null) => Circle
  addOtherEnd: (circle: Circle) => Circle
}

export interface CircleTool extends Omit<UseCircleToolParams, 'createCircle' | 'addOtherEnd'> {
  clickHandlers: CurveClickHandlers
  /** Adds the circle at the other end of a cylinder and selects it. */
  addOtherEnd: () => void
}

function clickNear(circle: Circle, viewpoint: Viewpoint, { u, v }: ImageCoords, radius: number): CurveClick | null {
  const distance = (click: CurveClick) => Math.hypot(click.u - u, click.v - v)
  const nearest = circle.clicks.in(viewpoint).sort((a, b) => distance(a) - distance(b))[0]
  return nearest && distance(nearest) <= radius ? nearest : null
}

/** Marks the outline of a circle: a press adds a click or grabs one that is there, a right-click removes one. */
export function useCircleTool({
  project, viewpoint, circle, center, onSelect, createCircle, addOtherEnd
}: UseCircleToolParams): CircleTool {
  const grabbed = useRef<CurveClick | null>(null)

  const press = useCallback((at: ImageCoords, grabRadius: number) => {
    if (!viewpoint) return
    const target = circle ?? createCircle(center)
    if (!circle) onSelect(target)
    grabbed.current = clickNear(target, viewpoint, at, grabRadius) ?? target.clicks.add(viewpoint, at.u, at.v)
  }, [viewpoint, circle, center, onSelect, createCircle])

  const drag = useCallback(({ u, v }: ImageCoords) => {
    grabbed.current?.setPosition(u, v)
  }, [])

  const release = useCallback(() => {
    grabbed.current = null
  }, [])

  const removeAt = useCallback((at: ImageCoords, grabRadius: number) => {
    const click = circle && viewpoint && clickNear(circle, viewpoint, at, grabRadius)
    if (click) circle.clicks.delete(click)
  }, [circle, viewpoint])

  const clickHandlers = useMemo(() => ({ press, drag, release, removeAt }), [press, drag, release, removeAt])

  const addOther = useCallback(() => {
    if (circle) onSelect(addOtherEnd(circle))
  }, [circle, onSelect, addOtherEnd])

  return { project, viewpoint, circle, center, onSelect, clickHandlers, addOtherEnd: addOther }
}

/** Whether a circle can get a twin at the other end of its axis: the axis is no line yet, or one that starts in its center. */
export function hasFreeEnd({ center, normalAlong }: Circle, project: Project): boolean {
  if (!(normalAlong instanceof Line)) return true
  const end = normalAlong.getOtherPoint(center)
  return end !== null && !Array.from(project.circles).some(circle => circle.center === end)
}
