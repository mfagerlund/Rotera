/** ArUco markers are entities: they survive a save, and format 2 projects get them from their point names. */
import * as fs from 'fs'
import * as path from 'path'
import { convertToFormat3 } from '../../../scripts/format-3'
import { convertToFormat4 } from '../../../scripts/format-4'
import { convertToFormat5 } from '../../../scripts/format-5'
import { convertToFormat6 } from '../../../scripts/format-6'
import { createMarker, placeMarkerCorners, suggestMarkers } from '../../calibration/apply-marker'
import type { MarkerCorners } from '../../calibration/detect-markers'
import { getSuggestedMarkerSize } from '../../calibration/marker-registry'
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
  project.worldUnit = 'cm'
  const views = Array.from({ length: count }, (_, i) => Viewpoint.create(`V${i}`, `v${i}.png`, '', 1000, 800))
  views.forEach(view => project.addViewpoint(view))
  return { project, views }
}

describe('ArucoMarker', () => {
  it('survives a save, with its corners as references to the project points', () => {
    const { project, views } = projectWithViews(2)
    const anchor = createMarker(project, 1, 5, 'floor')
    const moved = createMarker(project, 1, 5, 'floor')
    placeMarkerCorners(project, views[0], anchor, cornersAt(10, 20))
    placeMarkerCorners(project, views[0], moved, cornersAt(400, 20))
    placeMarkerCorners(project, views[1], moved, cornersAt(300, 20))
    moved.setName('On the lid')

    const text = Serialization.serialize(project)
    const loaded = Serialization.deserialize(text)
    expect(Serialization.serialize(loaded)).toBe(text)

    const [first, second] = loaded.arucoMarkers
    expect(loaded.worldUnit).toBe('cm')
    expect(first).toMatchObject({ name: 'Marker_1', markerId: 1, size: 5, isAnchored: true })
    expect(second).toMatchObject({ name: 'On the lid', markerId: 1, size: 5, isAnchored: false })
    expect(first.viewpoints.map(v => v.name)).toEqual(['V0'])
    expect(second.viewpoints.map(v => v.name)).toEqual(['V0', 'V1'])
    for (const marker of [first, second]) {
      for (const corner of marker.corners) expect(loaded.worldPoints.has(corner as never)).toBe(true)
    }
  })

  it('locks the first marker as the world anchor and leaves later ones to the solver', () => {
    const { project } = projectWithViews(0)
    expect(createMarker(project, 1, 5, 'floor').corners.map(c => c.lockedXyz)).toEqual(
      [[-6, 0, -6], [-1, 0, -6], [-1, 0, -1], [-6, 0, -1]])
    const second = createMarker(project, 2, 10, 'floor')
    expect(second.corners.map(c => c.lockedXyz)).toEqual(Array(4).fill([null, null, null]))
    expect(second).toMatchObject({ name: 'Marker_2', size: 10 })
  })

  it('moves the image points when a marker is detected again', () => {
    const { project, views: [view] } = projectWithViews(1)
    const marker = createMarker(project, 1, 5, 'floor')
    placeMarkerCorners(project, view, marker, cornersAt(10, 20))
    placeMarkerCorners(project, view, marker, cornersAt(11, 22))
    expect(project.imagePoints.size).toBe(4)
    expect(view.imagePoints.size).toBe(4)
    expect(view.getImagePointsForWorldPoint(marker.corners[0])).toMatchObject([{ u: 11, v: 22 }])
  })

  it('suggests the nearest marker with the same printed number, and each marker once', () => {
    const { project, views: [view] } = projectWithViews(1)
    const left = createMarker(project, 1, 5, 'floor')
    const detected = [{ id: 1, corners: cornersAt(400, 20) }, { id: 1, corners: cornersAt(10, 20) }, { id: 2, corners: cornersAt(700, 20) }]
    expect(suggestMarkers(project, view, detected)).toEqual([left, null, null])

    placeMarkerCorners(project, view, left, cornersAt(12, 20))
    expect(suggestMarkers(project, view, detected)).toEqual([null, left, null])

    const right = createMarker(project, 1, 5, 'floor')
    expect(suggestMarkers(project, view, detected)).toEqual([right, left, null])
  })

  it.each([['mm', 50, 10], ['cm', 5, 1], ['m', 0.05, 0.01], ['in', 1.968504, 0.393701], ['ft', 0.164042, 0.032808]] as const)(
    'puts the 5 cm sheet at its printed place in %s', (unit, size, gap) => {
      const { project } = projectWithViews(0)
      project.worldUnit = unit
      expect(getSuggestedMarkerSize(1, unit)).toBeCloseTo(size, 6)
      const [tl, , br] = createMarker(project, 1, size, 'floor').corners
      br.lockedXyz.forEach((v, axis) => expect(v).toBeCloseTo([-gap, 0, -gap][axis], 5))
      tl.lockedXyz.forEach((v, axis) => expect(v).toBeCloseTo([-gap - size, 0, -gap - size][axis], 5))
    })

  it('takes a print Rotera does not know, with its corner at the origin', () => {
    const { project } = projectWithViews(0)
    expect(getSuggestedMarkerSize(77, 'cm')).toBeNull()
    const marker = createMarker(project, 77, 4.2, 'floor')
    expect(marker).toMatchObject({ markerId: 77, size: 4.2 })
    expect(marker.corners.map(c => c.lockedXyz)).toEqual([[-4.2, 0, -4.2], [0, 0, -4.2], [0, 0, 0], [-4.2, 0, 0]])
  })

  it('moves the locks of the anchor with its size, around the corner nearest the origin', () => {
    const { project } = projectWithViews(0)
    const anchor = createMarker(project, 1, 5, 'floor')
    const free = createMarker(project, 2, 10, 'floor')
    anchor.setSize(4)
    free.setSize(9)
    expect(anchor.size).toBe(4)
    expect(anchor.corners.map(c => c.lockedXyz)).toEqual([[-5, 0, -5], [-1, 0, -5], [-1, 0, -1], [-5, 0, -1]])
    expect(free.size).toBe(9)
    expect(free.corners.map(c => c.lockedXyz)).toEqual(Array(4).fill([null, null, null]))
  })

  it.each([0, -1, NaN, Infinity])('refuses the size %s', size => {
    const { project } = projectWithViews(0)
    const marker = createMarker(project, 1, 5, 'floor')
    expect(() => marker.setSize(size)).toThrow('positive size')
    expect(marker.size).toBe(5)
  })

  it('goes when one of its corners is removed', () => {
    const { project } = projectWithViews(0)
    const marker = createMarker(project, 1, 5, 'floor')
    project.removeWorldPoint(marker.corners[2])
    expect(project.arucoMarkers.size).toBe(0)
  })

  it('refuses a corner used twice', () => {
    const { project } = projectWithViews(0)
    const [tl, tr, br] = createMarker(project, 1, 5, 'floor').corners
    const corners: MarkerCornerPoints = [tl, tr, br, br]
    expect(() => ArucoMarker.create('Bad', 1, 5, corners)).toThrow('four different')
  })
})

describe('ArucoMarker of unknown size', () => {
  it('locks the anchor at an edge of 1, at its printed place on the sheet', () => {
    const { project } = projectWithViews(0)
    const anchor = createMarker(project, 1, null, 'floor')
    expect(anchor).toMatchObject({ size: null, isAnchored: true, fixedEdge: 1 })
    expect(anchor.corners.map(c => c.lockedXyz)).toEqual([[-1.2, 0, -1.2], [-0.2, 0, -1.2], [-0.2, 0, -0.2], [-1.2, 0, -0.2]])

    anchor.setSize(5)
    expect(anchor.fixedEdge).toBe(5)
    expect(anchor.corners.map(c => c.lockedXyz)).toEqual([[-6, 0, -6], [-1, 0, -6], [-1, 0, -1], [-6, 0, -1]])
  })

  it('gives every marker printed at the same size a size measured on one of them', () => {
    const { project } = projectWithViews(0)
    const [anchor, second, other] = [1, 2, 3].map(id => createMarker(project, id, null, 'floor'))
    expect(second.fixedEdge).toBeNull()
    second.setSameSizeAs(anchor)
    expect(second.fixedEdge).toBe(1)
    second.setSize(5)
    expect([anchor, second, other].map(marker => marker.size)).toEqual([5, 5, null])
    expect(anchor.corners[2].lockedXyz).toEqual([-1, 0, -1])

    second.setSameSizeAs(null)
    second.setSize(null)
    expect([anchor, second].map(marker => marker.size)).toEqual([5, null])
    expect(anchor.sameSizeMarkers).toEqual([])
  })

  it('no longer shares its size after it is removed', () => {
    const { project } = projectWithViews(0)
    const [anchor, second] = [1, 2].map(id => createMarker(project, id, null, 'floor'))
    second.setSameSizeAs(anchor)
    project.removeArucoMarker(anchor)
    expect(second).toMatchObject({ sameSizeMarkers: [], fixedEdge: null })
  })

  it('survives a save, still sharing', () => {
    const { project } = projectWithViews(0)
    const [first, second] = [1, 2, 3].map(id => createMarker(project, id, null, 'floor'))
    first.setSameSizeAs(second)
    const text = Serialization.serialize(project)
    const loaded = Serialization.deserialize(text)
    expect(Serialization.serialize(loaded)).toBe(text)
    const [a, b, c] = loaded.arucoMarkers
    expect(a.sameSizeMarkers).toEqual([b])
    b.setSize(4)
    expect([a, b, c].map(marker => marker.size)).toEqual([4, 4, null])
  })
})

describe('convertToFormat3', () => {
  const source = (): ProjectDto => JSON.parse(fs.readFileSync(BATTERY_HOLDER, 'utf8')) as ProjectDto

  it('makes the named points of Battery Holder a marker', () => {
    const before = source()
    const { project: dto } = convertToFormat3(before)
    const project = Serialization.deserialize(JSON.stringify(convertToFormat6(convertToFormat5(convertToFormat4(dto)))))
    const [marker] = project.arucoMarkers
    expect(project.worldUnit).toBe('cm')
    expect(project.arucoMarkers.size).toBe(1)
    expect(marker).toMatchObject({ name: 'Marker_1', markerId: 1, size: 5, isAnchored: true })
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
