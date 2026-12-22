/**
 * Converts one project from format 3 to format 4. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 4 means: the project has one worldUnit for every coordinate, length and marker size. In format 3 each
 * ArUco marker had its own unit, always the same one, and an unused measurementUnits said "meters".
 */
import type { ArucoMarkerDto } from '../src/entities/aruco-marker'
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { Format3Dto } from './format-3'

/** What format 5 changed (format-5.ts) */
export type Format4Dto = Omit<ProjectDto, 'arucoMarkers'> & {
  arucoMarkers: (Omit<ArucoMarkerDto, 'size' | 'sameSizeAsId'> & { size: number })[]
}

export function convertToFormat4(source: Format3Dto): Format4Dto {
  if (source.formatVersion !== 3) throw new Error(`Expected a project of format 3, got ${source.formatVersion}.`)
  const { arucoMarkers } = source
  const worldUnit = arucoMarkers[0]?.unit ?? 'm'
  const other = arucoMarkers.find(marker => marker.unit !== worldUnit)
  if (other) throw new Error(`Marker "${other.name}" is in ${other.unit}, the first marker in ${worldUnit}.`)

  // Entry by entry, so that the unit stays where measurementUnits was in the file
  const entries = Object.entries(source).map(([key, value]) => (key === 'measurementUnits' ? ['worldUnit', worldUnit] : [key, value]))
  const project = JSON.parse(JSON.stringify(Object.fromEntries(entries))) as Format4Dto
  project.formatVersion = 4
  project.worldUnit = worldUnit
  project.arucoMarkers = arucoMarkers.map(({ id, name, markerId, size, cornerIds }) => ({ id, name, markerId, size, cornerIds }))
  return project
}
