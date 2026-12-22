import { Project } from '../entities/project'

export let project: Project = Project.create('Untitled Project')

export function loadProject(loadedProject: Project): void {
  project = loadedProject
}

export function getProject(): Project {
  return project
}

/**
 * Trigger inference propagation after coordinate or line direction changes.
 * Call this after modifying lockedXyz on a WorldPoint or direction on a Line.
 */
export function triggerInference(): void {
  project.propagateInferences()
}
