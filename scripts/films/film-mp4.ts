// The soft subtitle stream of a film's mp4, switched off. ffmpeg's mp4 muxer marks the first track of each kind
// 'enabled' in its tkhd box when no stream of that kind has the default disposition, so `-disposition:s:0 0` still
// gives a subtitle track that players show and ffprobe reports as default=1. Clearing the enabled flag of every
// subtitle track afterwards, in place, makes it off by default: ffprobe then reports default=0.
import fs from 'node:fs'

const SUBTITLE_HANDLERS = new Set(['sbtl', 'text', 'subt'])

/** The boxes directly inside buf[from, to): type and where each starts and ends. */
function boxes(buf: Buffer, from: number, to: number): { type: string; at: number; body: number; end: number }[] {
  const out: { type: string; at: number; body: number; end: number }[] = []
  for (let p = from; p + 8 <= to; ) {
    let size = buf.readUInt32BE(p)
    let body = p + 8
    if (size === 1) {
      size = Number(buf.readBigUInt64BE(p + 8))
      body = p + 16
    } else if (size === 0) {
      size = to - p
    }

    if (size < 8 || p + size > to) {
      break
    }

    out.push({ type: buf.toString('latin1', p + 4, p + 8), at: p, body, end: p + size })
    p += size
  }
  return out
}

/** The byte offset of each subtitle track's tkhd flags (the low byte, which holds the enabled bit). */
export function subtitleTkhdFlags(buf: Buffer): number[] {
  const moov = boxes(buf, 0, buf.length).find(b => b.type === 'moov')
  if (!moov) {
    throw new Error('mp4: no moov box')
  }
  return boxes(buf, moov.body, moov.end).filter(b => b.type === 'trak').flatMap(trak => {
    const inner = boxes(buf, trak.body, trak.end)
    const tkhd = inner.find(b => b.type === 'tkhd')
    const mdia = inner.find(b => b.type === 'mdia')
    const hdlr = mdia && boxes(buf, mdia.body, mdia.end).find(b => b.type === 'hdlr')
    // hdlr: version and flags (4), pre_defined (4), then the handler type
    const handler = hdlr ? buf.toString('latin1', hdlr.body + 8, hdlr.body + 12) : ''

    return tkhd && SUBTITLE_HANDLERS.has(handler) ? [tkhd.body + 3] : []
  })
}

/** Clears the enabled flag of every subtitle track of an mp4, in place; returns how many tracks it found. */
export function disableSubtitleTracks(file: string): number {
  const buf = fs.readFileSync(file)
  const at = subtitleTkhdFlags(buf)
  for (const p of at) {
    buf[p] = buf[p] & ~1
  }

  if (at.length) {
    fs.writeFileSync(file, buf)
  }
  return at.length
}

/** How many subtitle tracks of an mp4 a player shows on its own (the tkhd enabled flag; ffprobe's default=1). A film has
 *  its captions burnt in, so this must be 0: an enabled track shows them a second time. */
export const subtitleTracksOn = (file: string): number => {
  const buf = fs.readFileSync(file)
  return subtitleTkhdFlags(buf).filter(p => buf[p] & 1).length
}
