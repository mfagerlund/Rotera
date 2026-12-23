import { loupeZoom } from '../../loupe-renderer'

test('the magnifier magnifies three times until the photo itself gets close to that', () => {
  expect(loupeZoom(0.2)).toBe(3)
  expect(loupeZoom(1)).toBe(3)
})

test('the magnifier shows more detail than the photo at every zoom', () => {
  for (const scale of [1, 2, 3, 4, 5]) expect(loupeZoom(scale)).toBeGreaterThanOrEqual(scale * 2)
})
