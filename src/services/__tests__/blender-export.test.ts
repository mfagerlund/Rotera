import { Project } from '../../entities/project'
import { WorldPoint } from '../../entities/world-point'
import { Viewpoint } from '../../entities/viewpoint'
import { projectWorldPointToPixel } from '../../utils/projection'
import { generateBlenderScript } from '../blender-export'

type Vec3 = [number, number, number]
type Quat = [number, number, number, number]

const POINT: Vec3 = [0.7, 1.3, -0.4]

function numbers(script: string, pattern: RegExp): number[] {
  const match = script.match(pattern)
  if (!match) throw new Error(`Not in the script: ${pattern}`)
  return match[1].split(',').map(Number)
}

/** Rotation by the inverse of a unit quaternion [w, x, y, z]. */
function rotateByInverse([w, x, y, z]: Quat, [a, b, c]: Vec3): Vec3 {
  return [
    (1 - 2 * (y * y + z * z)) * a + 2 * (x * y + w * z) * b + 2 * (x * z - w * y) * c,
    2 * (x * y - w * z) * a + (1 - 2 * (x * x + z * z)) * b + 2 * (y * z + w * x) * c,
    2 * (x * z + w * y) * a + 2 * (y * z - w * x) * b + (1 - 2 * (x * x + y * y)) * c
  ]
}

/**
 * Where Blender puts the exported point in the exported camera's render, in pixels from the
 * top left. Measured in Blender 5.0 with sensor_fit AUTO (scripts/check-blender.ts).
 */
function blenderPixel(script: string, width: number, height: number): [number, number] {
  const point = numbers(script, /world_points = \[\s*#[^\n]*\n\s*\(([^)]*)\)/) as Vec3
  const position = numbers(script, /"position": \(([^)]*)\)/) as Vec3
  const rotation = numbers(script, /"rotation": \(([^)]*)\)/) as Quat
  const [lens] = numbers(script, /"focal_length": ([-\d.]+)/)
  const [sensorWidth] = numbers(script, /"sensor_width": ([-\d.]+)/)
  const [shiftX] = numbers(script, /"shift_x": ([-\d.]+)/)
  const [shiftY] = numbers(script, /"shift_y": ([-\d.]+)/)

  const [x, y, z] = rotateByInverse(rotation, [
    point[0] - position[0], point[1] - position[1], point[2] - position[2]
  ])
  const longSide = Math.max(width, height)
  const focal = (lens / sensorWidth) * longSide
  return [
    width / 2 - shiftX * longSide + (focal * x) / -z,
    height / 2 + shiftY * longSide - (focal * y) / -z
  ]
}

describe('generateBlenderScript', () => {
  it.each([
    ['landscape', 2000, 1000, 1130, 420],
    ['portrait', 1000, 2000, 440, 1150]
  ])('puts a point on the same pixel in Blender as in Rotera (%s)', (_name, width, height, ppx, ppy) => {
    const project = Project.create('Blender')
    const point = WorldPoint.create('P', { lockedXyz: [null, null, null], optimizedXyz: POINT })
    project.addWorldPoint(point)
    const camera = Viewpoint.create('Cam', 'cam.jpg', '', width, height, {
      focalLength: 1500,
      principalPointX: ppx,
      principalPointY: ppy,
      position: [1, 2, -6],
      rotationEuler: [0.15, -0.2, 0.1]
    })
    project.addViewpoint(camera)

    const expected = projectWorldPointToPixel(point, camera)!
    const [u, v] = blenderPixel(generateBlenderScript(project), width, height)

    expect(u).toBeCloseTo(expected.u, 1)
    expect(v).toBeCloseTo(expected.v, 1)
  })
})
