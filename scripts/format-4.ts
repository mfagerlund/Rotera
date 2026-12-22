/**
 * Converts one project from format 3 to format 4. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 4 means: the project has a list of circles. Older files have none.
 */
import type { ProjectDto } from '../src/entities/project/ProjectDto'

export function convertToFormat4(source: ProjectDto): ProjectDto {
  if (source.formatVersion !== 3) throw new Error(`Expected a project of format 3, got ${source.formatVersion}.`)
  const project = JSON.parse(JSON.stringify(source)) as ProjectDto
  project.formatVersion = 4
  project.circles = []
  return project
}
