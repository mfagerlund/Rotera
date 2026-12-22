import type { Project } from '../entities/project'
import { WorldPoint } from '../entities/world-point'
import { ImagePoint } from '../entities/imagePoint'
import type { Viewpoint } from '../entities/viewpoint'
import { ArucoMarker, MARKER_CORNER_LABELS, PROVISIONAL_EDGE } from '../entities/aruco-marker'
import type { DetectedMarker, MarkerCorners } from './detect-markers'
import type { MarkerDictionary } from './marker-dictionaries'
import { getMarkerCornerPositions, getMarkerGap } from './marker-registry'
import { round6 } from '../utils/round6'
import { isWorldPlaced } from './world-anchor'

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

function uniqueMarkerName(project: Project, markerId: number): string {
  const taken = new Set(Array.from(project.arucoMarkers, m => m.name))
  const base = `Marker_${markerId}`
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/**
 * Adds a marker with four new corner points. `size` is the measured edge of the black square in the project's
 * world unit, or null when it is not known. In a project that nothing holds in place yet the marker is the world
 * anchor: its corners are locked at the places `placement` gives them. Without a size they get a provisional edge,
 * with the reference corner at the origin, because the gap to the printed axes is not known either. Otherwise the
 * solver places the marker, and `placement` does not apply.
 */
export function createMarker(
  project: Project,
  markerId: number,
  size: number | null,
  placement: PlacementMode,
  dictionary: MarkerDictionary = 'ARUCO'
): ArucoMarker {
  const isAnchor = !isWorldPlaced(project)
  const name = uniqueMarkerName(project, markerId)
  const positions = size === null
    ? getMarkerCornerPositions(PROVISIONAL_EDGE, 0, placement)
    : getMarkerCornerPositions(size, getMarkerGap(markerId, project.worldUnit, dictionary), placement)

  const [tl, tr, br, bl] = MARKER_CORNER_LABELS.map((label, i) => {
    const [x, y, z] = positions[i]
    // The reference point of the calibration sheet, next to the origin
    const isReference = label === 'BR' && isAnchor
    const point = WorldPoint.create(isReference ? 'R' : `${name}_${label}`, {
      lockedXyz: isAnchor ? [round6(x), round6(y), round6(z)] : [null, null, null],
      color: label === 'BR' ? '#ff9800' : '#00e5ff',
    })
    project.addWorldPoint(point)
    return point
  })
  const marker = ArucoMarker.create(name, markerId, size, [tl, tr, br, bl])
  project.addArucoMarker(marker)
  return marker
}

/** Marks a world point at a place in an image where it is not marked yet. */
export function markPoint(project: Project, viewpoint: Viewpoint, point: WorldPoint, { u, v }: { u: number; v: number }): ImagePoint {
  const imagePoint = ImagePoint.create(point, viewpoint, u, v)
  point.addImagePoint(imagePoint)
  viewpoint.addImagePoint(imagePoint)
  project.addImagePoint(imagePoint)
  return imagePoint
}

/** Marks the marker's corners in an image, moving the image points that are already there. */
export function placeMarkerCorners(project: Project, viewpoint: Viewpoint, marker: ArucoMarker, corners: MarkerCorners): void {
  marker.corners.forEach((point, i) => {
    const [existing] = viewpoint.getImagePointsForWorldPoint(point)
    if (existing) existing.setPosition(corners[i].u, corners[i].v)
    else markPoint(project, viewpoint, point, corners[i])
  })
}
