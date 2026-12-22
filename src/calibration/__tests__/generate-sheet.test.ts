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
    const clear = 15 + edge + edge / 7
    for (const line of note) {
      const [x, y] = ['x', 'y'].map(name => Number(line.getAttribute(name)))
      expect(x > clear || y - 3.5 > clear).toBe(true)
      // 3.5 mm type is at most about 2 mm per letter
      expect(x + 2 * (line.textContent ?? '').length).toBeLessThan(210)
    }
  })
})
