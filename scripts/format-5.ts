/**
 * Converts one project from format 4 to format 5. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 5 means: the size of an ArUco marker may be unknown (null), and markers can share one size. In format 4
 * every marker had a size of its own.
 */
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { Format4Dto } from './format-4'

export function convertToFormat5(source: Format4Dto): ProjectDto {
  if (source.formatVersion !== 4) throw new Error(`Expected a project of format 4, got ${source.formatVersion}.`)
  const project = JSON.parse(JSON.stringify(source)) as Format4Dto
  return {
    ...project,
    formatVersion: 5,
    arucoMarkers: project.arucoMarkers.map(({ id, name, markerId, size, cornerIds }) =>
      ({ id, name, markerId, size, sameSizeAsId: null, cornerIds })),
  }
}
