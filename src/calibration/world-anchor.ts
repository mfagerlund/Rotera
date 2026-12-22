import type { Project } from '../entities/project'

/** Whether something already says where the world's origin or axes are: a locked coordinate, an axis line or a vanishing line. */
export function isWorldPlaced(project: Project): boolean {
  return Array.from(project.worldPoints).some(point => point.lockedXyz.some(value => value !== null))
    || Array.from(project.lines).some(line => line.direction !== 'free')
    || Array.from(project.viewpoints).some(view => view.vanishingLines.size > 0)
}
