/**
 * Converts one project from format 2 to format 3. Used by the command line script
 * (convert-project-format.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts).
 *
 * Format 3 means: an ArUco marker is an entity that refers to its four corner points. In format 2 it was
 * only a naming convention: world points Marker_<id>_TL, _TR and _BL plus "R" for the bottom right corner,
 * and a coplanarity constraint Marker_<id>_coplanar that the rigid marker makes redundant.
 */
import { MARKER_DEFINITIONS, UNIT_SCALE } from '../src/calibration/marker-registry'
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { WorldPointDto } from '../src/entities/world-point/WorldPointDto'
import type { ArucoMarkerDto } from '../src/entities/aruco-marker'
import type { Format4Dto } from './format-4'
import type { WorldUnit } from '../src/entities/project'

/** What format 4 changed (format-4.ts) */
export type Format3Dto = Omit<Format4Dto, 'arucoMarkers' | 'worldUnit'> & {
  arucoMarkers: (Format4Dto['arucoMarkers'][number] & { unit: WorldUnit })[]
  /** Always "meters", and read by nothing */
  measurementUnits?: string
}

type Vec3 = [number, number, number]

const UNITS: WorldUnit[] = ['cm', 'm', 'mm']
/** Named corners whose edges are further than this share from the printed size are not that marker. */
const MAX_SIZE_ERROR = 0.01

export function convertToFormat3(source: ProjectDto): { project: Format3Dto; notes: string[] } {
  if (source.formatVersion !== 2) throw new Error(`Expected a project of format 2, got ${source.formatVersion}.`)
  const project = JSON.parse(JSON.stringify(source)) as Format3Dto
  project.formatVersion = 3
  project.arucoMarkers = []
  const notes: string[] = []

  for (const { id, edgeSizeMeters } of MARKER_DEFINITIONS) {
    const name = `Marker_${id}`
    const byName = (pointName: string): WorldPointDto | undefined => project.worldPoints.find(wp => wp.name === pointName)
    const [tl, tr, br, bl] = [byName(`${name}_TL`), byName(`${name}_TR`), byName('R'), byName(`${name}_BL`)]
    if (!tl || !tr || !br || !bl) {
      if (tl || tr || bl) notes.push(`${name}: not all four corners found, left as ordinary points`)
      continue
    }
    const positions = [tl, tr, br, bl].map(positionOf)
    const unit = UNITS.find(u => hasEdges(positions, edgeSizeMeters * UNIT_SCALE[u]))
    if (!unit) {
      notes.push(`${name}: the corners do not form a square of the printed size, left as ordinary points`)
      continue
    }
    project.arucoMarkers.push({
      id: `aruco-${tl.id}`,
      name,
      markerId: id,
      size: Number((edgeSizeMeters * UNIT_SCALE[unit]).toPrecision(8)),
      unit,
      cornerIds: [tl.id, tr.id, br.id, bl.id],
    })
    project.constraints = project.constraints.filter(c => c.name !== `${name}_coplanar`)
    notes.push(`${name}: now a marker`)
  }
  return { project, notes }
}

function positionOf(point: WorldPointDto): Vec3 | null {
  const [x, y, z] = point.lockedXyz
  if (x !== null && y !== null && z !== null) return [x, y, z]
  return point.optimizedXyz ?? null
}

function hasEdges(corners: (Vec3 | null)[], size: number): boolean {
  return corners.every((a, i) => {
    const b = corners[(i + 1) % 4]
    return a !== null && b !== null && Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) - size) < size * MAX_SIZE_ERROR
  })
}
