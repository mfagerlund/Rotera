/**
 * Converts one project from format 4 to format 5. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 5 means: the project has a list of circles. Older files have none.
 */
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { Format4Dto } from './format-4'

export function convertToFormat5(source: Format4Dto): ProjectDto {
  if (source.formatVersion !== 4) throw new Error(`Expected a project of format 4, got ${source.formatVersion}.`)
  const project = JSON.parse(JSON.stringify(source)) as Format4Dto
  return { ...project, formatVersion: 5, circles: [] }
}
