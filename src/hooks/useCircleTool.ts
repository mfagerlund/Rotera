import { useCallback } from 'react'
import type { Circle } from '../entities/circle'
import { Line } from '../entities/line'
import type { Project } from '../entities/project'
import type { Viewpoint } from '../entities/viewpoint'
import type { WorldPoint } from '../entities/world-point'
import { useCurveClicks, type CurveClickHandlers } from './useCurveClicks'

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

/** Marks the outline of a circle, and gives a cylinder its other end. */
export function useCircleTool({
  project, viewpoint, circle, center, onSelect, createCircle, addOtherEnd
}: UseCircleToolParams): CircleTool {
  const createCurve = useCallback(() => {
    const created = createCircle(center)
    onSelect(created)
    return created
  }, [createCircle, center, onSelect])

  const clickHandlers = useCurveClicks({ viewpoint, curve: circle, createCurve })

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
