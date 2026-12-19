/**
 * Orientation report for calibration fixtures.
 *
 * For each fixture: run optimizeProject with production defaults, then report
 *   - lock violations: optimizedXyz components that contradict lockedXyz
 *   - up: for how many cameras world +Y points up in the image (pixel-space check,
 *     independent of the internal camera convention)
 *   - behind: observed points with depth <= 0
 *   - median reprojection error
 *
 * Usage: npx tsx scripts/handedness-report.ts [fixture name substring ...]
 */
import * as fs from 'fs'
import * as path from 'path'
import { loadProjectFromJson } from '../src/store/project-serialization'
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS, setVerbosity } from '../src/optimization/optimize-project'
import { projectToPixel } from '../src/utils/projection'

const FIXTURES_DIR = path.join(process.cwd(), 'src', 'optimization', '__tests__', 'fixtures', 'Calibration')

async function report(file: string): Promise<string> {
  const project = loadProjectFromJson(fs.readFileSync(path.join(FIXTURES_DIR, file), 'utf8'))
  const result = await optimizeProject(project, { ...OPTIMIZE_PROJECT_DEFAULTS, verbose: false })

  const violations: string[] = []
  for (const wp of project.worldPoints) {
    if (!wp.optimizedXyz) continue
    for (let i = 0; i < 3; i++) {
      const locked = wp.lockedXyz[i]
      if (locked !== null && Math.abs(wp.optimizedXyz[i] - locked) > 1e-3 * Math.max(1, Math.abs(locked))) {
        violations.push(`${wp.name}.${'XYZ'[i]} locked=${locked} got=${wp.optimizedXyz[i].toFixed(3)}`)
      }
    }
  }

  let upCams = 0
  let downCams = 0
  let behind = 0
  for (const vp of project.viewpoints) {
    let up = 0
    let down = 0
    for (const ip of vp.imagePoints) {
      const xyz = ip.worldPoint.optimizedXyz
      if (!xyz) continue
      const a = projectToPixel(xyz, vp)
      const b = projectToPixel([xyz[0], xyz[1] + 0.01, xyz[2]], vp)
      if (!a) { behind++; continue }
      if (!b) continue
      if (b.v < a.v) up++
      else down++
    }
    if (up + down === 0) continue
    if (up >= down) upCams++
    else downCams++
  }

  const median = result.medianReprojectionError
  return [
    file.padEnd(42),
    `median=${median === undefined ? 'n/a' : median.toFixed(3)}px`.padEnd(18),
    `up=${upCams}/${upCams + downCams}`.padEnd(8),
    `behind=${behind}`.padEnd(10),
    `violations=${violations.length}`,
    violations.length ? `\n    ${violations.join('\n    ')}` : '',
  ].join(' ')
}

async function main() {
  setVerbosity('normal')
  const filters = process.argv.slice(2)
  const files = fs.readdirSync(FIXTURES_DIR)
    .filter(f => f.endsWith('.json') || f.endsWith('.rotera'))
    .filter(f => filters.length === 0 || filters.some(s => f.includes(s)))
  const origLog = console.log
  for (const f of files) {
    console.log = () => {}
    let line: string
    try {
      line = await report(f)
    } catch (e) {
      line = `${f.padEnd(42)} ERROR ${(e as Error).message}`
    }
    console.log = origLog
    console.log(line)
  }
}

main()
