/**
 * Solve-quality report for a set of exported projects.
 *
 * Optimizes every project exactly as the project browser's "Optimize all" does (same options, same code
 * path) and prints a markdown table: path, quality colour, the RMS reprojection error behind the colour,
 * the largest single reprojection error, outliers, solve time.
 *
 * Input: a JSON array of { path, content }, content being the project JSON as a string. It is only read.
 * Each project is solved in its own process: logger and random generator are global state.
 *
 * Usage: npx tsx scripts/optimize-report.ts <all.json> [path substring ...]
 *        --workers=N   parallel processes (default 10)
 *        --log         print the optimizer's log instead of the table (sequential)
 */
import * as fs from 'fs'
import { fork } from 'child_process'
import { fileURLToPath } from 'url'
import { loadProjectFromJson } from '../src/store/project-serialization'
import { optimizeProject, getSolveQuality } from '../src/optimization/optimize-project'
import { projectToPixel } from '../src/utils/projection'

interface ProjectDoc {
  path: string
  content: string
}

interface Row {
  path: string
  label: string
  rms?: number
  max?: number
  worst: string
  residual?: number
  outliers: number
  seconds: number
  error?: string
}

const COLOURS: Record<string, string> = {
  'Survey-Grade': 'green',
  Excellent: 'green',
  Good: 'blue',
  Acceptable: 'yellow',
  Poor: 'red',
  Unknown: 'grey',
}

async function solve(doc: ProjectDoc): Promise<Row> {
  const start = performance.now()
  try {
    const project = loadProjectFromJson(doc.content)
    const result = await optimizeProject(project, {
      tolerance: 1e-6,
      maxIterations: 500,
      damping: 0.1,
      autoInitializeCameras: true,
      autoInitializeWorldPoints: true,
    })
    const seconds = (performance.now() - start) / 1000
    let max = 0
    let worst = ''
    for (const vp of project.viewpoints) {
      for (const ip of vp.imagePoints) {
        const xyz = ip.worldPoint.optimizedXyz
        const px = xyz && projectToPixel(xyz, vp)
        if (!px) continue
        const err = Math.hypot(px.u - ip.u, px.v - ip.v)
        if (err > max) {
          max = err
          worst = `${ip.worldPoint.name}@${vp.name}`
        }
      }
    }
    return {
      path: doc.path,
      label: getSolveQuality(result.rmsReprojectionError, result.residual).label,
      rms: result.rmsReprojectionError,
      max,
      worst,
      residual: result.residual,
      outliers: result.outliers?.length ?? 0,
      seconds,
      error: result.error ?? undefined,
    }
  } catch (e) {
    return { path: doc.path, label: 'Unknown', worst: '', outliers: 0, seconds: (performance.now() - start) / 1000, error: (e as Error).message }
  }
}

function solveInChild(file: string, path: string): Promise<Row> {
  return new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), [file, '--child', path], { silent: true, windowsHide: true })
    let row: Row | undefined
    let stderr = ''
    child.stdout?.resume()
    child.stderr?.on('data', d => { stderr += d })
    child.on('message', m => { row = m as Row })
    child.on('exit', code => row ? resolve(row) : reject(new Error(`${path}: exit ${code}\n${stderr}`)))
  })
}

function num(x: number | undefined, digits: number): string {
  return x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(digits)
}

function formatRow(r: Row): string {
  const cells = [r.path, COLOURS[r.label], r.label, num(r.rms, 3), num(r.max, 2), r.worst, num(r.residual, 3), String(r.outliers), num(r.seconds, 1), r.error ?? '']
  return `| ${cells.join(' | ')} |`
}

async function main() {
  const args = process.argv.slice(2)
  const file = args[0]
  const docs = JSON.parse(fs.readFileSync(file, 'utf8')) as ProjectDoc[]

  if (args[1] === '--child') {
    const row = await solve(docs.find(d => d.path === args[2])!)
    process.send!(row, () => process.exit(0))
    return
  }

  const filters = args.slice(1).filter(a => !a.startsWith('--'))
  const selected = docs.filter(d => filters.length === 0 || filters.some(f => d.path.includes(f)))

  if (args.includes('--log')) {
    for (const doc of selected) console.log(formatRow(await solve(doc)))
    return
  }

  const workers = Number(args.find(a => a.startsWith('--workers='))?.split('=')[1] ?? 10)
  const queue = [...selected]
  const rows: Row[] = []
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let doc = queue.shift(); doc; doc = queue.shift()) rows.push(await solveInChild(file, doc.path))
  }))
  rows.sort((a, b) => a.path.localeCompare(b.path))

  console.log('| Project | Colour | Quality | RMS px | Max px | Worst point | Residual | Outliers | Seconds | Error |')
  console.log('|---|---|---|---|---|---|---|---|---|---|')
  for (const r of rows) console.log(formatRow(r))
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(COLOURS[r.label], (counts.get(COLOURS[r.label]) ?? 0) + 1)
  console.log(`\n${rows.length} projects: ${Array.from(counts, ([c, n]) => `${n} ${c}`).join(', ')}`)
}

main()
