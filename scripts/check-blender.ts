/**
 * Checks the Blender export script and the Blender add-on in a real, headless Blender.
 *
 * Builds a project with a landscape and a portrait camera, both with an off-centre principal
 * point, loads it into Blender both ways, and compares the pixel where Blender sees each world
 * point with Rotera's own projection.
 *
 * Usage: npx tsx scripts/check-blender.ts [path to the blender executable]
 */
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { execFileSync } from 'child_process'
import { Project } from '../src/entities/project'
import { WorldPoint } from '../src/entities/world-point'
import { Viewpoint } from '../src/entities/viewpoint'
import { saveProjectToJson } from '../src/store/project-serialization'
import { generateBlenderScript } from '../src/services/blender-export'
import { projectWorldPointToPixel } from '../src/utils/projection'

const BLENDER = process.argv[2] ?? 'C:/Program Files/Blender Foundation/Blender 5.0/blender.exe'
const TOLERANCE_PX = 0.1

const PROBE = `
import bpy, json, sys
sys.dont_write_bytecode = True
from bpy_extras.object_utils import world_to_camera_view
mode, source, addon, out = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
if mode == 'script':
    exec(compile(open(source, encoding='utf-8').read(), source, 'exec'), {'__name__': '__main__'})
else:
    import importlib.util
    spec = importlib.util.spec_from_file_location('rotera_importer', addon)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.register()
    bpy.ops.import_scene.rotera(filepath=source)
scene = bpy.context.scene
sizes = {'Landscape': (2000, 1000), 'Portrait': (1000, 2000)}
pixels = {}
bpy.context.view_layer.update()
for name, (w, h) in sizes.items():
    scene.render.resolution_x, scene.render.resolution_y = w, h
    for ob in bpy.data.objects:
        if ob.type == 'EMPTY':
            v = world_to_camera_view(scene, bpy.data.objects[name], ob.matrix_world.translation)
            pixels[name + '/' + ob.name[3:]] = [v.x * w, (1 - v.y) * h, v.z]
json.dump(pixels, open(out, 'w'))
`

const project = Project.create('Blender check')
const points: [string, [number, number, number]][] = [
  ['A', [0, 0, 0]], ['B', [1, 0, 0]], ['C', [0, 1.5, 0]], ['D', [0.3, 0.4, 2]]
]
for (const [name, optimizedXyz] of points) project.addWorldPoint(WorldPoint.create(name, { lockedXyz: [null, null, null], optimizedXyz }))
project.addViewpoint(Viewpoint.create('Landscape', 'l.jpg', '', 2000, 1000, {
  focalLength: 1500, principalPointX: 1130, principalPointY: 420, position: [1, 2, -6], rotationEuler: [0.15, -0.2, 0.1]
}))
project.addViewpoint(Viewpoint.create('Portrait', 'p.jpg', '', 1000, 2000, {
  focalLength: 1500, principalPointX: 440, principalPointY: 1150, position: [-1, 1, -7], rotationEuler: [-0.1, 0.2, -0.05]
}))

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotera-blender-'))
let failed = false
try {
  const file = (name: string) => path.join(dir, name)
  fs.writeFileSync(file('probe.py'), PROBE)
  fs.writeFileSync(file('script.py'), generateBlenderScript(project))
  fs.writeFileSync(file('project.rotera'), saveProjectToJson(project))
  const addon = path.join(process.cwd(), 'public', 'rotera_importer.py')

  for (const [mode, source] of [['script', 'script.py'], ['addon', 'project.rotera']]) {
    const out = file(`${mode}.json`)
    execFileSync(BLENDER, [
      '--background', '--factory-startup', '--python-exit-code', '1', '--python', file('probe.py'),
      '--', mode, file(source), addon, out
    ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const pixels = JSON.parse(fs.readFileSync(out, 'utf8')) as Record<string, [number, number, number]>
    for (const camera of project.viewpoints) {
      for (const point of project.worldPoints) {
        const expected = projectWorldPointToPixel(point, camera)
        if (!expected) throw new Error(`${camera.name} does not see ${point.name}`)
        const [u, v, depth] = pixels[`${camera.name}/${point.name}`]
        const error = Math.hypot(u - expected.u, v - expected.v)
        const ok = error < TOLERANCE_PX && depth > 0
        if (!ok) failed = true
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${mode} ${camera.name} ${point.name}: Rotera ${expected.u.toFixed(2)},${expected.v.toFixed(2)} Blender ${u.toFixed(2)},${v.toFixed(2)}`)
      }
    }
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
process.exitCode = failed ? 1 : 0
