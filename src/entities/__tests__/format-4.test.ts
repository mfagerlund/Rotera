/** Format 4 gives a project one world unit, taken from its markers. */
import type { Format3Dto } from '../../../scripts/format-3'
import { convertToFormat4, type Format4Dto } from '../../../scripts/format-4'
import { convertToFormat5, type Format5Dto } from '../../../scripts/format-5'
import { convertToFormat6 } from '../../../scripts/format-6'
import { createMarker } from '../../calibration/apply-marker'
import { Project } from '../project'
import { Serialization } from '../Serialization'
import type { ProjectDto } from '../project/ProjectDto'

/** A project with two markers, as formats 5, 4 and 3 stored it. */
function formats(...units: ('mm' | 'cm' | 'm')[]): { format5: Format5Dto; format4: Format4Dto; old: Format3Dto } {
  const project = Project.create('P')
  project.worldUnit = units[0] ?? 'm'
  units.forEach((_, i) => createMarker(project, i, 5, 'floor'))
  const dto = JSON.parse(Serialization.serialize(project)) as ProjectDto
  const format5: Format5Dto = {
    ...dto,
    formatVersion: 5,
    arucoMarkers: dto.arucoMarkers.map(({ id, name, markerId, cornerIds }) => ({ id, name, markerId, size: 5, cornerIds })),
  }
  const { circles: _circles, ...withoutCircles } = format5
  const format4: Format4Dto = { ...withoutCircles, formatVersion: 4 }
  const { worldUnit: _unit, ...rest } = format4
  const old: Format3Dto = {
    ...rest,
    formatVersion: 3,
    measurementUnits: 'meters',
    arucoMarkers: format4.arucoMarkers.map((marker, i) => ({ ...marker, unit: units[i] })),
  }
  return { format5, format4, old }
}

describe('convertToFormat4', () => {
  it('moves the unit of the markers to the project', () => {
    const { format4, old } = formats('cm', 'cm')
    const converted = convertToFormat4(old)
    expect(converted).toEqual(format4)
    expect(converted.worldUnit).toBe('cm')
    expect(converted).not.toHaveProperty('measurementUnits')
    expect(Serialization.deserialize(JSON.stringify(convertToFormat6(convertToFormat5(converted)))).worldUnit).toBe('cm')
  })

  it('uses metres without a marker', () => {
    const { format4, old } = formats()
    expect(convertToFormat4(old)).toEqual(format4)
    expect(format4.worldUnit).toBe('m')
  })

  it('refuses markers in different units, and other formats', () => {
    expect(() => convertToFormat4(formats('cm', 'mm').old)).toThrow('is in mm, the first marker in cm')
    expect(() => convertToFormat4({ ...formats().old, formatVersion: 2 })).toThrow('format 3')
  })
})

describe('convertToFormat5', () => {
  it('adds an empty list of circles', () => {
    const { format5, format4 } = formats('cm')
    expect(convertToFormat5(format4)).toEqual(format5)
    expect(() => convertToFormat5(format5)).toThrow('format 4')
  })
})
