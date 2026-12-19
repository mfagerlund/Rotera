/**
 * One-shot conversion of the calibration fixtures that were built against the old left-handed
 * camera (v = cy - fy*Y/Z). Their locks put "up" at Y = -10, so X, Y, Z formed a left-handed frame
 * against the image and only the mirrored camera could fit them. This mirrors world Y once:
 *
 * - lockedXyz / inferredXyz / optimizedXyz: y -> -y
 * - stored pose: position y -> -y, rotation R -> D R M with D = M = diag(1, -1, 1),
 *   which for q = [w, x, y, z] is [w, -x, y, -z]
 * - the stale `isZReflected` flag (ignored by the loader since the camera became right-handed)
 *   is removed, because the converted pose no longer means what that flag described.
 *
 * Run once: npx tsx scripts/convert-left-handed-fixtures.ts
 */
import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'optimization', '__tests__', 'fixtures', 'Calibration')
const FILES = [
  'Full Solve.json',
  'Fixture With 2-1 Image 2.json',
  'Fixture With 2 Image 2.json',
  'No Vanisining Lines.json',
  'No Vanisining Lines.rotera',
]

type Xyz = [number | null, number | null, number | null]

interface PointDto { lockedXyz?: Xyz; inferredXyz?: Xyz; optimizedXyz?: Xyz }
interface ViewpointDto { position: [number, number, number]; rotation: [number, number, number, number]; isZReflected?: boolean }
interface ProjectDto { worldPoints: PointDto[]; viewpoints: ViewpointDto[] }

const negY = (v: number | null): number | null => (v === null || v === 0 ? v : -v)

function mirrorY(xyz: Xyz | undefined): Xyz | undefined {
  return xyz ? [xyz[0], negY(xyz[1]), xyz[2]] : xyz
}

for (const file of FILES) {
  const full = path.join(DIR, file)
  const text = fs.readFileSync(full, 'utf8')
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const dto = JSON.parse(text) as ProjectDto

  for (const wp of dto.worldPoints) {
    wp.lockedXyz = mirrorY(wp.lockedXyz)
    wp.inferredXyz = mirrorY(wp.inferredXyz)
    wp.optimizedXyz = mirrorY(wp.optimizedXyz)
  }
  for (const vp of dto.viewpoints) {
    const [w, x, y, z] = vp.rotation
    vp.rotation = [w, negY(x) ?? 0, y, negY(z) ?? 0]
    vp.position = [vp.position[0], negY(vp.position[1]) ?? 0, vp.position[2]]
    delete vp.isZReflected
  }

  const out = JSON.stringify(dto, null, 2).replace(/\n/g, eol) + (text.endsWith('\n') ? eol : '')
  fs.writeFileSync(full, out)
  console.log(`converted ${file}`)
}
