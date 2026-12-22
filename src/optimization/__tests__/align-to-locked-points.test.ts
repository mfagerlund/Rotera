import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { distance } from '../../utils/vec3'
import { alignSceneToLockedPoints } from '../coordinate-alignment'
import { quaternionInverse, quaternionMultiply, quaternionRotateVector } from '../coordinate-alignment/quaternion-utils'
import { lookAt, type Vec3 } from './synthetic-photos'

const EYE: Vec3 = [4, 9, 12]
const FREE: Vec3 = [3, 7, -2]
const TURN = [0.7, 0.1, -0.5, 0.5]
const SIZE = Math.hypot(...TURN)

/** A scene that was solved in a frame of its own: turned, twice as large and moved. */
function misplaced(at: Vec3): Vec3 {
  const [x, y, z] = quaternionRotateVector(TURN.map(q => q / SIZE), at.map(v => 2 * v))
  return [x + 5, y - 1, z + 3]
}

function alignScene(locked: Vec3[]) {
  const lockedPoints = locked.map((lockedXyz, i) =>
    WorldPoint.create(`L${i}`, { lockedXyz, optimizedXyz: misplaced(lockedXyz) }))
  const free = WorldPoint.create('F', { lockedXyz: [null, null, null], optimizedXyz: misplaced(FREE) })
  const view = Viewpoint.create('V', 'V.png', '', 1000, 800, { position: misplaced(EYE) })
  const rotation = lookAt(EYE, [0, 0, 0])
  const [w, x, y, z] = quaternionMultiply(rotation, quaternionInverse(TURN.map(q => q / SIZE)))
  view.rotation = [w, x, y, z]
  alignSceneToLockedPoints([view], [...lockedPoints, free], lockedPoints)
  return { free: free.optimizedXyz as Vec3, view, rotation }
}

describe('alignSceneToLockedPoints', () => {
  it.each([
    ['three', [[0, 0, 0], [3, 0, 0], [0, 0, 2]]],
    ['the four corners of a marker', [[0, 0, 0], [3, 0, 0], [3, 0, -3], [0, 0, -3]]],
  ] as Array<[string, Vec3[]]>)('puts the whole scene in place by %s', (_, locked) => {
    const { free, view, rotation } = alignScene(locked)
    expect(distance(free, FREE)).toBeLessThan(1e-6)
    expect(distance(view.position, EYE)).toBeLessThan(1e-6)
    const same = Math.abs(view.rotation.reduce((sum, q, i) => sum + q * rotation[i], 0))
    expect(same).toBeCloseTo(1, 9)
  })

  it.each([
    ['two points', [[0, 0, 0], [3, 0, 0]]],
    ['points on one line', [[0, 0, 0], [3, 0, 0], [7, 0, 0]]],
  ] as Array<[string, Vec3[]]>)('keeps the distances to %s, which leave the turn about their line open', (_, locked) => {
    const { free } = alignScene(locked)
    for (const point of locked) expect(distance(free, point)).toBeCloseTo(distance(FREE, point), 6)
  })
})
