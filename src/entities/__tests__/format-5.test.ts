/** Format 5 lets the size of a marker be unknown, and shared with other markers. */
import type { Format4Dto } from '../../../scripts/format-4'
import { convertToFormat5 } from '../../../scripts/format-5'
import { createMarker } from '../../calibration/apply-marker'
import { Project } from '../project'
import type { ProjectDto } from '../project/ProjectDto'
import { Serialization } from '../Serialization'

/** A project with two sized markers, and the same project as format 4 stored it. */
function formats(): { current: ProjectDto; old: Format4Dto } {
  const project = Project.create('P')
  createMarker(project, 1, 5, 'floor')
  createMarker(project, 2, 10, 'floor')
  const current = JSON.parse(Serialization.serialize(project)) as ProjectDto
  const arucoMarkers = [5, 10].map((size, i) => {
    const { id, name, markerId, cornerIds } = current.arucoMarkers[i]
    return { id, name, markerId, size, cornerIds }
  })
  return { current, old: { ...current, formatVersion: 4, arucoMarkers } }
}

describe('convertToFormat5', () => {
  it('keeps the size of each marker as its own', () => {
    const { current, old } = formats()
    const converted = convertToFormat5(old)
    expect(converted).toEqual(current)
    const markers = Array.from(Serialization.deserialize(JSON.stringify(converted)).arucoMarkers)
    expect(markers.map(marker => marker.size)).toEqual([5, 10])
    expect(markers.map(marker => marker.sameSizeMarkers)).toEqual([[], []])
  })

  it('refuses other formats', () => {
    expect(() => convertToFormat5({ ...formats().old, formatVersion: 3 })).toThrow('format 4')
  })
})
