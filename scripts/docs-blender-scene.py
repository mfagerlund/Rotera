# Imports a Rotera project with the add-on and renders what arrives in Blender: the points and lines, and
# each camera as a frame holding its photo. Run by scripts/docs-screenshots.ts in a background Blender:
#   blender --background --factory-startup --python docs-blender-scene.py -- <project> <add-on> <output png>
import importlib.util
import math
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
source, addon, out = sys.argv[sys.argv.index('--') + 1:]
PHOTO_DISTANCE = 70  # from the camera; the model is 110 to 130 away

bpy.ops.wm.read_factory_settings(use_empty=True)
spec = importlib.util.spec_from_file_location('rotera_importer', addon)
importer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(importer)
importer.register()
bpy.ops.import_scene.rotera(filepath=source)

scene = bpy.context.scene
cameras = [o for o in bpy.data.objects if o.type == 'CAMERA']
points = [o for o in bpy.data.objects if o.type == 'EMPTY']
model = bpy.data.objects['Rotera_Model']


def flat(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    emission = nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = (*color, 1)
    links.new(emission.outputs[0], nodes.new('ShaderNodeOutputMaterial').inputs[0])
    return material, emission


def tubes(name, segments, radius, material):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    for a, b in segments:
        spline = curve.splines.new('POLY')
        spline.points.add(1)
        spline.points[0].co = (*a, 1)
        spline.points[1].co = (*b, 1)
    curve.materials.append(material)
    scene.collection.objects.link(bpy.data.objects.new(name, curve))


edges = [[model.matrix_world @ model.data.vertices[i].co for i in e.vertices] for e in model.data.edges]
tubes('Edges', edges, 0.2, flat('Edge', (1.0, 0.32, 0.03))[0])

point_material = flat('Point', (0.9, 0.9, 0.9))[0]
for point in points:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.45, location=point.location)
    bpy.context.object.data.materials.append(point_material)

grid = [((i, -60, 0), (i, 60, 0)) for i in range(-60, 61, 10)] + [((-60, i, 0), (60, i, 0)) for i in range(-60, 61, 10)]
tubes('Grid', grid, 0.05, flat('GridLine', (0.09, 0.09, 0.09))[0])

frame_material = flat('Frame', (0.02, 0.02, 0.02))[0]
seen = [model.matrix_world @ v.co for v in model.data.vertices]
for camera in cameras:
    scene.render.resolution_x = camera['rotera_image_width']
    scene.render.resolution_y = camera['rotera_image_height']
    world = camera.matrix_basis
    corners = [world @ (c * (PHOTO_DISTANCE / -c.z)) for c in camera.data.view_frame(scene=scene)]
    apex = camera.location.copy()
    tubes(f'Frame_{camera.name}', [(apex, c) for c in corners] + list(zip(corners, corners[1:] + corners[:1])), 0.15, frame_material)
    if camera.name in ('house1', 'house2'):  # house3 is far above the model, house4 behind it
        seen += corners

    # view_frame goes round from the top right corner clockwise
    mesh = bpy.data.meshes.new(f'Photo_{camera.name}')
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new()
    for loop, position in zip(uv.data, ((1, 1), (1, 0), (0, 0), (0, 1))):
        loop.uv = position
    material, emission = flat(f'Photo_{camera.name}', (1, 1, 1))
    texture = material.node_tree.nodes.new('ShaderNodeTexImage')
    texture.image = camera.data.background_images[0].image
    material.node_tree.links.new(texture.outputs['Color'], emission.inputs['Color'])
    mesh.materials.append(material)
    scene.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))

background = bpy.data.worlds.new('Background')
background.use_nodes = True
background.node_tree.nodes['Background'].inputs['Color'].default_value = (0.045, 0.045, 0.045, 1)
scene.world = background

viewer = bpy.data.objects.new('Viewer', bpy.data.cameras.new('Viewer'))
scene.collection.objects.link(viewer)
scene.camera = viewer
scene.render.resolution_x, scene.render.resolution_y = 1000, 600
direction = Vector((1, 0.09, 0.3)).normalized()
viewer.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
bpy.context.view_layer.update()
viewer.location, _ = viewer.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), [x for v in seen for x in v])
viewer.location += direction * 4
viewer.data.clip_end = 5000

scene.render.engine = 'CYCLES'
scene.cycles.samples = 32
scene.view_settings.view_transform = 'Standard'
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
