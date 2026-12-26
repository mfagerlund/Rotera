/** The voice-over (docs/films.md, "Voice"): the title and every caption of a film spoken by Gemini TTS in one take, so
 *  voice, tone and pace stay the same, and cut into its lines. A take is named by a hash of all that makes its audio
 *  and kept in git as Opus. A film whose text is unchanged never calls the service again. */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cutTake, SAMPLE_RATE, type Cut } from './film-cut'

export const VOICE = {
  model: 'gemini-3.8-flash-tts',
  voice: 'Orus',
  // The service has no speaking-rate setting, so the pace is part of the style
  style: 'A calm, factual and clear voice showing an engineer how the program is used, without drama. '
    + 'Read a little faster than normal.',
  pause: 'Each paragraph is a line of its own. Make a long pause of four seconds between paragraphs.'
}
const TAKE_BREAK = '\n\n[long pause]\n\n'
/** Requests a film may spend on one take. Beyond that a caption has to change. */
const MAX_TAKES = 4
/** Silence after a line before the next shot or card */
export const VOICE_PAD_S = 0.5

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
const credentialsFile = () => process.env.GEMINI_CREDENTIALS ?? 'C:/Dev/Credentials/Gemini.credentials'

export interface VoiceFolders {
  /** Takes kept in git */
  store: string
  /** Raw takes and the log of requests, outside git */
  cache: string
}

/** Captions write digits and unit symbols. The voice is given the words a speaker says for them. */
const SAID: [RegExp, string][] = [
  [/(\d)\s*mm(?![\p{L}\d])/gu, '$1 millimetres'],
  [/(\d)\s*cm(?![\p{L}\d])/gu, '$1 centimetres'],
  [/(\d)\s*m(?![\p{L}\d])/gu, '$1 metres'],
  [/(\d)\s*%/g, '$1 per cent'],
  [/\b3D(?![\p{L}\d])/gu, 'three-D']
]
export const spoken = (caption: string) => SAID.reduce((text, [symbol, words]) => text.replace(symbol, words), caption.trim())

export const takeKey = (lines: string[]) =>
  createHash('sha256').update(JSON.stringify([lines.map(spoken), VOICE, SAMPLE_RATE])).digest('hex').slice(0, 16)
const takeName = (film: string, lines: string[]) => `${film}.${takeKey(lines)}.opus`
export const hasVoice = (film: string, lines: string[], store: string) => fs.existsSync(path.join(store, takeName(film, lines)))

function ffmpeg(args: string[], input?: Buffer): Buffer {
  const run = spawnSync(FFMPEG, ['-y', '-v', 'error', ...args], { input, maxBuffer: 1 << 28, windowsHide: true })
  if (run.status !== 0) throw new Error(`voice: ffmpeg failed: ${String(run.stderr).slice(0, 300)}`)
  return run.stdout
}
const RAW = ['-f', 's16le', '-ar', String(SAMPLE_RATE), '-ac', '1']
const toOpus = (pcm: Buffer, file: string) =>
  ffmpeg([...RAW, '-i', '-', '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip', file], pcm)
const fromOpus = (file: string) => ffmpeg(['-i', file, ...RAW, '-'])

/** 16-bit mono PCM in a WAV container */
export function wav(pcm: Buffer): Buffer {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(SAMPLE_RATE, 24)
  head.writeUInt32LE(SAMPLE_RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}

/** The samples of a WAV. Audio without a RIFF header is taken as raw PCM. */
function pcmOf(audio: Buffer): Buffer {
  if (audio.toString('ascii', 0, 4) !== 'RIFF') return audio
  for (let p = 12; p + 8 <= audio.length; ) {
    const size = audio.readUInt32LE(p + 4)
    if (audio.toString('ascii', p, p + 4) === 'data') return audio.subarray(p + 8, Math.min(audio.length, p + 8 + size))
    p += 8 + size + (size & 1)
  }
  throw new Error('voice: no data chunk in the audio')
}

/** The bare key or a KEY=value line. It goes into the request header and nowhere else, error texts included. */
function apiKey(): string {
  const file = credentialsFile()
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const key = /^\s*(?:[A-Za-z_]*key[A-Za-z_]*\s*[=:]\s*)?["']?([^\s"']+)["']?\s*$/im.exec(text)?.[1]
  if (!key) throw new Error(`voice: no Gemini API key in ${file}. New text needs one to be spoken (docs/films.md, "Voice")`)
  return key
}

interface SpeechResponse {
  steps?: { type?: string; content?: { type?: string; data?: string }[] }[]
  usage?: unknown
}
/** One request for a whole take. Answers 16-bit mono PCM. */
export type Speak = (text: string) => Promise<Buffer>

export const speak: Speak = async text => {
  const key = apiKey()
  const body = JSON.stringify({
    model: VOICE.model,
    input: [{
      type: 'user_input',
      content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: `${VOICE.style} ${VOICE.pause}` }] }]
    }],
    response_format: { type: 'audio', sample_rate: SAMPLE_RATE },
    generation_config: { speech_config: [{ voice: VOICE.voice }] }
  })
  for (let attempt = 1; ; attempt++) {
    const answer = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body
    }).catch((e: Error) => { throw new Error(`voice: request failed (${e.name})`) })
    const raw = await answer.text()
    if (answer.ok) {
      const steps = (JSON.parse(raw) as SpeechResponse).steps ?? []
      const audio = steps.filter(s => s.type === 'model_output').flatMap(s => s.content ?? [])
        .filter(c => c.type === 'audio' && c.data).pop()
      if (!audio?.data) throw new Error('voice: the response holds no audio')
      return pcmOf(Buffer.from(audio.data, 'base64'))
    }
    if (attempt >= 5 || (answer.status !== 429 && answer.status < 500)) {
      throw new Error(`voice: the speech service answered ${answer.status}: ${raw.split(key).join('').slice(0, 300)}`)
    }
    await new Promise(done => setTimeout(done, 8000))
  }
}

export interface Narration {
  /** One clip of 16-bit mono PCM per line */
  clips: Buffer[]
  /** Requests made to the speech service */
  calls: number
}
export const clipSeconds = (pcm: Buffer) => pcm.length / 2 / SAMPLE_RATE

/** The lines of a film, all cut from one take: the stored one, else one of up to MAX_TAKES requests, stored when it cuts */
export async function narration(film: string, lines: string[], { store, cache }: VoiceFolders, say: Speak = speak): Promise<Narration> {
  const texts = lines.map(spoken)
  const file = path.join(store, takeName(film, lines))
  const clipsOf = (pcm: Buffer, cuts: Cut[]) => cuts.map(cut => pcm.subarray(2 * cut.a, 2 * cut.b))
  if (fs.existsSync(file)) {
    const pcm = fromOpus(file)
    return { clips: clipsOf(pcm, cutTake(pcm, texts)), calls: 0 }
  }
  fs.mkdirSync(cache, { recursive: true })
  fs.mkdirSync(store, { recursive: true })
  const problems: string[] = []
  for (let attempt = 1; attempt <= MAX_TAKES; attempt++) {
    const raw = await say(texts.join(TAKE_BREAK))
    const base = path.join(cache, `${film}.${takeKey(lines)}.${attempt}`)
    fs.writeFileSync(`${base}.wav`, wav(raw))
    toOpus(raw, `${base}.opus`)
    const pcm = fromOpus(`${base}.opus`)
    let cuts: Cut[] | null = null
    try {
      cuts = cutTake(pcm, texts)
    } catch (e) {
      problems.push(`take ${attempt}: ${(e as Error).message}`)
    }
    fs.appendFileSync(path.join(cache, 'requests.jsonl'), `${JSON.stringify({
      film, take: takeKey(lines), attempt, seconds: clipSeconds(raw), problem: cuts ? null : problems[problems.length - 1]
    })}\n`)
    if (cuts) {
      fs.copyFileSync(`${base}.opus`, file)
      return { clips: clipsOf(pcm, cuts), calls: attempt }
    }
  }
  throw new Error(`voice: none of ${MAX_TAKES} takes of ${film} can be cut into its lines. Shorten the caption named here: ${problems.join(' | ')}`)
}

/** Deletes the stored takes that no film uses, and returns their names */
export function pruneVoice(films: { film: string; lines: string[] }[], store: string): string[] {
  const used = new Set(films.map(({ film, lines }) => takeName(film, lines)))
  const unused = fs.readdirSync(store).filter(f => f.endsWith('.opus') && !used.has(f))
  for (const file of unused) fs.rmSync(path.join(store, file))
  return unused
}

/** The clips on one track, lowered when the mix would peak above -3 dBFS (room for the AAC encode) */
export function mixTrack(placed: { startS: number; pcm: Buffer }[], totalS: number): Buffer {
  const mix = new Int32Array(Math.round(totalS * SAMPLE_RATE))
  for (const { startS, pcm } of placed) {
    const at = Math.round(startS * SAMPLE_RATE)
    for (let i = 0; 2 * i + 1 < pcm.length && at + i < mix.length; i++) mix[at + i] += pcm.readInt16LE(2 * i)
  }
  const peak = mix.reduce((most, s) => Math.max(most, Math.abs(s)), 1)
  const gain = Math.min(10 ** (-1 / 20), (32767 * 10 ** (-3 / 20)) / peak)
  const track = Buffer.alloc(mix.length * 2)
  mix.forEach((s, i) => track.writeInt16LE(Math.round(s * gain), 2 * i))
  return track
}
