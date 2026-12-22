/** Whole projects with lines that are marked by clicks along their edge, because no photo shows their ends. */
import type { LineDirection } from '../../entities/line'
import { ImagePoint } from '../../entities/imagePoint'
import { Line } from '../../entities/line'
import { Project } from '../../entities/project'
import { Viewpoint } from '../../entities/viewpoint'
import { WorldPoint } from '../../entities/world-point'
import { distance } from '../../utils/vec3'
import { projectPointToPixel } from '../analytical/project-point-plain'
import type { CameraPose } from '../camera-pose'
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { lookAt, noiseOf, type Vec3 } from './synthetic-photos'

const FOCAL = 900
const CENTER: Vec3 = [2.5, 1, 1]
const EYES: Vec3[] = [[1.2, 1.6, 6.5], [4.4, 1.9, 6]]

type Lock = [number | null, number | null, number | null]
interface Photo { view: Viewpoint; truth: CameraPose }

/** A room of 5 by 4 by 2.5. Furniture hides both corners of the far wall on the floor. */
const SEEN: Record<string, Vec3> = {
  'Ceiling left': [0, 2.5, 0], 'Ceiling right': [5, 2.5, 0],
  'Door 1': [0, 0, 2], 'Door 2': [0, 2, 2], 'Door 3': [0, 2, 2.9], 'Door 4': [0, 0, 2.9],
  'Window 1': [1.5, 1, 0], 'Window 2': [3.5, 1, 0], 'Window 3': [3.5, 2, 0], 'Window 4': [1.5, 2, 0],
  'Table 1': [2, 0.8, 1.5], 'Table 2': [3.2, 0.7, 2.1],
}
const HIDDEN: Record<string, Vec3> = { 'Floor left': [0, 0, 0], 'Floor right': [5, 0, 0] }

class Scene {
  readonly project = Project.create('Room')
  readonly points = new Map<string, WorldPoint>()
  readonly places = new Map<string, Vec3>()
  readonly photos: Photo[]

  constructor(eyes: Vec3[], private readonly noise: () => number) {
    this.photos = eyes.map((eye, i) => {
      const view = Viewpoint.create(`V${i}`, `V${i}.png`, '', 1000, 800, { principalPointX: 500, principalPointY: 400 })
      this.project.addViewpoint(view)
      const intrinsics = { fx: FOCAL, fy: FOCAL, cx: 500, cy: 400, k1: 0, k2: 0, k3: 0, p1: 0, p2: 0 }
      return { view, truth: { position: eye, rotation: lookAt(eye, CENTER), intrinsics } }
    })
  }

  private pixel(xyz: Vec3, { truth }: Photo): [number, number] {
    const pixel = projectPointToPixel(xyz, truth.position, truth.rotation, truth.intrinsics)
    if (!pixel) throw new Error('Point behind the camera')
    return [pixel[0] + this.noise(), pixel[1] + this.noise()]
  }

  point(name: string, xyz: Vec3, photos: Photo[], lockedXyz: Lock = [null, null, null]): WorldPoint {
    const point = WorldPoint.create(name, { lockedXyz })
    this.project.addWorldPoint(point)
    this.points.set(name, point)
    this.places.set(name, xyz)
    for (const photo of photos) {
      const imagePoint = ImagePoint.create(point, photo.view, ...this.pixel(xyz, photo))
      point.addImagePoint(imagePoint)
      photo.view.addImagePoint(imagePoint)
      this.project.addImagePoint(imagePoint)
    }
    return point
  }

  /** A line that is clicked in these photos, at these fractions of the way from `a` to `b` */
  line(a: string, b: string, direction: LineDirection, photos: Photo[] = [], at = [0.4, 0.8], targetLength?: number): Line {
    const line = Line.create(`${a} - ${b}`, this.points.get(a)!, this.points.get(b)!, { direction, targetLength })
    this.project.addLine(line)
    const [from, to] = [this.places.get(a)!, this.places.get(b)!]
    for (const photo of photos) {
      for (const t of at) {
        line.clicks.add(photo.view, ...this.pixel(from.map((x, i) => x + t * (to[i] - x)) as Vec3, photo))
      }
    }
    return line
  }

  length(a: string, b: string): number {
    const [from, to] = [a, b].map(name => this.points.get(name)!.optimizedXyz)
    return from && to ? distance(from, to) : NaN
  }
}

/** `axes`: whether the edges that lead to the hidden corners are known to follow an axis */
function room(noise: () => number, axes: boolean): Scene {
  const scene = new Scene(EYES, noise)
  const { photos } = scene
  for (const [name, xyz] of Object.entries(SEEN)) scene.point(name, xyz, photos, name === 'Door 1' ? [0, 0, 0] : undefined)
  for (const [name, xyz] of Object.entries(HIDDEN)) scene.point(name, xyz, [])
  scene.point('Floor near right', [5, 0, 2.5], photos)
  const along = (direction: LineDirection): LineDirection => axes ? direction : 'free'
  scene.line('Door 1', 'Door 2', 'y', [], [], 2)
  scene.line('Door 1', 'Door 4', 'z')
  scene.line('Window 1', 'Window 2', 'x')
  scene.line('Floor left', 'Floor right', along('x'), photos)
  scene.line('Floor left', 'Ceiling left', along('y'), photos)
  scene.line('Floor right', 'Ceiling right', along('y'), photos)
  scene.line('Floor left', 'Door 1', along('z'), photos)
  scene.line('Floor right', 'Floor near right', along('z'), photos)
  return scene
}

describe('optimizeProject with clicks along edges', () => {
  it.each([[true, 0, 0.001], [true, 0.5, 0.02], [false, 0, 0.001], [false, 0.5, 0.04]])(
    'finds the wall lengths of a room with two hidden floor corners (edges with a direction: %p, clicks off by %p px, within %p)',
    async (axes, amplitude, slack) => {
      const scene = room(noiseOf(amplitude), axes)
      const result = await optimizeProject(scene.project, OPTIMIZE_PROJECT_DEFAULTS)
      expect(result.rmsReprojectionError).toBeLessThan(amplitude === 0 ? 0.01 : 0.6)
      expect(Math.abs(scene.length('Floor left', 'Floor right') / 5 - 1)).toBeLessThan(slack)
      expect(Math.abs(scene.length('Floor right', 'Floor near right') / 2.5 - 1)).toBeLessThan(slack)
      expect(Math.abs(scene.length('Floor left', 'Door 1') / 2 - 1)).toBeLessThan(slack)
    })

  it.each([[[0.3, 0.7]], [[0.5]]])(
    'places the ends of a line that one photo shows from clicks at %p of its edge in another', async at => {
      const scene = new Scene(EYES, () => 0)
      const { photos } = scene
      for (const [name, xyz] of Object.entries(SEEN)) scene.point(name, xyz, photos, name === 'Door 1' ? [0, 0, 0] : undefined)
      scene.line('Door 1', 'Door 2', 'y', [], [], 2)
      scene.line('Door 1', 'Door 4', 'z')
      scene.line('Window 1', 'Window 2', 'x')
      const shelfTop: Vec3 = at.length === 1 ? [1, 2.2, 0.4] : [1.4, 2.2, 0.4]
      scene.point('Shelf left', [1, 1.6, 0.4], [photos[0]])
      scene.point('Shelf right', shelfTop, [photos[0]])
      scene.line('Shelf left', 'Shelf right', at.length === 1 ? 'y' : 'free', [photos[1]], at)
      const result = await optimizeProject(scene.project, OPTIMIZE_PROJECT_DEFAULTS)
      expect(result.rmsReprojectionError).toBeLessThan(0.01)
      expect(scene.length('Shelf left', 'Shelf right')).toBeCloseTo(distance([1, 1.6, 0.4], shelfTop), 2)
    })
})
