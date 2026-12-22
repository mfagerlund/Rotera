/** ArUco markers are entities: they survive a save, and format 2 projects get them from their point names. */
import * as fs from 'fs'
import * as path from 'path'
import { convertToFormat3 } from '../../../scripts/format-3'
import { convertToFormat4 } from '../../../scripts/format-4'
import { createMarker, placeMarkerCorners, suggestMarkers } from '../../calibration/apply-marker'
import type { MarkerCorners } from '../../calibration/detect-markers'
import { ArucoMarker, type MarkerCornerPoints } from '../aruco-marker'
import { Project } from '../project'
import type { ProjectDto } from '../project/ProjectDto'
import { Serialization } from '../Serialization'
import { Viewpoint } from '../viewpoint'

const BATTERY_HOLDER = path.join(__dirname, 'fixtures', 'battery-holder-format-2.json')
const cornersAt = (u: number, v: number): MarkerCorners =>
  [{ u, v }, { u: u + 100, v }, { u: u + 100, v: v + 100 }, { u, v: v + 100 }]

function projectWithViews(count: number): { project: Project; views: Viewpoint[] } {
  const project = Project.create('P')
  const views = Array.from({ length: count }, (_, i) => Viewpoint.create(`V${i}`, `v${i}.png`, '', 1000, 800))
  views.forEach(view => project.addViewpoint(view))
  return { project, views }
}

describe('ArucoMarker', () => {
  it('survives a save, with its corners as references to the project points', () => {
    const { project, views } = projectWithViews(2)
    const anchor = createMarker(project, 1, 'floor', 'cm')
    const moved = createMarker(project, 1, 'floor', 'cm')
    placeMarkerCorners(project, views[0], anchor, cornersAt(10, 20))
    placeMarkerCorners(project, views[0], moved, cornersAt(400, 20))
    placeMarkerCorners(project, views[1], moved, cornersAt(300, 20))
    moved.setName('On the lid')

    const text = Serialization.serialize(project)
    const loaded = Serialization.deserialize(text)
    expect(Serialization.serialize(loaded)).toBe(text)

    const [first, second] = loaded.arucoMarkers
    expect(first).toMatchObject({ name: 'Marker_1', markerId: 1, size: 5, unit: 'cm', isAnchored: true })
    expect(second).toMatchObject({ name: 'On the lid', markerId: 1, size: 5, unit: 'cm', isAnchored: false })
    expect(first.viewpoints.map(v => v.name)).toEqual(['V0'])
    expect(second.viewpoints.map(v => v.name)).toEqual(['V0', 'V1'])
    for (const marker of [first, second]) {
      for (const corner of marker.corners) expect(loaded.worldPoints.has(corner as never)).toBe(true)
    }
  })

  it('locks the first marker as the world anchor and leaves later ones to the solver', () => {
    const { project } = projectWithViews(0)
    expect(createMarker(project, 1, 'floor', 'cm').corners.map(c => c.lockedXyz)).toEqual(
      [[-6, 0, -6], [-1, 0, -6], [-1, 0, -1], [-6, 0, -1]])
    // The unit is the project's, whatever is asked for the second one.
    const second = createMarker(project, 2, 'floor', 'm')
    expect(second.corners.map(c => c.lockedXyz)).toEqual(Array(4).fill([null, null, null]))
    expect(second).toMatchObject({ name: 'Marker_2', size: 10, unit: 'cm' })
  })

  it('moves the image points when a marker is detected again', () => {
    const { project, views: [view] } = projectWithViews(1)
    const marker = createMarker(project, 1, 'floor', 'cm')
    placeMarkerCorners(project, view, marker, cornersAt(10, 20))
    placeMarkerCorners(project, view, marker, cornersAt(11, 22))
    expect(project.imagePoints.size).toBe(4)
    expect(view.imagePoints.size).toBe(4)
    expect(view.getImagePointsForWorldPoint(marker.corners[0])).toMatchObject([{ u: 11, v: 22 }])
  })

  it('suggests the nearest marker with the same printed number, and each marker once', () => {
    const { project, views: [view] } = projectWithViews(1)
    const left = createMarker(project, 1, 'floor', 'cm')
    const detected = [{ id: 1, corners: cornersAt(400, 20) }, { id: 1, corners: cornersAt(10, 20) }, { id: 2, corners: cornersAt(700, 20) }]
    expect(suggestMarkers(project, view, detected)).toEqual([left, null, null])

    placeMarkerCorners(project, view, left, cornersAt(12, 20))
    expect(suggestMarkers(project, view, detected)).toEqual([null, left, null])

    const right = createMarker(project, 1, 'floor', 'cm')
    expect(suggestMarkers(project, view, detected)).toEqual([right, left, null])
  })

  it('goes when one of its corners is removed', () => {
    const { project } = projectWithViews(0)
    const marker = createMarker(project, 1, 'floor', 'cm')
    project.removeWorldPoint(marker.corners[2])
    expect(project.arucoMarkers.size).toBe(0)
  })

  it('refuses a corner used twice', () => {
    const { project } = projectWithViews(0)
    const [tl, tr, br] = createMarker(project, 1, 'floor', 'cm').corners
    const corners: MarkerCornerPoints = [tl, tr, br, br]
    expect(() => ArucoMarker.create('Bad', 1, 5, 'cm', corners)).toThrow('four different')
  })
})

describe('convertToFormat3', () => {
  const source = (): ProjectDto => JSON.parse(fs.readFileSync(BATTERY_HOLDER, 'utf8')) as ProjectDto

  it('makes the named points of Battery Holder a marker', () => {
    const before = source()
    const { project: dto } = convertToFormat3(before)
    const project = Serialization.deserialize(JSON.stringify(convertToFormat4(dto)))
    const [marker] = project.arucoMarkers
    expect(project.arucoMarkers.size).toBe(1)
    expect(marker).toMatchObject({ name: 'Marker_1', markerId: 1, size: 5, unit: 'cm', isAnchored: true })
    expect(marker.corners.map(c => c.name)).toEqual(['Marker_1_TL', 'Marker_1_TR', 'R', 'Marker_1_BL'])
    expect(marker.viewpoints).toHaveLength(3)
    expect(dto.worldPoints).toEqual(before.worldPoints)
    expect(dto.imagePoints).toEqual(before.imagePoints)
    expect(before.constraints.map(c => c.name).filter(name => !dto.constraints.some(c => c.name === name)))
      .toEqual(['Marker_1_coplanar'])
  })

  it('leaves named points that are not a square of the printed size alone', () => {
    const before = source()
    before.worldPoints[0].lockedXyz = [-7, 0, -6]
    const { project, notes } = convertToFormat3(before)
    expect(project.arucoMarkers).toEqual([])
    expect(project.constraints).toEqual(before.constraints)
    expect(notes[0]).toContain('left as ordinary points')
  })
})
