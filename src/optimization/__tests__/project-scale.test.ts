/** What the user is told about scale before a solve: whether any length in the project is known. */
import { createMarker, placeMarkerCorners } from '../../calibration/apply-marker'
import type { MarkerCorners } from '../../calibration/detect-markers'
import { DistanceConstraint } from '../../entities/constraints/distance-constraint'
import { Line } from '../../entities/line'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { checkOptimizationReadiness } from '../optimization-readiness'
import { hasAbsoluteScale } from '../project-scale'

const CORNERS: MarkerCorners = [{ u: 10, v: 10 }, { u: 90, v: 10 }, { u: 90, v: 90 }, { u: 10, v: 90 }]

function pointsProject(...locks: [number | null, number | null, number | null][]): { project: Project; points: WorldPoint[] } {
  const project = Project.create('P')
  const points = locks.map((lockedXyz, i) => WorldPoint.create(`W${i}`, { lockedXyz }))
  points.forEach(point => project.addWorldPoint(point))
  return { project, points }
}

const warnsAboutScale = (project: Project): boolean =>
  checkOptimizationReadiness(project).issues.some(issue => issue.code === 'NO_SCALE')

describe('hasAbsoluteScale', () => {
  it('needs two different coordinates on one axis', () => {
    expect(hasAbsoluteScale(pointsProject([0, 0, 0], [null, null, null]).project)).toBe(false)
    expect(hasAbsoluteScale(pointsProject([3, 0, 0], [null, 4, null]).project)).toBe(true)
    expect(hasAbsoluteScale(pointsProject([3, null, null], [null, 4, null]).project)).toBe(false)
  })

  it('takes a line length or a distance', () => {
    const none: [null, null, null] = [null, null, null]
    const line = pointsProject(none, none)
    line.project.addLine(Line.create('L', line.points[0], line.points[1], { targetLength: 4 }))
    expect(hasAbsoluteScale(line.project)).toBe(true)
    const distance = pointsProject(none, none)
    distance.project.addConstraint(DistanceConstraint.create('D', distance.points[0], distance.points[1], 4))
    expect(hasAbsoluteScale(distance.project)).toBe(true)
  })

  it('does not take the arbitrary corners of an anchor of unknown size, and the readiness check says so', () => {
    const project = Project.create('P')
    project.addViewpoint(Viewpoint.create('V', 'v.png', '', 1000, 800))
    const marker = createMarker(project, 1, null, 'floor')
    expect(hasAbsoluteScale(project)).toBe(false)
    expect(warnsAboutScale(project)).toBe(true)
    marker.setSize(5)
    expect(hasAbsoluteScale(project)).toBe(true)
    expect(warnsAboutScale(project)).toBe(false)
  })

  it('counts one free edge for all markers printed at the same unknown size', () => {
    const project = Project.create('P')
    const view = Viewpoint.create('V', 'v.png', '', 1000, 800)
    project.addViewpoint(view)
    const [, second, third] = [1, 2, 3].map(id => createMarker(project, id, id === 1 ? 5 : null, 'floor'))
    ;[second, third].forEach(marker => placeMarkerCorners(project, view, marker, CORNERS))
    const dof = (): number => checkOptimizationReadiness(project).totalDOF
    const apart = dof()
    second.setSameSizeAs(third)
    expect(dof()).toBe(apart - 1)
    second.setSize(5)
    expect(dof()).toBe(apart - 2)
  })
})
