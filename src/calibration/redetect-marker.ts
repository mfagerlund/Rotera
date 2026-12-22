import type { Project } from '../entities/project'
import type { Viewpoint } from '../entities/viewpoint'
import type { ArucoMarker } from '../entities/aruco-marker'
import { placeMarkerCorners, suggestMarkers } from './apply-marker'
import { detectMarkersInViewpoint } from './detect-markers'

export interface RedetectionResult {
  updated: Viewpoint[]
  /** Images where the detector does not find the marker; their corners are left as they are */
  missed: Viewpoint[]
}

/** Detects the marker again in every image it is marked in and moves its corners to the sub-pixel positions. */
export async function redetectMarker(
  project: Project,
  marker: ArucoMarker,
  detect: typeof detectMarkersInViewpoint = detectMarkersInViewpoint
): Promise<RedetectionResult> {
  const result: RedetectionResult = { updated: [], missed: [] }
  for (const viewpoint of marker.viewpoints) {
    const detected = await detect(viewpoint)
    // Another marker with the same print can be in the image, and then the nearest detection decides
    const index = suggestMarkers(project, viewpoint, detected).indexOf(marker)
    if (index === -1) {
      result.missed.push(viewpoint)
    } else {
      placeMarkerCorners(project, viewpoint, marker, detected[index].corners)
      result.updated.push(viewpoint)
    }
  }
  return result
}
