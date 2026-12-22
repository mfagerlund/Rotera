import { AR, type ImageLike } from 'js-aruco2'
import type { Viewpoint } from '../entities/viewpoint'
import { KNOWN_MARKER_IDS } from './marker-registry'
import { refineMarkerCorners } from './refine-marker-corners'
import { loadImageUrl } from '../services/storage/images'

export interface DetectedMarkerCorner {
  u: number
  v: number
}

/** Top left, top right, bottom right, bottom left, as printed. */
export type MarkerCorners = [DetectedMarkerCorner, DetectedMarkerCorner, DetectedMarkerCorner, DetectedMarkerCorner]

export interface DetectedMarker {
  id: number
  corners: MarkerCorners
}

/** Detect ArUco calibration markers in a viewpoint image, with sub-pixel corners. */
export async function detectMarkersInViewpoint(viewpoint: Viewpoint): Promise<DetectedMarker[]> {
  const imageData = await getImageDataFromViewpoint(viewpoint)
  return imageData ? detectMarkers(imageData) : []
}

/**
 * Detect ArUco calibration markers in an image, with sub-pixel corners in image coordinates.
 * Returns only markers with IDs that match our predefined calibration markers (0-3).
 */
export function detectMarkers(image: ImageLike): DetectedMarker[] {
  const detector = new AR.Detector({ dictionaryName: 'ARUCO' })
  return detector.detect(image)
    .filter(m => KNOWN_MARKER_IDS.has(m.id))
    .map(m => ({
      id: m.id,
      corners: refineMarkerCorners(image, m.corners.map(c => ({ u: c.x, v: c.y })) as MarkerCorners)
    }))
}

export async function getImageDataFromViewpoint(viewpoint: Viewpoint): Promise<ImageData | null> {
  const url = await loadImageUrl(viewpoint.imageHash)
  if (!url) return null

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(null)
        return
      }
      ctx.drawImage(img, 0, 0)
      resolve(ctx.getImageData(0, 0, canvas.width, canvas.height))
    }
    img.onerror = () => resolve(null)
    img.src = url
  })
}
