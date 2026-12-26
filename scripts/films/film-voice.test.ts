import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { narration } from './film-voice'

it('stops after four requests when no take can be cut into its lines', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-voice-'))
  let requests = 0
  const silence = async () => {
    requests++
    return Buffer.alloc(2 * 24000)
  }
  try {
    await expect(narration('test', ['One line.', 'Another line.'], { store: path.join(dir, 'store'), cache: path.join(dir, 'cache') }, silence))
      .rejects.toThrow(/none of 4 takes/)
    expect(requests).toBe(4)
    expect(fs.readdirSync(path.join(dir, 'store'))).toEqual([])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
