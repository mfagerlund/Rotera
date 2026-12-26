import { cutTake, SAMPLE_RATE } from './film-cut'

/** A take of tone bursts, each followed by a silence, after half a second of silence */
function take(parts: { speechS: number; pauseS: number }[]): Buffer {
  const seconds = [{ speechS: 0, pauseS: 0.5 }, ...parts]
  const samples = seconds.flatMap(({ speechS, pauseS }) => [
    ...Array.from({ length: Math.round(speechS * SAMPLE_RATE) }, (_, i) => Math.round(9000 * Math.sin(i / 10))),
    ...new Array<number>(Math.round(pauseS * SAMPLE_RATE)).fill(0)
  ])
  return Buffer.from(Int16Array.from(samples).buffer)
}
const text = (characters: number) => 'x'.repeat(characters)
const startsAt = (pcm: Buffer, texts: string[]) => cutTake(pcm, texts).map(cut => cut.a / SAMPLE_RATE)

test('lines are cut at the long pauses, not at a pause inside a line', () => {
  const pcm = take([{ speechS: 2, pauseS: 2 }, { speechS: 1, pauseS: 0.4 }, { speechS: 1, pauseS: 2 }, { speechS: 2, pauseS: 0.5 }])
  const starts = startsAt(pcm, [text(32), text(38), text(32)])
  ;[0.5, 4.5, 8.9].forEach((start, i) => expect(starts[i]).toBeCloseTo(start - 0.05, 1))
})

test('when all pauses are alike, the length of each text places the cuts', () => {
  const pcm = take([{ speechS: 1, pauseS: 0.7 }, { speechS: 3, pauseS: 0.7 }, { speechS: 3, pauseS: 0.7 }])
  expect(startsAt(pcm, [text(16), text(100)])[1]).toBeCloseTo(2.15, 1)
})

test('a take with too few pauses is refused', () => {
  expect(() => cutTake(take([{ speechS: 2, pauseS: 2 }, { speechS: 2, pauseS: 0.5 }]), [text(32), text(32), text(32)])).toThrow('pieces of speech')
})
