/** A film script (docs/films.md): what a film says, kept apart from the scenario that holds its steps. */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const ROOT = path.resolve(import.meta.dirname, '../..')
export const FILMS = path.join(ROOT, 'scripts/films')
/** Finished films and work files: outside the worktree and never in git */
export const OUT = path.resolve(process.env.ROTERA_FILM_OUT ?? 'F:/scratch/rotera-films')

export const sha = (text: string) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex')

export interface Shot {
  /** The scenario step's name, exactly as the scenario gives it in `step('...')` */
  step: string
  /** Spoken sentences: what the action does and why */
  caption: string
  /** Seconds the result is held beyond the caption's length, at most half of it */
  holdS?: number
}

export interface FilmScript {
  film: string
  /** The scenario module, relative to the repository root */
  scenario: string
  title: string
  /** Pause after each action while a filmed step runs (ms) */
  paceMs: number
  shots: Shot[]
}

export const FILM_SIZE: [number, number] = [1920, 1080]
/** The app is laid out at 1280x720 and drawn at 1.5 times that, so its text is readable in a film */
export const FILM_SCALE = 1.5
export const ABOUT = 'Rotera turns a few photos into a measured 3D model.'

/** A shot lasts as long as its caption takes to say and to read, never under MIN_SHOT_S. The action plays in that time
 *  less HOLD_S (a longer action is shortened, its longest waits first), and the result is held at least HOLD_S. */
const WORDS_PER_S = 2.5
const PAUSE_S = 0.7
const CHARS_PER_S = 15
const MIN_SHOT_S = 2.5
export const HOLD_S = 1.5

export function shotRule(caption: string): number {
  const text = caption.trim()
  return Math.max(MIN_SHOT_S, text.split(/\s+/).length / WORDS_PER_S + PAUSE_S, text.length / CHARS_PER_S)
}

/** Cards show for their reading time (25 characters a second), within these limits */
export const TITLE_S: [number, number] = [2.5, 4.5]
export const ABOUT_S: [number, number] = [4, 6.5]
export const cardSeconds = (text: string, [low, high]: [number, number]) => Math.min(high, Math.max(low, text.length / 25))

/** Typed text keeps its pace; only gaps longer than this are cut */
export const TYPED_GAP_S = 0.25

/** A caption longer than this is shown as consecutive cues, split at sentence ends, else at commas */
const CUE_CHARS = 120

export function splitCaption(caption: string): string[] {
  const text = caption.trim()
  if (text.length <= CUE_CHARS) return [text]
  const sentences = text.split(/(?<=[.!?])\s+/)
  const pieces = sentences.flatMap(s => (s.length <= CUE_CHARS ? [s] : s.split(/(?<=,)\s+/)))
  const cues: string[] = []
  for (const piece of pieces) {
    const joined = cues.length ? `${cues[cues.length - 1]} ${piece}` : piece
    if (cues.length && joined.length <= CUE_CHARS) cues[cues.length - 1] = joined
    else cues.push(piece)
  }
  return cues
}

export function loadFilm(file: string): FilmScript {
  const script = JSON.parse(fs.readFileSync(file, 'utf8')) as FilmScript
  for (const key of ['film', 'scenario', 'title', 'paceMs', 'shots'] as const) {
    if (!script[key]) throw new Error(`${file}: no "${key}"`)
  }
  return script
}

export const filmScripts = () =>
  fs.readdirSync(FILMS).filter(f => f.endsWith('.film.json')).sort().map(f => path.join(FILMS, f))
export const filmDir = (film: string) => path.join(OUT, film)
/** Raw frames and work files, deleted once the film is composed and checked */
export const workDir = (film: string) => path.join(filmDir(film), 'work')
export const recordingFile = (film: string) => path.join(workDir(film), 'recorded.json')

/** The source of each step a scenario defines, by name: from `step('name', ` to its closing parenthesis */
export function stepSources(source: string): Record<string, string> {
  const steps: Record<string, string> = {}
  const hits = [...source.matchAll(/\bstep\(\s*(["'`])((?:\\.|(?!\1).)*)\1\s*,/g)]
  hits.forEach((hit, i) => {
    const stop = hits[i + 1]?.index ?? source.length
    let depth = 1
    let end = hit.index! + hit[0].length
    for (; end < stop && depth > 0; end++) {
      if (source[end] === '(') depth++
      else if (source[end] === ')') depth--
    }
    steps[hit[2]] ??= source.slice(hit.index, end)
  })
  return steps
}

export const scenarioSteps = (script: FilmScript) =>
  stepSources(fs.readFileSync(path.join(ROOT, script.scenario), 'utf8'))

export interface RecordedStep {
  step: string
  ms: number
  clicks: number
  /** Seconds between typed characters */
  typedGaps: number[]
  frames: { file: string; t: number }[]
}

export interface Recording {
  film: string
  steps: RecordedStep[]
}

/** What `compose` writes beside the mp4 */
export interface ComposedFilm {
  film: string
  /** The script and the filmed steps' code the film was made from */
  scriptSha: string
  stepsSha: string
  seconds: number
  shots: { step: string; from: number; to: number; clicks: number }[]
}

export const scriptSha = (file: string) => sha(fs.readFileSync(file, 'utf8'))
export function stepsSha(script: FilmScript): string {
  const steps = scenarioSteps(script)
  return sha(script.shots.map(shot => steps[shot.step]).join('\n'))
}

/** `errors`: the script cannot be recorded as it stands. `stale`: the film no longer matches it. */
export function checkFilm(file: string): { script: FilmScript; errors: string[]; stale: string[] } {
  const script = loadFilm(file)
  const errors: string[] = []
  const stale: string[] = []
  if (!fs.existsSync(path.join(ROOT, script.scenario))) {
    return { script, errors: [`no scenario ${script.scenario}`], stale }
  }
  const steps = Object.keys(scenarioSteps(script))
  let last = -1
  for (const shot of script.shots) {
    const at = steps.indexOf(shot.step)
    if (at < 0) errors.push(`shot "${shot.step}": the scenario has no such step`)
    else if (at <= last) errors.push(`shot "${shot.step}": out of the scenario's order`)
    last = Math.max(last, at)
    if (!shot.caption?.trim()) errors.push(`shot "${shot.step}": no caption`)
    else if (shot.holdS && shot.holdS > shotRule(shot.caption) / 2) {
      errors.push(`shot "${shot.step}": holdS over half the caption's length`)
    }
  }

  const dir = filmDir(script.film)
  const composedFile = path.join(dir, 'film.json')
  if (!fs.existsSync(composedFile) || !fs.existsSync(path.join(dir, `${script.film}.mp4`))) stale.push('not composed')
  else {
    const composed = JSON.parse(fs.readFileSync(composedFile, 'utf8')) as ComposedFilm
    if (composed.scriptSha !== scriptSha(file)) stale.push('the script changed since the film was composed')
    if (!errors.length && composed.stepsSha !== stepsSha(script)) stale.push('a filmed step changed since the film was recorded')
  }
  const beside = ['srt', 'vtt'].map(ext => `${script.film}.${ext}`).filter(f => fs.existsSync(path.join(dir, f)))
  if (beside.length) errors.push(`${beside.join(', ')} beside the film: a player would show the captions twice`)
  return { script, errors, stale }
}
