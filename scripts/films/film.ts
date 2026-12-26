/** Makes the how-to films (docs/films.md).
 *
 *  npm run films -- check                  do the scripts match the scenarios, and the films their scripts
 *  npm run films -- record <film>          run the scenario headless and keep the frames of its filmed steps
 *  npm run films -- compose <film>         cards, captions, voice and picture into one mp4
 *  npm run films -- clean <film>           delete its frames and work files
 *  npm run films -- voice-prune            delete the stored takes no film uses
 *
 *  record and compose take several films, or every film when none is named. --no-voice composes a silent draft. */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { withBrowser } from '../app-driver'
import { disableSubtitleTracks, subtitleTracksOn } from './film-mp4'
import { Actor, FilmRecorder, type Scenario } from './film-recorder'
import {
  ABOUT, ABOUT_S, cardSeconds, checkFilm, type ComposedFilm, FILM_SCALE, FILM_SIZE, filmDir, FILMS, type FilmScript, filmScripts, HOLD_S,
  loadFilm, OUT, type RecordedStep, type Recording, recordingFile, ROOT, scriptSha, type Shot, shotRule, splitCaption, stepsSha, TITLE_S,
  TYPED_GAP_S, workDir
} from './film-script'
import { clipSeconds, hasVoice, mixTrack, narration, pruneVoice, VOICE_PAD_S, wav } from './film-voice'

const FPS = 30
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
const FFPROBE = process.env.FFPROBE ?? 'ffprobe'
const PYTHON = process.env.PYTHON ?? 'python'
const VOICE_FOLDERS = { store: path.join(FILMS, 'voice'), cache: path.join(OUT, 'voice') }

function run(program: string, args: string[], cwd: string): string {
  const done = spawnSync(program, args, { cwd, encoding: 'utf8', windowsHide: true })
  if (done.status !== 0) throw new Error(`${program} failed: ${(done.error?.message ?? done.stderr).slice(0, 600)}`)
  return done.stdout
}

const linesOf = (script: FilmScript) => [script.title, ...script.shots.map(shot => shot.caption)]
const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0)

async function record(file: string): Promise<void> {
  const { script, errors } = checkFilm(file)
  if (errors.length) throw new Error(errors.join('; '))
  const scenario = (await import(pathToFileURL(path.join(ROOT, script.scenario)).href)).default as Scenario
  await withBrowser(async browser => {
    // A device scale factor set on the page does not reach the screencast. The browser's own does.
    const page = await (await browser.newContext({ viewport: null })).newPage()
    page.setDefaultTimeout(10_000)
    const crashes: string[] = []
    page.on('pageerror', e => crashes.push(e.message))
    const recorder = new FilmRecorder(page, script)
    await recorder.start()
    try {
      await scenario({
        page,
        actor: new Actor(page, recorder),
        step: async (name, action) => {
          await recorder.film(name, action).catch((e: Error) => { throw new Error(`step "${name}": ${e.message}`) })
          if (crashes.length) throw new Error(`step "${name}": the page threw ${crashes[0]}`)
        }
      })
    } catch (e) {
      await page.screenshot({ path: path.join(filmDir(script.film), 'failed.png') })
      throw e
    }
    recorder.finish()
  }, [`--force-device-scale-factor=${FILM_SCALE}`, `--window-size=${FILM_SIZE[0] / FILM_SCALE},${FILM_SIZE[1] / FILM_SCALE}`])
  console.log(`${script.film}: recorded`)
}

interface Timed { file: string; seconds: number }

/** How long each frame of a step is shown. Its longest waits are cut until the action fits the shot. */
function playStep(step: RecordedStep, shot: Shot, speechS: number): Timed[] {
  const waits = step.frames.map((frame, i) => Math.max(0, (step.frames[i + 1]?.t ?? step.ms) - frame.t) / 1000)
  const capped = (cap: number) => sum(waits.map(wait => Math.min(wait, cap)))
  let total = Math.max(shotRule(shot.caption), speechS + VOICE_PAD_S) + (shot.holdS ?? 0)
  if (step.typedGaps.length) total = Math.max(total, capped(TYPED_GAP_S) + HOLD_S)
  const budget = total - HOLD_S
  let low = 0
  let high = Math.max(...waits)
  if (capped(high) > budget) {
    for (let k = 0; k < 50; k++) {
      const middle = (low + high) / 2
      if (capped(middle) > budget) high = middle
      else low = middle
    }
  }
  const shown = waits.map(wait => Math.min(wait, high))
  shown[shown.length - 1] += total - sum(shown)
  return step.frames.map((frame, i) => ({ file: frame.file, seconds: shown[i] }))
}

interface Cue { from: number; to: number; text: string }

/** A long caption is shown in pieces, each while it is said. The last stays VOICE_PAD_S after the voice. */
function cuesOf(caption: string, from: number, to: number, speechS: number): Cue[] {
  const pieces = splitCaption(caption)
  const span = speechS || to - from
  let at = from
  return pieces.map((text, i) => {
    const start = at
    at += span * text.length / caption.trim().length
    return { from: start, to: i < pieces.length - 1 ? at : speechS ? Math.min(to, from + speechS + VOICE_PAD_S) : to, text }
  })
}

const vttTime = (s: number) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23)
const concatList = (items: Timed[]) =>
  [...items.map(({ file, seconds }) => `file '${file}'\nduration ${seconds.toFixed(4)}`), `file '${items[items.length - 1].file}'`, ''].join('\n')

function drawOverlays(work: string, script: FilmScript, cues: Cue[], seconds: number): Timed[] {
  const cueFile = (i: number) => `cue${i}.png`
  fs.writeFileSync(path.join(work, 'overlay.json'), JSON.stringify({
    out: work,
    size: FILM_SIZE,
    cards: [{ file: 'title.jpg', kind: 'title', title: script.title }, { file: 'about.jpg', kind: 'about', lines: [ABOUT] }],
    overlays: [{ file: 'blank.png' }, ...cues.map((cue, i) => ({ file: cueFile(i), caption: cue.text }))]
  }))
  run(PYTHON, [path.join(FILMS, 'film-overlay.py'), path.join(work, 'overlay.json')], work)
  const shown: Timed[] = []
  let at = 0
  const until = (to: number, file: string) => {
    if (to - at > 0.001) shown.push({ file, seconds: to - at })
    at = Math.max(at, to)
  }
  cues.forEach((cue, i) => {
    until(cue.from, 'blank.png')
    until(cue.to, cueFile(i))
  })
  until(seconds, 'blank.png')
  return shown
}

async function compose(file: string, voiced: boolean): Promise<void> {
  const script = loadFilm(file)
  const work = workDir(script.film)
  if (!fs.existsSync(recordingFile(script.film))) throw new Error(`${script.film}: record it first`)
  const recording = JSON.parse(fs.readFileSync(recordingFile(script.film), 'utf8')) as Recording
  const voice = voiced ? await narration(script.film, linesOf(script), VOICE_FOLDERS) : null
  const speech = voice ? voice.clips.map(clipSeconds) : linesOf(script).map(() => 0)

  const titleS = Math.max(cardSeconds(script.title, TITLE_S), voice ? speech[0] + VOICE_PAD_S : 0)
  const picture: Timed[] = [{ file: 'title.jpg', seconds: titleS }]
  const shots: ComposedFilm['shots'] = []
  let at = titleS
  script.shots.forEach((shot, i) => {
    const step = recording.steps.find(s => s.step === shot.step)
    if (!step) throw new Error(`${script.film}: step "${shot.step}" is not in the recording`)
    const frames = playStep(step, shot, speech[i + 1])
    picture.push(...frames.filter(frame => frame.seconds > 0))
    shots.push({ step: shot.step, from: at, to: at + sum(frames.map(f => f.seconds)), clicks: step.clicks })
    at = shots[i].to
  })
  const aboutS = cardSeconds(ABOUT, ABOUT_S)
  picture.push({ file: 'about.jpg', seconds: aboutS })
  const seconds = at + aboutS

  const cues = shots.flatMap((shot, i) => cuesOf(script.shots[i].caption, shot.from, shot.to, speech[i + 1]))
  fs.writeFileSync(path.join(work, 'overlay.txt'), concatList(drawOverlays(work, script, cues, seconds)))
  fs.writeFileSync(path.join(work, 'picture.txt'), concatList(picture))
  fs.writeFileSync(path.join(work, 'captions.vtt'),
    `WEBVTT\n\n${cues.map(cue => `${vttTime(cue.from)} --> ${vttTime(cue.to)}\n${cue.text}\n`).join('\n')}`)
  if (voice) {
    const starts = [0, ...shots.map(shot => shot.from)]
    fs.writeFileSync(path.join(work, 'voice.wav'), wav(mixTrack(voice.clips.map((pcm, i) => ({ startS: starts[i], pcm })), seconds)))
  }

  const mp4 = path.join(filmDir(script.film), `${script.film}.mp4`)
  const [width, height] = FILM_SIZE
  run(FFMPEG, [
    '-y', '-v', 'error',
    '-f', 'concat', '-safe', '0', '-i', 'picture.txt', '-f', 'concat', '-safe', '0', '-i', 'overlay.txt', '-i', 'captions.vtt',
    ...(voice ? ['-i', 'voice.wav'] : []),
    '-filter_complex', `[0:v]fps=${FPS},scale=${width}:${height},setsar=1[p];[1:v]format=rgba[o];[p][o]overlay=eof_action=pass,format=yuv420p[v]`,
    '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-profile:v', 'high', '-g', String(FPS * 5),
    '-map', '2:s', '-c:s', 'mov_text', '-disposition:s:0', '0',
    ...(voice ? ['-map', '3:a', '-c:a', 'aac', '-b:a', '96k', '-ar', '48000'] : []),
    '-t', seconds.toFixed(3), '-movflags', '+faststart', mp4
  ], work)
  if (disableSubtitleTracks(mp4) !== 1) throw new Error(`${mp4}: not one subtitle track to switch off`)

  const composed: ComposedFilm = { film: script.film, scriptSha: scriptSha(file), stepsSha: stepsSha(script), seconds, shots }
  fs.writeFileSync(path.join(filmDir(script.film), 'film.json'), JSON.stringify(composed, null, 2))
  const problems = mp4Problems(mp4, seconds)
  if (voiced && problems.length) throw new Error(problems.join('; '))
  console.log(`${script.film}: ${seconds.toFixed(1)} s, ${voice ? `${voice.calls} speech requests` : 'silent'}, ${mp4}`)
}

/** What is wrong with a composed film's streams */
function mp4Problems(mp4: string, seconds: number): string[] {
  const { streams } = JSON.parse(run(FFPROBE, [
    '-v', 'error', '-show_entries', 'stream=codec_type,width,height,duration', '-of', 'json', mp4
  ], OUT)) as { streams: { codec_type: string; width?: number; height?: number; duration: string }[] }
  const problems: string[] = []
  const video = streams.find(s => s.codec_type === 'video')
  if (video?.width !== FILM_SIZE[0] || video.height !== FILM_SIZE[1]) problems.push(`the picture is ${video?.width}x${video?.height}`)
  if (Math.abs(Number(video?.duration) - seconds) > 0.2) problems.push(`the picture is ${video?.duration} s, not ${seconds.toFixed(1)}`)
  if (!streams.some(s => s.codec_type === 'audio')) problems.push('no voice')
  if (!streams.some(s => s.codec_type === 'subtitle')) problems.push('no caption stream')
  if (subtitleTracksOn(mp4)) problems.push('the caption stream is on')
  return problems
}

function check(files: string[]): boolean {
  let ok = true
  for (const file of files) {
    const { script, errors, stale } = checkFilm(file)
    const problems = [...errors, ...stale]
    if (!hasVoice(script.film, linesOf(script), VOICE_FOLDERS.store)) problems.push('no stored voice for the present text')
    if (!stale.length) {
      const composed = JSON.parse(fs.readFileSync(path.join(filmDir(script.film), 'film.json'), 'utf8')) as ComposedFilm
      problems.push(...mp4Problems(path.join(filmDir(script.film), `${script.film}.mp4`), composed.seconds))
    }
    console.log(`${script.film}: ${problems.length ? problems.join('; ') : 'ok'}`)
    if (problems.length) ok = false
  }
  return ok
}

const [command, ...rest] = process.argv.slice(2)
const names = rest.filter(arg => !arg.startsWith('--'))
const all = filmScripts()
const chosen = names.length ? names.map(name => path.join(FILMS, `${name}.film.json`)) : all
const missing = chosen.filter(file => !all.includes(file))
if (missing.length) throw new Error(`No such film: ${missing.join(', ')}`)

if (command === 'check') process.exitCode = check(chosen) ? 0 : 1
else if (command === 'record') for (const file of chosen) await record(file)
else if (command === 'compose') for (const file of chosen) await compose(file, !rest.includes('--no-voice'))
else if (command === 'clean') for (const file of chosen) fs.rmSync(workDir(loadFilm(file).film), { recursive: true, force: true })
else if (command === 'voice-prune') {
  const films = all.map(loadFilm).map(script => ({ film: script.film, lines: linesOf(script) }))
  console.log(pruneVoice(films, VOICE_FOLDERS.store).join('\n') || 'nothing to delete')
} else throw new Error('Usage: npm run films -- check | record | compose | clean | voice-prune [film] [--no-voice]')
