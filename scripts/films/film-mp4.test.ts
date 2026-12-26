import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { disableSubtitleTracks, subtitleTracksOn } from './film-mp4'

function run(program: string, args: string[]): string {
  const done = spawnSync(program, args, { encoding: 'utf8', windowsHide: true })
  if (done.status !== 0) throw new Error(`${program}: ${done.error?.message ?? done.stderr}`)
  return done.stdout
}

function defaults(mp4: string): Record<string, number> {
  const { streams } = JSON.parse(run('ffprobe', [
    '-v', 'error', '-show_entries', 'stream=codec_type:stream_disposition=default', '-of', 'json', mp4
  ])) as { streams: { codec_type: string; disposition: { default: number } }[] }
  return Object.fromEntries(streams.map(s => [s.codec_type, s.disposition.default]))
}

const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0

;(hasFfmpeg ? test : test.skip)('a film\'s caption stream is off until the viewer turns it on', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotera-film-'))
  try {
    const vtt = path.join(dir, 'captions.vtt')
    const mp4 = path.join(dir, 'film.mp4')
    fs.writeFileSync(vtt, 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nhello\n')
    run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=2', '-i', vtt, '-map', '0', '-map', '1',
      '-c:v', 'libx264', '-c:s', 'mov_text', '-disposition:s:0', '0', '-movflags', '+faststart', mp4])
    // ffmpeg leaves the track enabled whatever disposition it is given
    expect(defaults(mp4)).toEqual({ video: 1, subtitle: 1 })
    expect(subtitleTracksOn(mp4)).toBe(1)

    expect(disableSubtitleTracks(mp4)).toBe(1)

    expect(defaults(mp4)).toEqual({ video: 1, subtitle: 0 })
    expect(subtitleTracksOn(mp4)).toBe(0)
    expect(run('ffmpeg', ['-v', 'error', '-i', mp4, '-map', '0:s', '-f', 'srt', '-'])).toContain('hello')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
