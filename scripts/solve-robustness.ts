/**
 * Robustness check of the solver: every small change to a project that solves must still solve.
 *
 * Each project is solved as it is, then in seeded variants:
 *   again       no change: solved from blank state, twice on one instance, and once more after save and load
 *   jitter:N    every click moved by 0.5-3 px
 *   click:N     one click moved by 3-5 px
 *   line:N      an axis-aligned line added between two known points whose places agree with it
 *   drop-click:N, drop-line:N, drop-constraint:N   one of them removed
 *
 * The unchanged project's solution, measured against the changed clicks, is a solution the variant is known
 * to have. The colour it would get is what the variant is held to, so that 3 px of noise on a 0.2 px project
 * does not count against the solver. Failures:
 *   throws      the solve throws (a project that no longer has an anchor or a scale is skipped)
 *   unconverged the variant does not converge though the unchanged project does
 *   colour      more than one colour step worse than the known solution (or, where that is red, over 3x its RMS)
 *   differs     two solves of the same project give different results
 *
 * Usage: npm run robustness -- [options] [project path substring ...]
 *        --projects=FILE  more projects: a JSON array of { path, content }, content being the project JSON as a
 *                         string. Repeatable. The examples and the test fixtures are always included.
 *        --seeds=N        variants of each kind per project (default 3)
 *        --first-seed=N   number of the first of them (default 1)
 *        --variant=ID     only this variant, such as jitter:2
 *        --write=FOLDER   save the failing variants as .rotera files
 *        --times=FILE     save the result and the seconds of every variant as tab-separated lines
 *        --log            print the optimizer's log of each solve (one process)
 *        --workers=N      parallel processes (default 16)
 * Exits with 1 when anything failed.
 */
import * as fs from 'fs'
import * as path from 'path'
import { fork } from 'child_process'
import { fileURLToPath } from 'url'
import type { ProjectDto } from '../src/entities/project/ProjectDto'
import type { CurveClickDto } from '../src/entities/curve-click'
import type { LineDirection } from '../src/entities/line'
import { loadProjectFromJson, saveProjectToJson } from '../src/store/project-serialization'
import { optimizeProject, getSolveQuality } from '../src/optimization/optimize-project'
import { optimizationLogs } from '../src/optimization/optimization-logger'
import { SeededRng } from '../src/optimization/seeded-random'
import { validateProjectConstraints } from '../src/optimization/validation'
import { projectToPixel } from '../src/utils/projection'

interface ProjectDoc {
  path: string
  content: string
}

interface Solution {
  /** The project with the solve state in it */
  content: string
  converged: boolean
  rms: number | undefined
  residual: number
  /** Place of each world point, in the project's order */
  points: ([number, number, number] | undefined)[]
  /** Distance of each click on a circle or along an edge to its curve, in the order of `curveClicks` */
  curveErrors: number[]
}

type Failure = 'throws' | 'unconverged' | 'colour' | 'differs'

interface Outcome {
  path: string
  variant: string
  failure?: Failure
  detail: string
  /** The variant leaves the project without an anchor or a scale, or there is nothing to vary */
  skipped?: boolean
  seconds: number
  content?: string
  solution?: Solution
}

interface Task {
  doc: ProjectDoc
  variant: string
  solution?: Solution
}

const GRADES = ['Survey-Grade', 'Excellent', 'Good', 'Acceptable', 'Poor', 'Unknown']
const COLOURS = ['green', 'green', 'blue', 'yellow', 'red', 'grey']
const COLOUR_STEP = [0, 0, 1, 2, 3, 4]
const RED = 3
const KINDS = ['jitter', 'click', 'line', 'drop-click', 'drop-line', 'drop-constraint']

/** Two solves count as the same below these: px of RMS, and distance relative to the size of the scene */
const SAME_RMS = 0.01
const SAME_PLACE = 1e-3

const args = process.argv.slice(2)
const options = (name: string): string[] => args.filter(a => a.startsWith(`--${name}=`)).map(a => a.slice(name.length + 3))

function grade(rms: number | undefined, residual: number): number {
  return GRADES.indexOf(getSolveQuality(rms, residual).label)
}

function showLog(title: string): void {
  if (args.includes('--log')) console.log(`\n--- ${title}\n${optimizationLogs.join('\n')}`)
}

class NotSolvable extends Error {}

async function solve(project: ReturnType<typeof loadProjectFromJson>, title: string): Promise<Solution> {
  project.propagateInferences()
  const validation = validateProjectConstraints(project)
  if (!validation.valid) throw new NotSolvable(validation.error)
  let result
  try {
    // The options of the solve button
    result = await optimizeProject(project, {
      tolerance: 1e-6,
      maxIterations: project.optimizationMaxIterations ?? 500,
      damping: 0.1,
      verbose: false,
      autoInitializeCameras: true,
      autoInitializeWorldPoints: true,
    })
  } finally {
    showLog(title)
  }
  const content = saveProjectToJson(project)
  const points = Array.from(project.worldPoints, wp => wp.optimizedXyz)
  const curveErrors = [...project.circles, ...project.lines].flatMap(({ clicks }) =>
    Array.from(clicks).map(click => Math.hypot(...click.lastResiduals)))
  return { content, converged: result.converged, rms: result.rmsReprojectionError, residual: result.residual, points, curveErrors }
}

/** The clicks on circles and then those along edges, each with a key that lasts when other curves are dropped */
function curveClicks({ circles, lines }: ProjectDto): { key: string; click: CurveClickDto }[] {
  return [...(circles ?? []), ...lines].flatMap(({ id, clicks }) => (clicks ?? []).map((click, i) => ({ key: `${id}:${i}`, click })))
}

/** RMS of the known solution against the changed clicks: what the solver can reach at the least */
function knownRms(solution: Solution, original: ProjectDto, changed: ProjectDto): number {
  const solved = JSON.parse(solution.content) as ProjectDto
  // Saving gives entities new ids but keeps their order, and no variant adds or drops points or photos
  const project = loadProjectFromJson(JSON.stringify({
    ...changed,
    worldPoints: changed.worldPoints.map((wp, i) => ({ ...wp, optimizedXyz: solved.worldPoints[i].optimizedXyz })),
    viewpoints: changed.viewpoints.map((vp, i) => ({ ...solved.viewpoints[i], id: vp.id, vanishingLineIds: vp.vanishingLineIds })),
  }))
  const squares: number[] = []
  for (const ip of project.imagePoints) {
    const xyz = ip.worldPoint.optimizedXyz
    const px = xyz && ip.viewpoint.enabledInSolve && projectToPixel(xyz, ip.viewpoint)
    if (px) squares.push((px.u - ip.u) ** 2 + (px.v - ip.v) ** 2)
  }
  // The distance to a circle or an edge grows by no more than the click moved
  const after = new Map(curveClicks(changed).map(({ key, click }) => [key, click]))
  curveClicks(original).forEach(({ key, click }, i) => {
    const moved = after.get(key)
    if (moved) squares.push((solution.curveErrors[i] + Math.hypot(moved.u - click.u, moved.v - click.v)) ** 2)
  })
  return squares.length ? Math.sqrt(squares.reduce((sum, s) => sum + s, 0) / squares.length) : 0
}

function seedOf(text: string): number {
  let hash = 0
  for (const c of text) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) | 0
  return hash
}

/** The changed project and what was changed; null when the project has nothing of the kind */
function vary(doc: ProjectDoc, variant: string): { dto: ProjectDto; change: string } | null {
  const dto = JSON.parse(doc.content) as ProjectDto
  const kind = variant.split(':')[0]
  const rng = new SeededRng(seedOf(doc.path + variant))
  // The first numbers of close seeds are close too
  for (let i = 0; i < 8; i++) rng.random()
  const pick = <T>(items: T[]): T => items[rng.randomInt(0, items.length - 1)]
  const clicks = [...dto.imagePoints, ...curveClicks(dto).map(({ click }) => click)]
  const nameOf = (id: string) => dto.worldPoints.find(wp => wp.id === id)?.name ?? id
  const photoOf = (id: string) => dto.viewpoints.find(vp => vp.id === id)?.name ?? id
  const move = (click: { u: number; v: number }, from: number, to: number): string => {
    const length = rng.randomRange(from, to)
    const angle = rng.randomRange(0, 2 * Math.PI)
    click.u += length * Math.cos(angle)
    click.v += length * Math.sin(angle)
    return `${length.toFixed(1)} px`
  }
  const drop = <T>(items: T[]): T | null => {
    if (items.length === 0) return null
    const item = pick(items)
    items.splice(items.indexOf(item), 1)
    return item
  }

  switch (kind) {
    case 'jitter':
      if (clicks.length === 0) return null
      clicks.forEach(click => move(click, 0.5, 3))
      return { dto, change: 'all clicks' }
    case 'click': {
      if (dto.imagePoints.length === 0) return null
      const ip = pick(dto.imagePoints)
      return { dto, change: `${nameOf(ip.worldPointId)}@${photoOf(ip.viewpointId)} by ${move(ip, 3, 5)}` }
    }
    case 'line': {
      const project = loadProjectFromJson(doc.content)
      project.propagateInferences()
      const known = Array.from(project.worldPoints).filter(wp => wp.isFullyConstrained())
      const joined = (a: typeof known[number], b: typeof known[number]) => Array.from(project.lines)
        .some(l => (l.pointA === a && l.pointB === b) || (l.pointA === b && l.pointB === a))
      const candidates = known.flatMap((a, i) => known.slice(i + 1).flatMap(b => {
        const [p, q] = [a.getEffectiveXyz() as number[], b.getEffectiveXyz() as number[]]
        const differs = [0, 1, 2].filter(axis => Math.abs(p[axis] - q[axis]) > 1e-9)
        return differs.length === 1 && !joined(a, b)
          ? [{ a: a.name, b: b.name, direction: 'xyz'[differs[0]] as LineDirection }]
          : []
      }))
      if (candidates.length === 0) return null
      const { a, b, direction } = pick(candidates)
      const idOf = (name: string) => dto.worldPoints.find(wp => wp.name === name)!.id
      dto.lines.push({
        id: 'robustness_line', name: '', pointAId: idOf(a), pointBId: idOf(b), color: '#0696d7',
        isConstruction: false, lineStyle: 'solid', thickness: 1, direction, tolerance: 0.001,
      } as ProjectDto['lines'][number])
      return { dto, change: `${direction} line ${a}-${b}` }
    }
    case 'drop-click': {
      const ip = drop(dto.imagePoints)
      return ip && { dto, change: `${nameOf(ip.worldPointId)}@${photoOf(ip.viewpointId)}` }
    }
    case 'drop-line': {
      // A circle's normal or a constraint may hang on a line; those stay
      const inUse = JSON.stringify([dto.circles, dto.constraints])
      const free = dto.lines.filter(l => !inUse.includes(`"${l.id}"`))
      const line = drop(free)
      dto.lines = dto.lines.filter(l => l !== line)
      return line && { dto, change: `${line.direction ?? 'free'} line ${nameOf(line.pointAId)}-${nameOf(line.pointBId)}` }
    }
    case 'drop-constraint': {
      const constraint = drop(dto.constraints)
      return constraint && { dto, change: `${constraint.type} ${constraint.name}` }
    }
    default:
      throw new Error(`Unknown variant ${variant}`)
  }
}

function describe(s: Solution): string {
  return `${s.rms?.toFixed(2) ?? '-'} px ${COLOURS[grade(s.rms, s.residual)]}`
}

/** What sets two solutions of one project apart, null when they are the same */
function difference(a: Solution, b: Solution): string | null {
  if (a.converged !== b.converged) return `converged ${a.converged} / ${b.converged}`
  if (Math.abs((a.rms ?? 0) - (b.rms ?? 0)) > SAME_RMS) return `${describe(a)} / ${describe(b)}`
  const placed = a.points.filter(p => p) as [number, number, number][]
  const size = Math.max(...[0, 1, 2].map(k => Math.max(...placed.map(p => p[k])) - Math.min(...placed.map(p => p[k]))))
  let worst = 0
  let index = 0
  a.points.forEach((p, i) => {
    const q = b.points[i]
    const moved = p && q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / size : p || q ? Infinity : 0
    if (moved > worst) [worst, index] = [moved, i]
  })
  if (worst <= SAME_PLACE) return null
  const { name } = (JSON.parse(a.content) as ProjectDto).worldPoints[index]
  return `${name} moves ${(worst * 100).toFixed(2)} % of the scene (${describe(a)} / ${describe(b)})`
}

/** The content without anything an earlier solve left in it */
function withoutSolveState(content: string): string {
  const dto = JSON.parse(content) as ProjectDto
  for (const wp of dto.worldPoints) wp.optimizedXyz = undefined
  for (const vp of dto.viewpoints) {
    Object.assign(vp, {
      focalLength: Math.max(vp.imageWidth, vp.imageHeight),
      principalPointX: vp.imageWidth / 2, principalPointY: vp.imageHeight / 2,
      position: [0, 0, 0], rotation: [1, 0, 0, 0],
    })
  }
  return JSON.stringify(dto)
}

async function runTask({ doc, variant, solution }: Task): Promise<Outcome> {
  const start = performance.now()
  const outcome = (rest: Omit<Outcome, 'path' | 'variant' | 'seconds'>): Outcome =>
    ({ path: doc.path, variant, seconds: (performance.now() - start) / 1000, ...rest })
  let change = ''
  let content = doc.content
  try {
    if (variant === 'as is') {
      const solved = await solve(loadProjectFromJson(content), `${doc.path}, ${variant}`)
      return outcome({ detail: describe(solved), solution: solved })
    }
    if (variant === 'again') {
      const blank = await solve(loadProjectFromJson(withoutSolveState(content)), `${doc.path}, blank`)
      const project = loadProjectFromJson(content)
      await solve(project, `${doc.path}, first`)
      const second = await solve(project, `${doc.path}, second on the same instance`)
      const reloaded = await solve(loadProjectFromJson(second.content), `${doc.path}, saved and loaded`)
      const found = ([['blank', blank], ['same instance', second], ['reloaded', reloaded]] as const)
        .flatMap(([name, s]) => { const d = difference(solution!, s); return d ? [`${name}: ${d}`] : [] })
      return outcome({ detail: found.join('; '), failure: found.length ? 'differs' : undefined })
    }

    const varied = vary(doc, variant)
    if (!varied) return outcome({ detail: 'nothing to vary', skipped: true })
    change = varied.change
    content = JSON.stringify(varied.dto)
    const solved = await solve(loadProjectFromJson(content), `${doc.path}, ${variant}: ${change}`)
    const known = knownRms(solution!, JSON.parse(doc.content) as ProjectDto, varied.dto)
    const [reached, expected] = [grade(solved.rms, solved.residual), grade(known, 0)]
    const isWorse = COLOUR_STEP[reached] - COLOUR_STEP[expected] > 1
      || (COLOUR_STEP[expected] === RED && (solved.rms ?? Infinity) > 3 * known)
    const failure = isWorse ? 'colour' : solution!.converged && !solved.converged ? 'unconverged' : undefined
    return outcome({ detail: `${change}: ${describe(solved)}, known ${known.toFixed(2)} px`, failure, content: failure && content })
  } catch (e) {
    const message = (e as Error).message.split('\n')[0]
    if (e instanceof NotSolvable) return outcome({ detail: `${change}: ${message}`, skipped: true })
    return outcome({ detail: `${change}: ${message}`, failure: 'throws', content })
  }
}

/** Runs tasks in processes that each take one task at a time: logger and random generator are global state. */
async function runAll(tasks: Task[]): Promise<Outcome[]> {
  if (args.includes('--log')) {
    const outcomes: Outcome[] = []
    for (const task of tasks) outcomes.push(await runTask(task))
    return outcomes
  }
  const queue = [...tasks]
  const outcomes: Outcome[] = []
  const workers = Math.min(Number(options('workers')[0] ?? 16), queue.length)
  await Promise.all(Array.from({ length: workers }, () => new Promise<void>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker'], { silent: true, windowsHide: true })
    let stderr = ''
    let current: Task | undefined
    const next = () => {
      current = queue.shift()
      if (current) child.send(current)
      else child.disconnect()
    }
    child.stdout?.resume()
    child.stderr?.on('data', d => { stderr += d })
    child.on('message', m => { outcomes.push(m as Outcome); next() })
    child.on('exit', () => current ? reject(new Error(`${current.doc.path} ${current.variant}: worker died\n${stderr}`)) : resolve())
    next()
  })))
  return outcomes
}

function readFolder(folder: string): ProjectDoc[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[])
    .filter(f => /\.(rotera|json)$/.test(f) && path.basename(f) !== 'index.json')
    .map(f => ({ path: `${path.basename(folder)}/${f.replace(/\\/g, '/')}`, content: fs.readFileSync(path.join(folder, f), 'utf8') }))
}

/** All projects, each once: many differ only in their solve state or view settings */
function readProjects(): ProjectDoc[] {
  const docs = [
    ...options('projects').flatMap(file => JSON.parse(fs.readFileSync(file, 'utf8')) as ProjectDoc[]),
    ...readFolder('src/optimization/__tests__/fixtures'),
    ...readFolder('public/examples'),
  ]
  const seen = new Set<string>()
  return docs.filter(doc => {
    const { worldPoints, viewpoints, lines, imagePoints, constraints, arucoMarkers, circles, vanishingLines } =
      JSON.parse(doc.content) as ProjectDto
    const key = JSON.stringify([
      worldPoints.map(wp => wp.lockedXyz),
      viewpoints.map(vp => [vp.imageWidth, vp.imageHeight, vp.isPossiblyCropped, vp.isPoseLocked, vp.enabledInSolve]),
      lines.map(l => [l.direction, l.targetLength, l.pointAId, l.pointBId, l.clicks?.map(k => [k.u, k.v])]),
      imagePoints.map(ip => [ip.u, ip.v]),
      constraints.map(c => ({ ...c, id: '', name: '', lastResiduals: [] })),
      (arucoMarkers ?? []).map(m => m.size),
      (circles ?? []).map(c => [c.knownRadius, c.normalAxis, c.clicks.map(k => [k.u, k.v])]),
      (vanishingLines ?? []).map(v => [v.p1, v.p2, v.axis]),
    ])
    return !seen.has(key) && seen.add(key)
  })
}

async function main() {
  const filters = args.filter(a => !a.startsWith('--'))
  const docs = readProjects().filter(d => filters.length === 0 || filters.some(f => d.path.includes(f)))
  const seeds = Number(options('seeds')[0] ?? 3)
  const first = Number(options('first-seed')[0] ?? 1)
  const variants = options('variant').length > 0
    ? options('variant')
    : ['again', ...KINDS.flatMap(kind => Array.from({ length: seeds }, (_, i) => `${kind}:${first + i}`))]
  const start = performance.now()

  const asIs = await runAll(docs.map(doc => ({ doc, variant: 'as is' })))
  const solutions = new Map(asIs.map(o => [o.path, o.solution]))
  const tasks = variants.flatMap(variant => docs.flatMap(doc => {
    const solution = solutions.get(doc.path)
    return solution ? [{ doc, variant, solution }] : []
  }))
  const outcomes = [...asIs, ...await runAll(tasks)]

  const failed = outcomes.filter(o => o.failure)
    .sort((a, b) => a.failure!.localeCompare(b.failure!) || a.path.localeCompare(b.path) || a.variant.localeCompare(b.variant))
  if (failed.length > 0) {
    console.log('| Failure | Project | Variant | Detail |\n|---|---|---|---|')
    for (const o of failed) console.log(`| ${o.failure} | ${o.path} | ${o.variant} | ${o.detail} |`)
    console.log()
  }
  const folder = options('write')[0]
  if (folder) {
    fs.mkdirSync(folder, { recursive: true })
    for (const o of failed) {
      if (o.content) fs.writeFileSync(path.join(folder, `${o.path}, ${o.variant}.rotera`.replace(/[/:#]/g, '-')), o.content)
    }
  }

  for (const file of options('times')) {
    fs.writeFileSync(file, outcomes.filter(o => !o.skipped)
      .map(o => [o.path, o.variant, o.seconds.toFixed(2), o.failure ?? 'ok', o.detail].join('\t')).sort().join('\n') + '\n')
  }

  console.log('| Variant | Solved | Failed | Skipped |\n|---|---|---|---|')
  for (const kind of ['as is', 'again', ...KINDS]) {
    const of = outcomes.filter(o => o.variant.split(':')[0] === kind)
    const skipped = of.filter(o => o.skipped).length
    const bad = of.filter(o => o.failure).length
    if (of.length > 0) console.log(`| ${kind} | ${of.length - skipped - bad} | ${bad} | ${skipped} |`)
  }
  const slowest = outcomes.reduce((a, b) => a.seconds > b.seconds ? a : b)
  console.log(`\n${docs.length} projects, ${outcomes.length} variants, ${failed.length} failures, ` +
    `${((performance.now() - start) / 1000).toFixed(0)} s (slowest ${slowest.path} ${slowest.variant}: ${slowest.seconds.toFixed(1)} s)`)
  process.exitCode = failed.length > 0 ? 1 : 0
}

if (args[0] === '--worker') {
  process.on('message', async task => { process.send!(await runTask(task as Task)) })
} else {
  main()
}
