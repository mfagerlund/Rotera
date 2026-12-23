import { webcrypto } from 'crypto'
import { renderHook } from '@testing-library/react'
import { createMarker, markPoint } from '../../../calibration/apply-marker'
import { createRectangle } from '../../../calibration/rectangle'
import { Line } from '../../../entities/line'
import { Project } from '../../../entities/project'
import { findRectangles } from '../../../entities/rectangle'
import { VanishingLine } from '../../../entities/vanishing-line'
import { Viewpoint } from '../../../entities/viewpoint'
import { useDomainOperations } from '../../../hooks/useDomainOperations'
import { CIRCLE_TOOL_CONTEXT, LINE_TOOL_CONTEXT, SELECT_TOOL_CONTEXT, type ToolContext } from '../../../types/tool-context'
import { DEFAULT_LOCKING, DEFAULT_VISIBILITY } from '../../../types/visibility'
import { useSelectionManager } from '../hooks/useSelectionManager'

// VanishingLine ids come from nanoid, which needs getRandomValues
Object.assign(globalThis.crypto, { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) })

const square = (left: number, top: number, size: number) => [
  { u: left, v: top }, { u: left + size, v: top }, { u: left + size, v: top + size }, { u: left, v: top + size }
] as [{ u: number; v: number }, { u: number; v: number }, { u: number; v: number }, { u: number; v: number }]

function scene() {
  const project = Project.create('P')
  const image = Viewpoint.create('V', 'v.jpg', '', 1000, 1000)
  project.addViewpoint(image)
  const ops = useDomainOperations(project, () => {})
  const marker = createMarker(project, 1, 5, 'floor')
  square(100, 100, 100).forEach((at, i) => markPoint(project, image, marker.corners[i], at))
  createRectangle(project, image, square(400, 100, 200), { width: 20, height: 20 }, 'floor')
  const [rectangle] = findRectangles(project)
  const circle = ops.createCircle(null)
  circle.clicks.add(image, 800, 200)
  const [a, b] = [[100, 600], [300, 600]].map(([u, v], i) => {
    const point = ops.createWorldPoint(`P${i}`, [i, 0, 0])
    markPoint(project, image, point, { u, v })
    return point
  })
  const line = Line.create('L', a, b)
  project.addLine(line)
  const vanishingLine = VanishingLine.create(image, 'x', { u: 500, v: 600 }, { u: 900, v: 600 })
  return { project, image, marker, rectangle, circle, line, vanishingLine, a }
}

/** Drawn at half size, moved by (10, 20) */
function finder({ project, image }: ReturnType<typeof scene>, toolContext: ToolContext = SELECT_TOOL_CONTEXT, pointsOnly = false) {
  const { result } = renderHook(() => useSelectionManager({
    project, image, worldPoints: project.worldPoints,
    lineEntities: new Map(Array.from(project.lines, line => [line.name, line])),
    scale: 0.5, offset: { x: 10, y: 20 },
    visibility: DEFAULT_VISIBILITY, locking: DEFAULT_LOCKING, toolContext, pointsOnly
  }))
  return (u: number, v: number) => result.current.findNearbyEntity(u * 0.5 + 10, v * 0.5 + 20)
}

it('finds every entity that is drawn in the image', () => {
  const made = scene()
  const at = finder(made)
  expect(at(100, 600)).toBe(made.a)
  expect(at(200, 600)).toBe(made.line)
  expect(at(700, 600)).toBe(made.vanishingLine)
  expect(at(150, 100)).toBe(made.marker)
  expect(at(150, 150)).toBe(made.marker)
  expect(at(800, 200)).toBe(made.circle)
  expect(at(500, 200)).toBe(made.rectangle)
  expect(at(900, 900)).toBeNull()
})

it('finds the parts of a rectangle before the whole', () => {
  const made = scene()
  const at = finder(made)
  expect(at(400, 100)).toBe(made.rectangle.corners[0])
  expect(at(500, 100)).toBe(made.rectangle.sides[0])
})

it('finds only what the tool in use takes', () => {
  const made = scene()
  const withLineTool = finder(made, LINE_TOOL_CONTEXT)
  expect(withLineTool(150, 150)).toBeNull()
  expect(withLineTool(100, 600)).toBe(made.a)
  expect(finder(made, CIRCLE_TOOL_CONTEXT)(500, 200)).toBeNull()
  expect(finder(made, SELECT_TOOL_CONTEXT, true)(200, 600)).toBeNull()
})
