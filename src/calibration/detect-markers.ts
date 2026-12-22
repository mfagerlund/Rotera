import { AR, type ImageLike } from 'js-aruco2'
import type { Viewpoint } from '../entities/viewpoint'
import { MARKER_DICTIONARIES, type MarkerDictionary } from './marker-dictionaries'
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
  dictionary: MarkerDictionary
  corners: MarkerCorners
}

/** Detect ArUco calibration markers in a viewpoint image, with sub-pixel corners. */
export async function detectMarkersInViewpoint(viewpoint: Viewpoint): Promise<DetectedMarker[]> {
  const imageData = await getImageDataFromViewpoint(viewpoint)
  return imageData ? detectMarkers(imageData) : []
}

/** Each halving of the image closes edges twice as blurred; beyond a quarter the markers get too small to read. */
const PYRAMID_LEVELS = 3

/** The most wrong bits a reading may have to be reported */
function maxWrongBits(dictionary: MarkerDictionary, id: number): number {
  // The dictionary corrects up to three bits, which with a thousand IDs turns too much texture into markers
  if (dictionary === 'ARUCO') return KNOWN_MARKER_IDS.has(id) ? 3 : 0
  return 2
}

interface Reading extends DetectedMarker {
  wrongBits: number
}

/**
 * Detect ArUco calibration markers in an image, with sub-pixel corners in image coordinates.
 *
 * The detector looks for sharp edges, so markers out of focus are read from smaller versions of the image. Their
 * corners are then refined in each larger version, up to the full image.
 */
export function detectMarkers(image: ImageLike): DetectedMarker[] {
  const pyramid = [image]
  while (pyramid.length < PYRAMID_LEVELS) pyramid.push(halve(pyramid[pyramid.length - 1]))

  const readings: Reading[] = []
  pyramid.forEach((levelImage, level) => {
    for (const dictionary of MARKER_DICTIONARIES) {
      const detector = new AR.Detector({ dictionaryName: dictionary })
      for (const found of detector.detect(levelImage)) {
        const wrongBits = found.hammingDistance
        if (wrongBits > maxWrongBits(dictionary, found.id)) continue

        // The detector gives pixel indices; pixel i covers [i, i + 1]
        let corners = refineMarkerCorners(
          levelImage, found.corners.map(c => ({ u: c.x + 0.5, v: c.y + 0.5 })) as MarkerCorners)
        for (let finer = level - 1; finer >= 0; finer--) {
          corners = refineMarkerCorners(
            pyramid[finer], corners.map(c => ({ u: c.u * 2, v: c.v * 2 })) as MarkerCorners)
        }

        const reading: Reading = { id: found.id, dictionary, corners, wrongBits }
        const known = readings.findIndex(other => isSamePrint(other, reading))
        if (known === -1) readings.push(reading)
        else if (wrongBits < readings[known].wrongBits) readings[known] = reading
      }
    }
  })
  return readings.map(({ id, dictionary, corners }) => ({ id, dictionary, corners }))
}

/** Whether two readings show one print: the center of one is well inside the other. */
function isSamePrint(a: Reading, b: Reading): boolean {
  if (a.id !== b.id || a.dictionary !== b.dictionary) return false
  const center = ({ corners }: Reading) => ({
    u: corners.reduce((sum, c) => sum + c.u, 0) / 4,
    v: corners.reduce((sum, c) => sum + c.v, 0) / 4
  })
  const [ca, cb] = [center(a), center(b)]
  const halfDiagonal = Math.max(...a.corners.map(c => Math.hypot(c.u - ca.u, c.v - ca.v)))
  return Math.hypot(ca.u - cb.u, ca.v - cb.v) < halfDiagonal / 2
}

/** The image at half size, each pixel the average of four */
function halve(image: ImageLike): ImageLike {
  const width = image.width >> 1
  const height = image.height >> 1
  const stride = image.width * 4
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = 2 * y * stride + 8 * x
      const to = (y * width + x) * 4
      for (let c = 0; c < 4; c++) {
        const i = from + c
        data[to + c] = (image.data[i] + image.data[i + 4] + image.data[i + stride] + image.data[i + stride + 4]) / 4
      }
    }
  }
  return { width, height, data }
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
