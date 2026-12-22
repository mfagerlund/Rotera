import type { Project } from '../entities/project'
import { WorldPoint } from '../entities/world-point'
import { ImagePoint } from '../entities/imagePoint'
import type { Viewpoint } from '../entities/viewpoint'
import { ArucoMarker, MARKER_CORNER_LABELS, type WorldUnit } from '../entities/aruco-marker'
import type { DetectedMarker, MarkerCorners } from './detect-markers'
import { getMarkerDefinition, getMarkerCornerPositions, UNIT_SCALE } from './marker-registry'

const round6 = (v: number) => Math.round(v * 1e6) / 1e6

export type PlacementMode = 'floor' | 'wall'

/** Mean distance in pixels between a detection and a marker's corners in the image; Infinity when it is not marked there. */
export function markerDistance(viewpoint: Viewpoint, marker: ArucoMarker, corners: MarkerCorners): number {
  const distances = marker.corners.map((point, i) => {
    const [ip] = viewpoint.getImagePointsForWorldPoint(point)
    return ip ? Math.hypot(ip.u - corners[i].u, ip.v - corners[i].v) : Infinity
  })
  return distances.reduce((sum, d) => sum + d, 0) / distances.length
}

/**
 * The marker each detection in an image probably shows: one with the same printed number, the nearest one if
 * several are already marked there, and never the same marker twice. Null suggests a new marker. Only a
 * suggestion, because the same print may have been moved, and then it is another marker.
 */
export function suggestMarkers(project: Project, viewpoint: Viewpoint, detected: DetectedMarker[]): (ArucoMarker | null)[] {
  const suggestions: (ArucoMarker | null)[] = detected.map(() => null)
  const pairs = detected.flatMap((d, index) => Array.from(project.arucoMarkers)
    .filter(marker => marker.markerId === d.id)
    .map(marker => ({ index, marker, distance: markerDistance(viewpoint, marker, d.corners) })))
  pairs.sort((a, b) => (a.distance === b.distance ? 0 : a.distance - b.distance))
  for (const { index, marker } of pairs) {
    if (suggestions[index] === null && !suggestions.includes(marker)) suggestions[index] = marker
  }
  return suggestions
}

/** World coordinates have one unit, so the first marker decides it for the later ones. */
export function getMarkerUnit(project: Project): WorldUnit | null {
  const [first] = project.arucoMarkers
  return first ? first.unit : null
}

function uniqueMarkerName(project: Project, markerId: number): string {
  const taken = new Set(Array.from(project.arucoMarkers, m => m.name))
  const base = `Marker_${markerId}`
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/**
 * Adds a marker with four new corner points. The first marker of a project is the world anchor: its corners
 * are locked at the places `placement` gives them. Later markers are placed by the solver, and `placement`
 * and `unit` do not apply to them.
 */
export function createMarker(project: Project, markerId: number, placement: PlacementMode, unit: WorldUnit): ArucoMarker {
  const definition = getMarkerDefinition(markerId)
  if (!definition) throw new Error(`Unknown marker ID: ${markerId}`)

  const existingUnit = getMarkerUnit(project)
  const markerUnit = existingUnit ?? unit
  const scale = UNIT_SCALE[markerUnit]
  const name = uniqueMarkerName(project, markerId)
  const positions = getMarkerCornerPositions(definition, placement)

  const [tl, tr, br, bl] = MARKER_CORNER_LABELS.map((label, i) => {
    const [x, y, z] = positions[i]
    // The reference point of the calibration sheet, next to the origin
    const isReference = label === 'BR' && !existingUnit
    const point = WorldPoint.create(isReference ? 'R' : `${name}_${label}`, {
      lockedXyz: existingUnit ? [null, null, null] : [round6(x * scale), round6(y * scale), round6(z * scale)],
      color: label === 'BR' ? '#ff9800' : '#00e5ff',
    })
    project.addWorldPoint(point)
    return point
  })
  const marker = ArucoMarker.create(name, markerId, round6(definition.edgeSizeMeters * scale), markerUnit, [tl, tr, br, bl])
  project.addArucoMarker(marker)
  return marker
}

/** Marks the marker's corners in an image, moving the image points that are already there. */
export function placeMarkerCorners(project: Project, viewpoint: Viewpoint, marker: ArucoMarker, corners: MarkerCorners): void {
  marker.corners.forEach((point, i) => {
    const { u, v } = corners[i]
    const [existing] = viewpoint.getImagePointsForWorldPoint(point)
    if (existing) {
      existing.setPosition(u, v)
      return
    }
    const imagePoint = ImagePoint.create(point, viewpoint, u, v)
    point.addImagePoint(imagePoint)
    viewpoint.addImagePoint(imagePoint)
    project.addImagePoint(imagePoint)
  })
}
