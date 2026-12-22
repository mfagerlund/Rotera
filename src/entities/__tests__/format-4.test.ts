/** Format 4 gives a project one world unit, taken from its markers. */
import type { Format3Dto } from '../../../scripts/format-3'
import { convertToFormat4, type Format4Dto } from '../../../scripts/format-4'
import { createMarker } from '../../calibration/apply-marker'
import { Project } from '../project'
import { Serialization } from '../Serialization'
import type { ProjectDto } from '../project/ProjectDto'

/** A project with two markers, as format 4 and as format 3 stored it. */
function formats(...units: ('mm' | 'cm' | 'm')[]): { current: Format4Dto; old: Format3Dto } {
  const project = Project.create('P')
  project.worldUnit = units[0] ?? 'm'
  units.forEach((_, i) => createMarker(project, i, 5, 'floor'))
  const dto = JSON.parse(Serialization.serialize(project)) as ProjectDto
  const current: Format4Dto = {
    ...dto,
    formatVersion: 4,
    arucoMarkers: dto.arucoMarkers.map(({ id, name, markerId, cornerIds }) => ({ id, name, markerId, size: 5, cornerIds })),
  }
  const { worldUnit: _unit, ...rest } = current
  const old: Format3Dto = {
    ...rest,
    formatVersion: 3,
    measurementUnits: 'meters',
    arucoMarkers: current.arucoMarkers.map((marker, i) => ({ ...marker, unit: units[i] })),
  }
  return { current, old }
}

describe('convertToFormat4', () => {
  it('moves the unit of the markers to the project', () => {
    const { current, old } = formats('cm', 'cm')
    const converted = convertToFormat4(old)
    expect(converted).toEqual(current)
    expect(converted.worldUnit).toBe('cm')
    expect(converted).not.toHaveProperty('measurementUnits')
  })

  it('uses metres without a marker', () => {
    const { current, old } = formats()
    expect(convertToFormat4(old)).toEqual(current)
    expect(current.worldUnit).toBe('m')
  })

  it('refuses markers in different units, and other formats', () => {
    expect(() => convertToFormat4(formats('cm', 'mm').old)).toThrow('is in mm, the first marker in cm')
    expect(() => convertToFormat4({ ...formats().old, formatVersion: 2 })).toThrow('format 3')
  })
})
