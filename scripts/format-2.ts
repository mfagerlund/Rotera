/**
 * Converts one project from format 0 or 1 to format 2. Used by the command line script
 * (convert-to-format-2.ts) and by the one-time rescue of old browser storage (legacy-rescue.ts);
 * the app itself opens format 2 only.
 *
 * Format 2 means: the stored solution belongs to the right-handed camera (+X right, +Y down,
 * +Z forward, v = cy + fy*Y/Z). Files of format 1 hold one of three kinds, and only the
 * reprojection error against the image points tells them apart:
 *
 * - keep:      already right-handed (saved after the camera changed).
 * - reflected: solved with all camera axes negated (`isZReflected`, often not stored), so every point
 *              lies behind the camera. Turning the camera 180 degrees about its own Y fixes it.
 * - mirrored:  solved with v = cy - fy*Y/Z. The scene is a mirror image: one world axis changes sign
 *              in points and cameras. An axis without a signed coordinate lock is free to change;
 *              Z is tried first, then X, then Y, so that up stays up. When all three axes carry signed
 *              locks, the locks themselves are left-handed and Y is mirrored in them as well.
 *
 * A stored solution that fits none of the three is a failed solve: it is left as it is and reported.
 */
import { projectPointToPixel } from '../src/optimization/analytical/project-point-plain'
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { ViewpointDto } from '../src/entities/viewpoint/ViewpointDto'

type Vec3 = [number, number, number]
type Quat = [number, number, number, number]
type OldViewpointDto = ViewpointDto & { isZReflected?: boolean }

export type SolutionKind = 'keep' | 'reflected' | 'mirrored' | 'unsolved' | 'unusable'

export interface ConversionReport {
  kind: SolutionKind
  /** The world axis that changed sign, for a mirrored solution. */
  mirroredAxis?: 'X' | 'Y' | 'Z'
  /** True when lockedXyz and fixed-point targets were mirrored too. */
  locksMirrored: boolean
  /** Median reprojection error in pixels of the converted solution. */
  medianError?: number
  notes: string[]
}

/** A solution further off than this share of the image diagonal is a failed solve. */
const MAX_ERROR_SHARE = 0.05

const LINE_DIRECTIONS_0: Record<string, string> = {
  horizontal: 'xz',
  vertical: 'y',
  'x-aligned': 'x',
  'z-aligned': 'z',
}

const negate = (v: number): number => (v === 0 ? 0 : -v)

function mirrored<T extends (number | null)[]>(xyz: T, axis: number): T {
  return xyz.map((v, i) => (i === axis && v !== null ? negate(v) : v)) as T
}

/** diag(-1, 1, -1) * R: the camera turned 180 degrees about its own Y axis. */
function turnedAboutY([w, x, y, z]: Quat): Quat {
  return [negate(y), z, w, negate(x)]
}

/** diag(1, -1, 1) * R * M, with M the mirror of one world axis. */
function mirroredRotation([w, x, y, z]: Quat, axis: number): Quat {
  if (axis === 0) return [z, y, x, w]
  if (axis === 1) return [w, negate(x), y, negate(z)]
  return [x, w, negate(z), negate(y)]
}

function medianError(viewpoints: ViewpointDto[], points: Map<string, Vec3>, project: ProjectDto): number | null {
  const byId = new Map(viewpoints.map(vp => [vp.id, vp]))
  const errors: number[] = []
  for (const ip of project.imagePoints) {
    const vp = byId.get(ip.viewpointId)
    const xyz = points.get(ip.worldPointId)
    if (!vp || !xyz) continue
    const pixel = projectPointToPixel(xyz, vp.position, vp.rotation, {
      fx: vp.focalLength,
      fy: vp.focalLength * vp.aspectRatio,
      cx: vp.principalPointX,
      cy: vp.principalPointY,
      k1: vp.radialDistortion[0],
      k2: vp.radialDistortion[1],
      k3: vp.radialDistortion[2],
      p1: vp.tangentialDistortion[0],
      p2: vp.tangentialDistortion[1],
    })
    errors.push(pixel ? Math.hypot(pixel[0] - ip.u, pixel[1] - ip.v) : Infinity)
  }
  if (errors.length === 0) return null
  return errors.sort((a, b) => a - b)[Math.floor(errors.length / 2)]
}

/** The camera's image y axis changes sign, and with it the tangential term along it. */
function withRotation(vp: OldViewpointDto, rotation: Quat, position: Vec3): OldViewpointDto {
  const [p1, p2] = vp.tangentialDistortion
  return { ...vp, rotation, position, tangentialDistortion: [negate(p1), p2] }
}

function signedLockAxes(project: ProjectDto): [boolean, boolean, boolean] {
  const signed: [boolean, boolean, boolean] = [false, false, false]
  const see = (xyz: (number | null)[]): void => xyz.forEach((v, i) => { if (v) signed[i] = true })
  for (const wp of project.worldPoints) see(wp.lockedXyz)
  for (const c of project.constraints) if (c.type === 'fixed_point') see(c.targetPosition)
  return signed
}

export function convertToFormat2(source: unknown): { project: ProjectDto; report: ConversionReport } {
  const project = JSON.parse(JSON.stringify(source)) as ProjectDto
  const version = (source as { formatVersion?: number }).formatVersion ?? 0
  if (version !== 0 && version !== 1) throw new Error(`Expected a project of format 0 or 1, got ${version}.`)

  if (version === 0) {
    for (const line of project.lines) {
      const direction: string = line.direction
      line.direction = (LINE_DIRECTIONS_0[direction] ?? 'free') as typeof line.direction
    }
  }
  project.formatVersion = 2

  const report = convertSolution(project)
  for (const vp of project.viewpoints as OldViewpointDto[]) delete vp.isZReflected
  return { project, report }
}

function convertSolution(project: ProjectDto): ConversionReport {
  const report: ConversionReport = { kind: 'unsolved', locksMirrored: false, notes: [] }
  const viewpoints = project.viewpoints as OldViewpointDto[]
  const points = new Map<string, Vec3>()
  for (const wp of project.worldPoints) if (wp.optimizedXyz) points.set(wp.id, wp.optimizedXyz)

  const signed = signedLockAxes(project)
  const locksLeftHanded = signed.every(Boolean)
  const axis = [2, 0, 1].find(a => !signed[a]) ?? 1

  const mirroredPoints = new Map(Array.from(points, ([id, xyz]) => [id, mirrored(xyz, axis)]))
  const candidates = [
    { kind: 'keep' as const, viewpoints, points },
    { kind: 'reflected' as const, viewpoints: viewpoints.map(vp => withRotation(vp, turnedAboutY(vp.rotation), vp.position)), points },
    {
      kind: 'mirrored' as const,
      viewpoints: viewpoints.map(vp => withRotation(vp, mirroredRotation(vp.rotation, axis), mirrored(vp.position, axis))),
      points: mirroredPoints,
    },
  ].map(c => ({ ...c, error: medianError(c.viewpoints, c.points, project) }))

  if (candidates[0].error === null) {
    if (locksLeftHanded) report.notes.push('no stored solution, and all three axes have signed locks: check that X, Y, Z form a right-handed frame')
    return report
  }

  const best = candidates.reduce((a, b) => ((b.error ?? Infinity) < (a.error ?? Infinity) ? b : a))
  const error = best.error ?? Infinity
  const diagonal = Math.max(...viewpoints.map(vp => Math.hypot(vp.imageWidth, vp.imageHeight)))
  if (error > MAX_ERROR_SHARE * diagonal) {
    report.kind = 'unusable'
    report.notes.push(`the stored solution misses its image points by ${error.toFixed(0)} px: left as it is, solve again`)
    return report
  }

  report.kind = best.kind
  report.medianError = error
  project.viewpoints = best.viewpoints
  if (best.kind !== 'mirrored') return report

  report.mirroredAxis = (['X', 'Y', 'Z'] as const)[axis]
  report.locksMirrored = locksLeftHanded
  for (const wp of project.worldPoints) {
    if (wp.optimizedXyz) wp.optimizedXyz = mirrored(wp.optimizedXyz, axis)
    if (!locksLeftHanded) continue
    wp.lockedXyz = mirrored(wp.lockedXyz, axis)
    if (wp.inferredXyz) wp.inferredXyz = mirrored(wp.inferredXyz, axis)
  }
  if (locksLeftHanded) {
    for (const c of project.constraints) if (c.type === 'fixed_point') c.targetPosition = mirrored(c.targetPosition, axis)
  }
  return report
}
