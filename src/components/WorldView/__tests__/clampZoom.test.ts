import { clampZoom } from '../utils'

it('zooms out far enough to see a model of hundreds of millimetres whole', () => {
  const height = 154
  const canvas = 600
  expect(height * clampZoom(canvas * 0.8 / height)).toBeCloseTo(canvas * 0.8)
  expect(clampZoom(0)).toBeGreaterThan(0)
  expect(clampZoom(1e6)).toBe(1000)
})
