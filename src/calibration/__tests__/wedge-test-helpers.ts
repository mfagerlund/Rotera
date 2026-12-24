import type { ImageLike } from 'js-aruco2'

export interface Scene {
  apex: { u: number; v: number }
  /** Directions of the two edges away from the corner, in degrees. */
  directions: [number, number]
  radius: number
  noise?: number
  inside?: number
  outside?: number
}

const SIZE = 160
const SUPERSAMPLING = 8

export const unit = (degrees: number) => ({
  x: Math.cos((degrees * Math.PI) / 180),
  y: Math.sin((degrees * Math.PI) / 180),
})

function randomNormal(seed: number): () => number {
  let state = seed
  const uniform = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform())
}

/** A wedge with a rounded corner, area-sampled in linear light and stored as sRGB with noise. */
export function render({ apex, directions, radius, noise = 0, inside = 0.5, outside = 0.1 }: Scene): ImageLike {
  const [a, b] = directions.map(unit)
  const halfAngle = Math.acos(a.x * b.x + a.y * b.y) / 2
  const tangent = radius / Math.tan(halfAngle)
  const bisectorLength = Math.hypot(a.x + b.x, a.y + b.y)
  const toCenter = radius / Math.sin(halfAngle)
  const center = { x: ((a.x + b.x) / bisectorLength) * toCenter, y: ((a.y + b.y) / bisectorLength) * toCenter }
  const turn = Math.sign(a.x * b.y - a.y * b.x)

  const covers = (x: number, y: number) => {
    if (turn * (a.x * y - a.y * x) < 0 || turn * (x * b.y - y * b.x) < 0) return false
    const beforeTangents = a.x * x + a.y * y < tangent && b.x * x + b.y * y < tangent
    return !beforeTangents || Math.hypot(x - center.x, y - center.y) <= radius
  }

  const random = randomNormal(7)
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      let covered = 0
      for (let i = 0; i < SUPERSAMPLING * SUPERSAMPLING; i++) {
        const x = px + ((i % SUPERSAMPLING) + 0.5) / SUPERSAMPLING - apex.u
        const y = py + (Math.floor(i / SUPERSAMPLING) + 0.5) / SUPERSAMPLING - apex.v
        if (covers(x, y)) covered++
      }
      const light = outside + ((inside - outside) * covered) / (SUPERSAMPLING * SUPERSAMPLING)
      const srgb = 255 * (1.055 * Math.pow(light, 1 / 2.4) - 0.055)
      const at = (py * SIZE + px) * 4
      data.fill(Math.round(srgb + noise * random()), at, at + 3)
      data[at + 3] = 255
    }
  }
  return { width: SIZE, height: SIZE, data }
}
