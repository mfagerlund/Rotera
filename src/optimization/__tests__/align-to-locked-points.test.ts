import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { alignSceneToLockedPoints } from '../coordinate-alignment/align-to-locked-points'
import { quaternionInverse, quaternionMultiply, quaternionRotateVector } from '../coordinate-alignment/quaternion-utils'

const LOCKED: Array<[number, number, number]> = [[0, 0, 0], [2, 0, 0], [2, 0, 2], [0, 0, 2]]
const FREE: [number, number, number] = [1, 3, -4]
const EYE: [number, number, number] = [5, 6, 7]

/** The scene as a free solve may leave it: turned, half the size and somewhere else */
function displaced(turn: number[], position: number[]): [number, number, number] {
  const [x, y, z] = quaternionRotateVector(turn, position.map(v => v / 2))
  return [x + 10, y - 4, z + 1]
}

it.each([
  ['an oblique axis', [0.5, 0.1, -0.7, 0.5]],
  ['the diagonal of the locked square', [0.3, Math.SQRT1_2, 0, Math.SQRT1_2]],
  ['half a turn about the vertical', [0, 0, 1, 0]],
])('puts a scene turned about %s back on its locked points', (_name, axis) => {
  const length = Math.hypot(...axis)
  const turn = axis.map(v => v / length)
  const locked = LOCKED.map((xyz, i) => WorldPoint.create(`L${i}`, { lockedXyz: xyz, optimizedXyz: displaced(turn, xyz) }))
  const free = WorldPoint.create('F', { lockedXyz: [null, null, null], optimizedXyz: displaced(turn, FREE) })
  const camera = Viewpoint.create('V', 'x.png', '', 1000, 800, { position: displaced(turn, EYE) })
  const [w, x, y, z] = quaternionInverse(turn)
  camera.rotation = [w, x, y, z]

  alignSceneToLockedPoints([camera], [...locked, free], locked)

  free.optimizedXyz!.forEach((v, i) => expect(v).toBeCloseTo(FREE[i], 9))
  camera.position.forEach((v, i) => expect(v).toBeCloseTo(EYE[i], 9))
  // Its true rotation is the identity
  expect(Math.abs(quaternionMultiply(camera.rotation, [1, 0, 0, 0])[0])).toBeCloseTo(1, 9)
})
