import { generateCalibrationSheet } from '../generate-sheet'
import { MARKER_DEFINITIONS } from '../marker-registry'

describe('generateCalibrationSheet', () => {
  it.each(MARKER_DEFINITIONS)('prints the edge of marker $id and how to print it, on the page and clear of the marker', def => {
    const page = new DOMParser().parseFromString(generateCalibrationSheet(def.id), 'image/svg+xml')
    const note = [...page.querySelectorAll('text')].slice(0, 3)
    expect(note.map(line => line.textContent)).toEqual([
      `Black square's edge: ${def.label}`,
      'Print at 100 % (not fit to page);',
      'measure the black square to check',
    ])
    const edge = def.edgeSizeMeters * 1000
    // The white border the detector needs is one cell, a seventh of the edge
    const cell = edge / 7
    const [left, top] = (page.querySelector('g')?.getAttribute('transform')?.match(/-?[\d.]+/g) ?? []).map(v => Number(v) + cell)
    expect(Math.min(left, top)).toBeGreaterThanOrEqual(5 - 1e-9)
    expect(left + edge).toBeLessThanOrEqual(205 + 1e-9)
    for (const line of note) {
      const [x, y] = ['x', 'y'].map(name => Number(line.getAttribute(name)))
      expect(x > left + edge + cell || y - 3.5 > top + edge + cell).toBe(true)
      // 3.5 mm type is at most about 2 mm per letter
      expect(x + 2 * (line.textContent ?? '').length).toBeLessThan(210)
    }
  })
})
