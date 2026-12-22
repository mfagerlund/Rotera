/**
 * Converts one project from format 5 to format 6. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 6 means: the size of an ArUco marker may be unknown (null), and markers can share one size. In format 5
 * every marker had a size of its own.
 */
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { Format5Dto } from './format-5'

export function convertToFormat6(source: Format5Dto): ProjectDto {
  if (source.formatVersion !== 5) throw new Error(`Expected a project of format 5, got ${source.formatVersion}.`)
  const project = JSON.parse(JSON.stringify(source)) as Format5Dto
  return {
    ...project,
    formatVersion: 6,
    arucoMarkers: project.arucoMarkers.map(({ id, name, markerId, size, cornerIds }) =>
      ({ id, name, markerId, size, sameSizeAsId: null, cornerIds })),
  }
}
