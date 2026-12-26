/** Cuts one spoken take of a whole film into its lines, at the long pauses the voice was asked to make between them. */

export const SAMPLE_RATE = 24000
/** A cut needs a silence this long. A clip keeps this much before its first and after its last sound. */
const CUT_MIN_S = 0.6
const CLIP_LEAD_S = 0.05
const CLIP_TAIL_S = 0.3
/** Characters a second a line may be spoken at, and its pace against the whole take's */
const CPS_BAND = [10, 28]
const PACE_BAND = [0.65, 1.55]
/** A line outside those bands may stay when it is within these and its neighbour fits: a short line runs that far off
 *  without being cut wrong. A wrong cut moves words to the next line, so it puts two neighbours off. */
const SLIGHT_CPS = [8, 36.4]
const SLIGHT_PACE = [0.55, 1.8]
/** Shortest silence that may be a cut when the text places the cuts. The second is tried when the first gives no fit. */
const ALIGNED_CUT_MIN_S = [0.4, 0.25]

/** Positions in samples. speechS runs from the line's first to its last sound. */
export interface Cut { a: number; b: number; speechS: number }
/** In frames of 10 ms */
interface Gap { a: number; b: number }
interface PaceFlag { line: number; text: string; slight: boolean }

const within = (x: number, [low, high]: number[]) => x >= low && x <= high
const length = (g: Gap) => g.b - g.a
const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0)

/** Which 10 ms frames hold sound */
function soundFrames(pcm: Buffer, frame: number): boolean[] {
  const frames = Math.floor(pcm.length / 2 / frame)
  const db = Array.from({ length: frames }, (_, f) => {
    let power = 0
    for (let i = 0; i < frame; i++) power += (pcm.readInt16LE(2 * (f * frame + i)) / 32768) ** 2
    return 10 * Math.log10(power / frame + 1e-12)
  })
  const loud = [...db].sort((x, y) => x - y)[Math.floor(frames * 0.95)] ?? -100
  const quiet = Math.max(-55, loud - 35)
  const sound = db.map(x => x > quiet)
  // A blip under 50 ms inside a silence does not end it
  for (let f = 0; f < frames; f++) {
    if (!sound[f]) continue
    let end = f
    while (end < frames && sound[end]) end++
    if (end - f < 5 && f > 0 && end < frames) sound.fill(false, f, end)
    f = end
  }
  return sound
}

function silences(sound: boolean[], first: number, last: number): Gap[] {
  const gaps: Gap[] = []
  for (let f = first; f <= last; f++) {
    if (sound[f]) continue
    let end = f
    while (!sound[end]) end++
    gaps.push({ a: f, b: end })
    f = end
  }
  return gaps
}

/** The n-1 longest silences in order, when they stand clear of every pause left inside a line */
function longestGaps(gaps: Gap[], n: number): Gap[] {
  const byLength = [...gaps].sort((x, y) => length(y) - length(x))
  const cuts = byLength.slice(0, n - 1)
  if (cuts.length < n - 1) throw new Error(`${gaps.length + 1} pieces of speech, ${n} lines`)
  const shortest = Math.min(...cuts.map(length)) / 100
  if (n > 1 && shortest < CUT_MIN_S) throw new Error(`a pause between lines is only ${shortest.toFixed(2)} s`)
  const inside = byLength[n - 1] ? length(byLength[n - 1]) / 100 : 0
  if (shortest < 1.4 * inside) {
    throw new Error(`a pause inside a line (${inside.toFixed(2)} s) is close to the shortest cut (${shortest.toFixed(2)} s)`)
  }
  return cuts.sort((x, y) => x.a - y.a)
}

/** The n-1 silences of at least minS that best give each line its share of the speech, by its number of characters.
 *  Null when there are too few. */
function alignedGaps(gaps: Gap[], texts: string[], first: number, last: number, minS: number): Gap[] | null {
  const n = texts.length
  const candidates = gaps.filter(g => length(g) >= minS * 100)
  const m = candidates.length
  if (n < 2 || m < n - 1) return null
  const total = sum(texts.map(t => t.length))

  const fit = (pace: number): Gap[] => {
    // Squared log ratio of a line's length to what its text takes at the take's pace
    const miss = (line: number, frames: number) =>
      frames <= 0 ? Infinity : Math.log(frames / (texts[line].length / pace)) ** 2
    const cost = Array.from({ length: n - 1 }, () => new Array<number>(m).fill(Infinity))
    const from = Array.from({ length: n - 1 }, () => new Array<number>(m).fill(-1))
    for (let k = 0; k < n - 1; k++) {
      for (let j = k; j < m - (n - 2 - k); j++) {
        if (k === 0) cost[0][j] = miss(0, candidates[j].a - first)
        for (let i = k - 1; k > 0 && i < j; i++) {
          const c = cost[k - 1][i] + miss(k, candidates[j].a - candidates[i].b)
          if (c < cost[k][j]) {
            cost[k][j] = c
            from[k][j] = i
          }
        }
      }
    }
    const end = cost[n - 2].map((c, j) => c + miss(n - 1, last + 1 - candidates[j].b))
    let j = end.indexOf(Math.min(...end))
    const picked: Gap[] = []
    for (let k = n - 2; k >= 0; k--) {
      picked.unshift(candidates[j])
      j = from[k][j]
    }
    return picked
  }

  let picked = fit(total / (last + 1 - first))
  for (let round = 0; round < 3; round++) picked = fit(total / (last + 1 - first - sum(picked.map(length))))
  return picked
}

/** The lines whose pace does not fit their text */
function paceFlags(cuts: Cut[], texts: string[]): PaceFlag[] {
  const pace = sum(texts.map(t => t.length)) / sum(cuts.map(c => c.speechS))
  return cuts.flatMap((cut, line) => {
    const cps = texts[line].length / cut.speechS
    if (within(cps, CPS_BAND) && within(cps / pace, PACE_BAND)) return []
    return [{
      line,
      slight: within(cps, SLIGHT_CPS) && within(cps / pace, SLIGHT_PACE),
      text: `line ${line + 1} "${texts[line].slice(0, 40)}": ${cut.speechS.toFixed(2)} s for ${texts[line].length} characters `
        + `(${cps.toFixed(1)}/s, the take ${pace.toFixed(1)}/s)`
    }]
  })
}

const tolerable = (flags: PaceFlag[]) => flags.every((f, i) => f.slight && flags[i - 1]?.line !== f.line - 1)

/** Where each text is in a take of them all (16-bit mono PCM). Throws with the reason when the take cannot be cut. */
export function cutTake(pcm: Buffer, texts: string[]): Cut[] {
  const frame = SAMPLE_RATE / 100
  const sound = soundFrames(pcm, frame)
  const first = sound.indexOf(true)
  const last = sound.lastIndexOf(true)
  if (first < 0) throw new Error('the take is silent')
  const gaps = silences(sound, first, last)

  const clips = (between: Gap[]): Cut[] => {
    const starts = [first, ...between.map(g => g.b)]
    const ends = [...between.map(g => g.a), last + 1]
    const room = [first, ...between.map(length), sound.length - last - 1]
    return starts.map((start, i) => ({
      a: Math.round((start - Math.min(CLIP_LEAD_S * 100, room[i] / 2)) * frame),
      b: Math.round((ends[i] + Math.min(CLIP_TAIL_S * 100, room[i + 1] / 2)) * frame),
      speechS: (ends[i] - start) / 100
    }))
  }

  const problems: string[] = []
  const tries = [
    () => longestGaps(gaps, texts.length),
    ...ALIGNED_CUT_MIN_S.map(minS => () => alignedGaps(gaps, texts, first, last, minS))
  ]
  for (const attempt of tries) {
    try {
      const between = attempt()
      if (!between) continue
      const cuts = clips(between)
      const flags = paceFlags(cuts, texts)
      if (tolerable(flags)) return cuts
      problems.push(flags.map(f => f.text).join('; '))
    } catch (e) {
      problems.push((e as Error).message)
    }
  }
  throw new Error(problems[0])
}
