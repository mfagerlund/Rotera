/** Detecting a marker again moves its own corners, and only where the detector finds it. */
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { createMarker, markerDistance, placeMarkerCorners } from '../apply-marker'
import type { MarkerCorners } from '../detect-markers'
import { redetectMarker } from '../redetect-marker'

const square = (u: number, v: number): MarkerCorners =>
  [{ u, v }, { u: u + 100, v }, { u: u + 100, v: v + 100 }, { u, v: v + 100 }]

it('takes the nearest detection with the same print and reports the images without one', async () => {
  const project = Project.create('P')
  const [both, missing] = ['both', 'missing'].map(name => Viewpoint.create(name, `${name}.png`, '', 1000, 800))
  project.addViewpoint(both)
  project.addViewpoint(missing)
  const marker = createMarker(project, 1, 5, 'floor')
  const samePrint = createMarker(project, 1, 5, 'floor')
  placeMarkerCorners(project, both, marker, square(10, 10))
  placeMarkerCorners(project, both, samePrint, square(500, 10))
  placeMarkerCorners(project, missing, marker, square(10, 10))

  const result = await redetectMarker(project, marker, async viewpoint =>
    viewpoint === both
      ? [{ id: 1, dictionary: 'ARUCO' as const, corners: square(501, 10) }, { id: 1, dictionary: 'ARUCO' as const, corners: square(11, 10) }, { id: 7, dictionary: 'ARUCO' as const, corners: square(10, 10) }]
      : [{ id: 7, dictionary: 'ARUCO' as const, corners: square(10, 10) }])

  expect(result).toEqual({ updated: [both], missed: [missing] })
  expect(markerDistance(both, marker, square(11, 10))).toBeCloseTo(0)
  expect(markerDistance(both, samePrint, square(500, 10))).toBeCloseTo(0)
  expect(markerDistance(missing, marker, square(10, 10))).toBeCloseTo(0)
  expect(project.imagePoints.size).toBe(12)
})
