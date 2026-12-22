/**
 * Converts one project from format 4 to format 5. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 5 means: the project has a list of circles. Older files have none.
 */
import type { ArucoMarkerDto } from '../src/entities/aruco-marker'
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { Format4Dto } from './format-4'

/** What format 6 changed (format-6.ts) */
export type Format5Dto = Omit<ProjectDto, 'arucoMarkers'> & {
  arucoMarkers: (Omit<ArucoMarkerDto, 'size' | 'sameSizeAsId'> & { size: number })[]
}

export function convertToFormat5(source: Format4Dto): Format5Dto {
  if (source.formatVersion !== 4) throw new Error(`Expected a project of format 4, got ${source.formatVersion}.`)
  const project = JSON.parse(JSON.stringify(source)) as Format4Dto
  return { ...project, formatVersion: 5, circles: [] }
}
