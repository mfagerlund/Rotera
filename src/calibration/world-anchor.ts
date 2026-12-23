import type { Project } from '../entities/project'

/** Whether something already says where the world's origin or axes are: a locked coordinate, an axis line or an edge along an axis. */
export function isWorldPlaced(project: Project): boolean {
  return Array.from(project.worldPoints).some(point => point.lockedXyz.some(value => value !== null))
    || Array.from(project.lines).some(line => line.direction !== 'free')
    || Array.from(project.viewpoints).some(view => view.axisStrokes.size > 0)
}
