import { AR } from 'js-aruco2'
import { detectMarkers, type MarkerCorners } from '../detect-markers'
import type { MarkerDictionary } from '../marker-dictionaries'

const WIDTH = 480
const HEIGHT = 400
const SUPERSAMPLE = 6
const CELLS = 7

/** Homography taking the unit square (TL, TR, BR, BL) to the corners, inverted: image position to marker position. */
function imageToMarker([p0, p1, p2, p3]: MarkerCorners): (u: number, v: number) => [number, number] {
  const dx1 = p1.u - p2.u, dx2 = p3.u - p2.u, sx = p0.u - p1.u + p2.u - p3.u
  const dy1 = p1.v - p2.v, dy2 = p3.v - p2.v, sy = p0.v - p1.v + p2.v - p3.v
  const det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  const a = p1.u - p0.u + g * p1.u, b = p3.u - p0.u + h * p3.u, c = p0.u
  const d = p1.v - p0.v + g * p1.v, e = p3.v - p0.v + h * p3.v, f = p0.v
  return (u, v) => {
    const w = (d * h - e * g) * u + (b * g - a * h) * v + (a * e - b * d)
    return [
      ((e - f * h) * u + (c * h - b) * v + (b * f - c * e)) / w,
      ((f * g - d) * u + (a - c * g) * v + (c * d - a * f)) / w
    ]
  }
}

/** Marker on white paper, averaged over each pixel in linear light, blurred, then stored as sRGB bytes. */
function renderMarker(id: number, corners: MarkerCorners, dictionary: MarkerDictionary = 'ARUCO', blurPasses = 1) {
  const code = new AR.Dictionary(dictionary).codeList[id]
  const toMarker = imageToMarker(corners)
  const brightness = (x: number, y: number) => {
    const col = Math.floor(x * CELLS)
    const row = Math.floor(y * CELLS)
    if (col < 0 || row < 0 || col >= CELLS || row >= CELLS) return 0.8
    const inner = col > 0 && row > 0 && col < CELLS - 1 && row < CELLS - 1
    return inner && code[(row - 1) * (CELLS - 2) + col - 1] === '1' ? 0.8 : 0.03
  }

  let linear = new Float64Array(WIDTH * HEIGHT)
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      let sum = 0
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          sum += brightness(...toMarker(x + (sx + 0.5) / SUPERSAMPLE, y + (sy + 0.5) / SUPERSAMPLE))
        }
      }
      linear[y * WIDTH + x] = sum / (SUPERSAMPLE * SUPERSAMPLE)
    }
  }
  for (const step of Array.from({ length: blurPasses }, () => [1, WIDTH]).flat()) {
    linear = linear.map((value, i) => 0.5 * value + 0.25 * ((linear[i - step] ?? value) + (linear[i + step] ?? value)))
  }

  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4)
  linear.forEach((value, i) => {
    const byte = 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055)
    data.set([byte, byte, byte, 255], i * 4)
  })
  return { width: WIDTH, height: HEIGHT, data }
}

describe('detectMarkers', () => {
  const poses: { name: string; id: number; corners: MarkerCorners }[] = [
    { name: 'near frontal', id: 1, corners: [{ u: 101.37, v: 81.62 }, { u: 352.81, v: 90.14 }, { u: 345.23, v: 335.48 }, { u: 96.55, v: 322.91 }] },
    { name: 'oblique and rotated', id: 2, corners: [{ u: 390.29, v: 340.73 }, { u: 92.18, v: 251.36 }, { u: 180.64, v: 92.57 }, { u: 402.92, v: 141.08 }] },
    { name: 'small', id: 3, corners: [{ u: 200.45, v: 150.21 }, { u: 262.13, v: 158.77 }, { u: 255.68, v: 217.34 }, { u: 197.82, v: 211.59 }] },
    { name: 'foreign', id: 77, corners: [{ u: 101.37, v: 81.62 }, { u: 352.81, v: 90.14 }, { u: 345.23, v: 335.48 }, { u: 96.55, v: 322.91 }] },
  ]

  it.each(poses)('finds the corners of a $name marker within 0.1 px', ({ id, corners }) => {
    const markers = detectMarkers(renderMarker(id, corners))

    expect(markers.map(m => m.id)).toEqual([id])
    const errors = markers[0].corners.map((c, i) => Math.hypot(c.u - corners[i].u, c.v - corners[i].v))
    expect(Math.max(...errors)).toBeLessThan(0.1)
  })

  const FRONTAL = poses[0].corners

  it('reads the 5x5 dictionary of OpenCV and tells it apart from its own', () => {
    // Id 1 also exists on Rotera's sheets
    expect(detectMarkers(renderMarker(1, FRONTAL, 'DICT_5X5_100'))).toMatchObject([{ id: 1, dictionary: 'DICT_5X5_100' }])
    expect(detectMarkers(renderMarker(1, FRONTAL))).toMatchObject([{ id: 1, dictionary: 'ARUCO' }])
  })

  it('finds a marker out of focus once, with corners within 0.5 px', () => {
    // 60 passes blur with a standard deviation of 5.5 px, which leaves no edge sharp enough at full size
    const markers = detectMarkers(renderMarker(12, FRONTAL, 'DICT_5X5_100', 60))

    expect(markers.map(m => m.id)).toEqual([12])
    const errors = markers[0].corners.map((c, i) => Math.hypot(c.u - FRONTAL[i].u, c.v - FRONTAL[i].v))
    expect(Math.max(...errors)).toBeLessThan(0.5)
  })
})
