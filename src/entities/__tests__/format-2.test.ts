/**
 * Format 2: stored solutions belong to the right-handed camera. The shipped examples must open that way,
 * older files must be refused, and the converter must turn each kind of old solution into one that
 * reprojects onto its image points.
 */
import * as fs from 'fs'
import * as path from 'path'
import { convertToFormat2, type ConversionReport } from '../../../scripts/format-2'
import { convertToFormat3 } from '../../../scripts/format-3'
import { convertToFormat4 } from '../../../scripts/format-4'
import { convertToFormat5 } from '../../../scripts/format-5'
import { convertToFormat6 } from '../../../scripts/format-6'
import { projectToPixel } from '../../utils/projection'
import { Serialization } from '../Serialization'
import type { Project } from '../project'
import type { ProjectDto } from '../project/ProjectDto'
import { Project as ProjectEntity } from '../project'
import { WorldPoint } from '../world-point'
import { Viewpoint } from '../viewpoint'
import { ImagePoint } from '../imagePoint'

const EXAMPLES = path.join(process.cwd(), 'public', 'examples')
/** Its stored solution was a failed solve before the conversion too. */
const FAILED_SOLVES = ['Tower 1, 1 Img.rotera']

function medianError(project: Project): number {
  const errors: number[] = []
  for (const ip of project.imagePoints) {
    const xyz = ip.worldPoint.optimizedXyz
    if (!xyz) continue
    const pixel = projectToPixel(xyz, ip.viewpoint)
    errors.push(pixel ? Math.hypot(pixel.u - ip.u, pixel.v - ip.v) : Infinity)
  }
  return errors.sort((a, b) => a - b)[Math.floor(errors.length / 2)]
}

const POINTS: [number, number, number][] = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10], [10, 10, 3]]
const TILTED: [number, number, number, number] = [Math.cos(0.2), Math.sin(0.2) * 0.6, Math.sin(0.2) * 0.8, 0]

/** A solved right-handed project, as a DTO in the current format. */
function solvedDto(locks: [number | null, number | null, number | null][] = []): ProjectDto {
  const project = ProjectEntity.create('P')
  const viewpoint = Viewpoint.create('V', 'v.png', '', 1000, 800, { focalLength: 900, position: [2, 3, -40], rotation: TILTED })
  project.addViewpoint(viewpoint)
  POINTS.forEach((xyz, i) => {
    const wp = WorldPoint.create(`W${i}`, { lockedXyz: locks[i] ?? [null, null, null], optimizedXyz: xyz })
    project.addWorldPoint(wp)
    const pixel = projectToPixel(xyz, viewpoint)
    if (!pixel) throw new Error('test point behind the camera')
    const ip = ImagePoint.create(wp, viewpoint, pixel.u, pixel.v)
    viewpoint.addImagePoint(ip)
    wp.addImagePoint(ip)
    project.addImagePoint(ip)
  })
  // Without the view settings, which have other names in the old formats
  const { viewSettings: _settings, ...dto } = JSON.parse(Serialization.serialize(project)) as ProjectDto
  return dto
}

/** The same picture as the old camera stored it: the scene mirrored in world Y. */
function mirrorInY(dto: ProjectDto): ProjectDto {
  for (const wp of dto.worldPoints) {
    if (wp.optimizedXyz) wp.optimizedXyz[1] *= -1
    if (wp.lockedXyz[1]) wp.lockedXyz[1] *= -1
  }
  for (const vp of dto.viewpoints) {
    vp.position[1] *= -1
    const [w, x, y, z] = vp.rotation
    vp.rotation = [w, -x, y, -z]
  }
  return { ...dto, formatVersion: 1 }
}

/** Format 0 or 1 all the way to the current format. */
function convert(source: unknown): { project: ProjectDto; report: ConversionReport } {
  const { project, report } = convertToFormat2(source)
  return { project: convertToFormat6(convertToFormat5(convertToFormat4(convertToFormat3(project).project))), report }
}

const open = (dto: ProjectDto): Project => Serialization.deserialize(JSON.stringify(dto))
const locksOf = (dto: ProjectDto): unknown => dto.worldPoints.map(wp => wp.lockedXyz)

describe('shipped examples', () => {
  const files = (fs.readdirSync(EXAMPLES, { recursive: true, encoding: 'utf8' })).filter(f => f.endsWith('.rotera'))

  it.each(files)('%s opens with its solution on its image points', file => {
    const text = fs.readFileSync(path.join(EXAMPLES, file), 'utf8')
    expect(text).not.toContain('isZReflected')
    const project = Serialization.deserialize(text)
    if (!FAILED_SOLVES.includes(path.basename(file))) expect(medianError(project)).toBeLessThan(45)
  })
})

describe('old formats', () => {
  it.each([undefined, 1, 2, 3, 4, 5])('refuses format %s and names the converter', formatVersion => {
    const text = JSON.stringify({ ...solvedDto(), formatVersion })
    expect(() => Serialization.deserialize(text)).toThrow('convert-project-format.ts')
  })

  it('refuses a newer format', () => {
    expect(() => Serialization.deserialize(JSON.stringify({ ...solvedDto(), formatVersion: 7 }))).toThrow('newer')
  })
})

describe('convertToFormat2', () => {
  it('leaves a solution that is already right-handed alone', () => {
    const dto = solvedDto()
    const { project, report } = convert({ ...dto, formatVersion: 1 })
    expect(report.kind).toBe('keep')
    expect(project).toEqual(dto)
  })

  it('turns a camera with all axes negated around, without moving points', () => {
    const dto = solvedDto()
    const [w, x, y, z] = dto.viewpoints[0].rotation
    // Undoing diag(-1, 1, -1) * R: the turn is its own inverse up to the sign of the quaternion.
    dto.viewpoints[0].rotation = [-y, z, w, -x]
    const { project, report } = convert({ ...dto, formatVersion: 1 })
    expect(report.kind).toBe('reflected')
    expect(project.worldPoints).toEqual(dto.worldPoints)
    expect(medianError(open(project))).toBeLessThan(0.01)
  })

  // Which lock leaves which axis free: Z first, then X, then Y.
  it.each([
    ['Z', [[0, 0, null], [10, null, null], [null, 10, null]]],
    ['X', [[0, 0, 0], [null, null, null], [null, 10, null], [null, null, 10]]],
    ['Y', [[0, 0, 0], [10, 0, 0], [null, null, null], [null, null, 10]]],
  ] as const)('mirrors world %s, the axis without a signed lock, and keeps the locks', (axis, locks) => {
    const old = mirrorInY(solvedDto(locks.map(l => [...l] as [number | null, number | null, number | null])))
    // Those locks were typed by the user and are not part of the mirrored solution.
    const { project, report } = convert(old)
    expect(report).toMatchObject({ kind: 'mirrored', mirroredAxis: axis, locksMirrored: false })
    expect(locksOf(project)).toEqual(locksOf(old))
    expect(medianError(open(project))).toBeLessThan(0.01)
  })

  it('mirrors Y in the locks too when every axis has a signed lock', () => {
    const dto = solvedDto([[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]])
    const { project, report } = convert(mirrorInY(JSON.parse(JSON.stringify(dto)) as ProjectDto))
    expect(report).toMatchObject({ kind: 'mirrored', mirroredAxis: 'Y', locksMirrored: true })
    expect(locksOf(project)).toEqual(locksOf(dto))
    expect(medianError(open(project))).toBeLessThan(0.01)
  })

  it('leaves a failed solve as it is and says so', () => {
    const dto = { ...solvedDto(), formatVersion: 1 }
    dto.imagePoints.forEach((ip, i) => { ip.u = i % 2 ? 0 : 1000; ip.v = i % 2 ? 800 : 0 })
    const { project, report } = convert(dto)
    expect(report.kind).toBe('unusable')
    expect(report.notes).toHaveLength(1)
    expect(project).toEqual({ ...dto, formatVersion: 6 })
  })

  it('renames the line directions of format 0', () => {
    const lines = ['horizontal', 'vertical', 'x-aligned', 'z-aligned', 'free'].map(direction => ({ direction }))
    const { project } = convert({ ...solvedDto(), formatVersion: undefined, lines })
    expect(project.lines.map(l => l.direction)).toEqual(['xz', 'y', 'x', 'z', 'free'])
  })
})
