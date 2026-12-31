"""Blender step of the office model.

  blender -b --factory-startup -P scripts/office/bake.py -- <work dir> [--samples N] [--size N] [--preview models|desk|room] [--only arch|props|models|outside]

Normally started by `npm run office` (build.mjs), which passes these options on.
Reads office.json/office.bin written by export.mjs, adds the objects from models.py and desk_items.py, lights the room with its
own ceiling panels and windows, bakes that light with Cycles and writes office.glb, placements.json and one light_*.webp per atlas.
What lies outside the window (outside.py) stands under its own sun and is baked as finished colours: outside.webp.
"""
import argparse
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import desk_extras  # noqa: E402
import desk_items  # noqa: E402
import models  # noqa: E402
import outside  # noqa: E402

args = argparse.ArgumentParser()
args.add_argument('work')
args.add_argument('--samples', type=int, default=384)
args.add_argument('--size', type=int, default=4096)
args.add_argument('--preview', choices=['models', 'desk', 'room'], help='only render the modelled objects, the desk items, or two views of the room')
args.add_argument('--only', nargs='*', choices=['arch', 'props', 'models', 'outside'], help='bake only these atlases and reuse the previous run for the rest')
args = args.parse_args(sys.argv[sys.argv.index('--') + 1:])
WORK = os.path.abspath(args.work)

ATLAS = {'arch': args.size, 'props': args.size // 2, 'models': args.size // 2, 'outside': args.size}
# Average colour of materials that are textured at runtime
FLAT = {
    'slab': (0.5, 0.52, 0.54), 'cut': (0.5, 0.52, 0.54),
    'floor': (0.55, 0.56, 0.52), 'ceiling': (0.72, 0.73, 0.71), 'vent': (0.45, 0.46, 0.44), 'wire': (0.5, 0.52, 0.54),
    'glass': (0.75, 0.8, 0.8), 'frosted': (0.3, 0.42, 0.41),
    'screenOff': (0.004, 0.004, 0.005), 'pic_panel': (0.62, 0.56, 0.34), 'pic_poster': (0.45, 0.06, 0.05), 'pic_calendar': (0.8, 0.8, 0.78),
    'pic_tag': (0.4, 0.55, 0.75), 'pic_couplet1': (0.25, 0.02, 0.02), 'pic_couplet2': (0.55, 0.03, 0.02),
}
SEE_THROUGH = {'wire': 0.35, 'glass': 0.05, 'frosted': 0.6}  # opacity
# Radiance of everything that gives light: (colour, strength)
EMIT = {
    'louver': ((0.97, 0.985, 1), 5.0), 'louverOff': ((0.97, 0.985, 1), 1.6), 'glow': ((0.98, 0.99, 1), 9.0),
    'daylight': ((0.9, 0.97, 1), 7.0), 'hallGlow': ((0.95, 0.98, 1), 5.0), 'pic_exit': ((0.1, 0.9, 0.45), 0.8),
    'screen_desktop': ((0.62, 0.68, 0.82), 0.6), 'screen_wallpaper': ((0.62, 0.68, 0.82), 0.6), 'screen_code': ((0.3, 0.33, 0.4), 0.15), 'screen_code2': ((0.3, 0.33, 0.4), 0.15),
    'screen_browser': ((0.88, 0.91, 0.95), 0.8), 'screen_datacenter': ((0.8, 0.83, 0.87), 0.6),
}
# Texel density relative to the rest: large, evenly lit surfaces need less
DENSITY = {'ceiling': 0.4, 'wall': 0.6, 'hall': 0.5, **outside.DENSITY}
# Which placement of a model is used to bake its light (default: the first)
BAKE_AT = {'chairLeather': 5, 'clothPile': 3, 'backpack': 2, 'plasticBag': 1}

scene = bpy.context.scene
started = time.time()


def log(*what):
    print(f'[{time.time() - started:6.1f}s]', *what, flush=True)


def yup(v):
    """three.js (x, y up, z) → Blender (x, y, z up)"""
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], axis=1)


# ---------------- 材質 ----------------
def material(name, color=None, emit=None, vertex_color=False, tint=False, alpha=1.0, roughness=0.6):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    if emit:
        shader = nodes.new('ShaderNodeEmission')
        shader.inputs['Color'].default_value = (*emit[0], 1)
        shader.inputs['Strength'].default_value = emit[1]
        # one-sided, like the panel itself
        geo, mix, hold = nodes.new('ShaderNodeNewGeometry'), nodes.new('ShaderNodeMixShader'), nodes.new('ShaderNodeBsdfDiffuse')
        links.new(geo.outputs['Backfacing'], mix.inputs[0])
        links.new(shader.outputs[0], mix.inputs[1])
        links.new(hold.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], out.inputs[0])
        return mat
    shader = nodes.new('ShaderNodeBsdfPrincipled')
    shader.inputs['Roughness'].default_value = roughness
    if vertex_color:
        source = nodes.new('ShaderNodeVertexColor')
        source.layer_name = 'Color'
        links.new(source.outputs['Color'], shader.inputs['Base Color'])
    elif tint:
        links.new(nodes.new('ShaderNodeObjectInfo').outputs['Color'], shader.inputs['Base Color'])
    else:
        shader.inputs['Base Color'].default_value = (*color, 1)
    if alpha < 1:
        mix, clear = nodes.new('ShaderNodeMixShader'), nodes.new('ShaderNodeBsdfTransparent')
        mix.inputs[0].default_value = alpha
        links.new(clear.outputs[0], mix.inputs[1])
        links.new(shader.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], out.inputs[0])
    else:
        links.new(shader.outputs[0], out.inputs[0])
    return mat


def load_layers():
    data = json.load(open(os.path.join(WORK, 'office.json'), encoding='utf8'))
    raw = open(os.path.join(WORK, 'office.bin'), 'rb').read()
    read = lambda ref, kind: np.frombuffer(raw, kind, ref[1], ref[0])
    layers = {}
    for part in data['meshes']:
        layers.setdefault(part['layer'], []).append(part)
    objects = {}
    for layer, parts in layers.items():
        pos, nor, uv, col, idx, mat_index, mats, base = [], [], [], [], [], [], [], 0
        for i, part in enumerate(parts):
            p = read(part['position'], np.float32).reshape(-1, 3)
            pos.append(yup(p))
            nor.append(yup(read(part['normal'], np.float32).reshape(-1, 3)))
            uv.append(read(part['uv'], np.float32).reshape(-1, 2))
            col.append(read(part['color'], np.float32).reshape(-1, 3))
            tri = read(part['index'], np.uint32).reshape(-1, 3).astype(np.int64)
            idx.append(tri + base)
            mat_index.append(np.full(len(tri), i))
            base += len(p)
            name = part['material']
            if name in EMIT:
                mats.append(material(name, emit=EMIT[name]))
            elif name in FLAT:
                mats.append(material(name, color=FLAT[name], alpha=SEE_THROUGH.get(name, 1)))
            else:
                mats.append(material(name, vertex_color=True))
        pos, nor, uv, col, idx = (np.concatenate(a) for a in (pos, nor, uv, col, idx))
        # drop triangles that collapse when shared vertices are merged
        keep = (idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])
        idx, mat_index = idx[keep], np.concatenate(mat_index)[keep]
        me = bpy.data.meshes.new(layer)
        me.from_pydata(pos.tolist(), [], idx.tolist())
        me.materials.clear()
        for m in mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', mat_index.astype(np.int32))
        me.polygons.foreach_set('use_smooth', np.ones(len(idx), bool))
        me.normals_split_custom_set_from_vertices(nor.tolist())
        layer_uv = me.uv_layers.new(name='UVMap')
        layer_uv.data.foreach_set('uv', uv[idx.ravel()].astype(np.float32).ravel())
        attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        attr.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1), np.float32)], 1).astype(np.float32).ravel())
        obj = bpy.data.objects.new(layer, me)
        scene.collection.objects.link(obj)
        objects[layer] = obj
        log(layer, len(idx), 'triangles')
    return objects, data['placements']


def load_models(placements):
    library = {**models.build_all(), **desk_items.build_all(), **desk_extras.build_all()}
    log('models', {k: len(o.data.polygons) for k, o in library.items()})
    shared = {n: material(f'm_{n}', color=c, tint=n in ('tint', 'film'), alpha={'weave': 0.75, 'film': 0.4}.get(n, 1)) for n, c in models.MATERIALS.items()}
    for obj in library.values():
        for name in obj['slots']:
            obj.data.materials.append(shared[name])
    placed = {}
    for p in placements:
        x, y, z = p['position']
        obj = bpy.data.objects.new(p['model'], library[p['model']].data)
        obj.matrix_world = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(p['yaw'], 4, 'Z') @ Matrix.Scale(p['scale'], 4)
        c = p['color']
        srgb = [(c >> s & 255) / 255 for s in (16, 8, 0)]
        obj.color = (*[v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in srgb], 1)
        scene.collection.objects.link(obj)
        placed.setdefault(p['model'], []).append(obj)
    return library, placed


# ---------------- 光影貼圖 ----------------
def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def unwrap(objects, size, angle=60):
    """One shared, evenly scaled second uv set over all the objects."""
    select(objects)
    for o in objects:
        me = o.data
        layer = me.uv_layers.get('Light') or me.uv_layers.new(name='Light')
        me.uv_layers.active = layer
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0, area_weight=0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in objects:
        lay_out_whole(o.data)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in objects:
        weight = np.array([DENSITY.get(m.name, 1) for m in o.data.materials], np.float32)
        if (weight == 1).all():
            continue
        face = np.empty(len(o.data.polygons), np.int32)
        o.data.polygons.foreach_get('material_index', face)
        uv = np.empty(len(o.data.loops) * 2, np.float32)
        layer = o.data.uv_layers['Light'].data
        layer.foreach_get('uv', uv)
        layer.foreach_set('uv', (uv.reshape(-1, 2) * np.repeat(weight[face], [p.loop_total for p in o.data.polygons])[:, None]).ravel())
    for o in objects:  # leave out the faces that borrow their light
        o.data.polygons.foreach_set('select', marks(o.data) != 1)
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=2.5 / size, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    borrow_light(objects)
    used = area = 0
    for o in objects:
        me = o.data
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers['Light'].data.foreach_get('uv', uv)
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get('loops', tri)
        t = uv.reshape(-1, 2)[tri].reshape(-1, 3, 2)
        d1, d2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
        used += float(np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum() / 2)
        area += sum(p.area for p in me.polygons)
    log('unwrap', [o.name for o in objects][:3], f'fill {used:.0%}, {area:.0f} m2, {size * math.sqrt(used / area):.0f} texels/m')


def marks(me):
    if 'probe' not in me.attributes:
        return np.zeros(len(me.polygons), np.int32)
    value = np.empty(len(me.polygons), np.int32)
    me.attributes['probe'].data.foreach_get('value', value)
    return value


def lay_out_whole(me):
    """Faces marked 2 bring their own layout, in metres along their rings."""
    skin = np.repeat(marks(me) == 2, [p.loop_total for p in me.polygons])
    if skin.any():
        uv, strip = (np.empty(len(me.loops) * 2, np.float32) for _ in range(2))
        me.uv_layers['Light'].data.foreach_get('uv', uv)
        me.uv_layers['Strip'].data.foreach_get('uv', strip)
        me.uv_layers['Light'].data.foreach_set('uv', np.where(np.repeat(skin, 2), strip, uv))
    if 'Strip' in me.uv_layers:
        me.uv_layers.remove(me.uv_layers['Strip'])
        me.uv_layers.active = me.uv_layers['Light']


def borrow_light(objects):
    """Wires and key sides are thinner than a texel: point them at the middle of the face marked -1 instead."""
    for o in objects:
        me = o.data
        mark = marks(me)
        if not (mark == 1).any():
            continue
        source = max((p for p in me.polygons if mark[p.index] < 0), key=lambda p: p.area)
        layer = me.uv_layers['Light'].data
        spot = sum((layer[i].uv for i in source.loop_indices), Vector((0, 0))) / source.loop_total
        for p in me.polygons:
            if mark[p.index] == 1:
                for i in p.loop_indices:
                    layer[i].uv = spot


def spread(pixels, steps):
    """Fill the gaps between the islands from their edges. Blender's own margin would run over the objects baked before."""
    color, filled = pixels[:, :, :3], pixels[:, :, 3] > 0
    for _ in range(steps):
        total, count = np.zeros_like(color), np.zeros(filled.shape, np.float32)
        for shift in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            there = np.roll(filled, shift, (0, 1))
            total += np.roll(color, shift, (0, 1)) * there[:, :, None]
            count += there
        new = ~filled & (count > 0)
        color[new] = total[new] / count[new][:, None]
        filled = filled | new
    return color


def bake(name, size, targets, hide=(), kind='DIFFUSE', passes=('DIRECT', 'INDIRECT')):
    if args.only is not None and name not in args.only:
        return
    image = bpy.data.images.new(f'light_{name}', size, size, float_buffer=True, alpha=True)
    image.colorspace_settings.name = 'Linear Rec.709'
    for o in targets:
        for mat in o.data.materials:
            node = mat.node_tree.nodes.get('bake') or mat.node_tree.nodes.new('ShaderNodeTexImage')
            node.name, node.image = 'bake', image
            mat.node_tree.nodes.active = node
            node.select = True
    for i, o in enumerate(targets):
        o.data.uv_layers.active = o.data.uv_layers['Light']
        for other in hide:
            other.hide_render = other is not o
        select([o])
        bpy.ops.object.bake(type=kind, pass_filter=set(passes), margin=0 if len(targets) > 1 else 6, margin_type='EXTEND', use_clear=i == 0, uv_layer='Light')
        log('baked', name, o.name)
    pixels = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(pixels)
    for other in hide:
        other.hide_render = False
    pixels = pixels.reshape(size, size, 4)
    color = pixels[:, :, :3]
    if len(targets) > 1:
        log(name, f'covered {(pixels[:, :, 3] > 0).mean():.0%}')
        color = spread(pixels, 6)
    np.save(os.path.join(WORK, f'light_{name}.npy'), color.astype(np.float16))


def denoise(light):
    """Open Image Denoise through a one-image compositor tree."""
    size = light.shape[0]
    source = bpy.data.images.new('noisy', size, size, float_buffer=True)
    source.colorspace_settings.name = 'Linear Rec.709'
    pixels = np.ones((size, size, 4), np.float32)
    pixels[:, :, :3] = light
    source.pixels.foreach_set(pixels.ravel())
    source.update()
    work = bpy.data.scenes.new('denoise')
    tree = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    work.compositing_node_group = tree
    image, node, out = (tree.nodes.new(k) for k in ('CompositorNodeImage', 'CompositorNodeDenoise', 'NodeGroupOutput'))
    image.image = source
    tree.links.new(image.outputs[0], node.inputs['Image'])
    tree.links.new(node.outputs[0], out.inputs[0])
    r = work.render
    r.engine, r.use_compositing = 'BLENDER_WORKBENCH', True
    r.resolution_x = r.resolution_y = size
    r.image_settings.file_format, r.image_settings.color_depth = 'OPEN_EXR', '32'
    r.filepath = os.path.join(WORK, 'denoised.exr')
    bpy.ops.render.render(write_still=True, scene=work.name)
    result = bpy.data.images.load(r.filepath)
    flat = np.empty(pixels.size, np.float32)
    result.pixels.foreach_get(flat)
    bpy.data.scenes.remove(work)
    for i in (source, result):
        bpy.data.images.remove(i)
    return flat.reshape(size, size, 4)[:, :, :3]


def srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4, where=v > 0, out=np.zeros_like(v)) - 0.055)


def save_webp(name, v):
    size = v.shape[0]
    v = v + (np.random.default_rng(1).random((size, size, 1), np.float32) - 0.5) / 255  # dither: no bands on the floor
    out = np.ones((size, size, 4), np.float32)
    out[:, :, :3] = np.clip(v, 0, 1)
    image = bpy.data.images.new(f'web_{name}', size, size, alpha=False)
    image.pixels.foreach_set(out.ravel())
    image.file_format = 'WEBP'
    path = os.path.join(WORK, f'{name}.webp')
    image.save(filepath=path, quality=88)
    log(name, os.path.getsize(path) // 1024, 'KB')


def bake_outside(room):
    """The view from the window, lit by the sun. room: everything indoors, which stays out of this."""
    seen, rest, leaves = outside.build()
    unwrap([seen], ATLAS['outside'], 66)
    if args.only is None or 'outside' in args.only:
        for o in room:
            o.hide_render = True
        background = scene.world.node_tree.nodes['Background'].inputs[0]
        dark = tuple(background.default_value)
        lamp = outside.sky(scene.world)
        eye = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))  # reflections as seen from the window
        eye.location = (12.4, 2.4, 1.5)
        scene.collection.objects.link(eye)
        scene.camera, scene.render.bake.view_from = eye, 'ACTIVE_CAMERA'
        bake('outside', ATLAS['outside'], [seen], kind='COMBINED', passes=('DIRECT', 'INDIRECT', 'DIFFUSE', 'GLOSSY', 'EMIT'))
        scene.render.bake.view_from = 'ABOVE_SURFACE'
        background.default_value = dark
        for o in (lamp, eye):
            bpy.data.objects.remove(o)
        for o in room:
            o.hide_render = False
    save_webp('outside', srgb(outside.develop(np.load(os.path.join(WORK, 'light_outside.npy')).astype(np.float32))))
    bpy.data.objects.remove(rest)
    seen.data.materials.clear()  # all in one picture from here on
    seen.data.materials.append(bpy.data.materials.new('outside'))
    seen.data.polygons.foreach_set('material_index', np.zeros(len(seen.data.polygons), np.int32))
    leaves.data.color_attributes['Color'].data.foreach_set('color', outside.develop_leaves(leaves).ravel())
    return [seen, leaves]


def encode(names):
    """Baked light → 8-bit sRGB WebP. All atlases share one scale so they match where they meet."""
    # Far brighter than white anyway; left in, spots next to a window or lamp would keep their noise
    lights = {n: denoise(np.minimum(np.load(os.path.join(WORK, f'light_{n}.npy')).astype(np.float32), 1.5)) for n in names}
    if 'models' in lights:  # folds that touch would otherwise show as black slits
        lights['models'] = np.maximum(lights['models'], 0.05)
    lit = lights['arch'].max(axis=2)
    scale = float(np.percentile(lit[lit > 0.01], 98))
    log(f'light scale {scale:.3f}, median {float(np.median(lit[lit > 0.01])):.3f}')
    for name, light in lights.items():
        save_webp(f'light_{name}', srgb(light / scale))
    return scale


def setup_cycles():
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type == kind
            if any(d.use for d in prefs.devices):
                scene.cycles.device = 'GPU'
                log('rendering on', [d.name for d in prefs.devices if d.use])
                break
        except TypeError:
            continue
    c = scene.cycles
    c.samples, c.use_adaptive_sampling = args.samples, False
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 7, 6, 2, 8
    c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive = 6, False, False
    world = bpy.data.worlds.new('World')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)


def render(path, eye, target, lens=24, size=(1280, 720), samples=96):
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    cam.location = eye
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens, cam.data.clip_start = lens, 0.02
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = os.path.join(WORK, path)
    bpy.ops.render.render(write_still=True)
    log('rendered', path)


def preview(library):
    """Contact sheet of the modelled objects under a soft light."""
    for o in list(scene.collection.objects):
        scene.collection.objects.unlink(o)
    plain = material('ground', color=(0.55, 0.55, 0.53))
    bpy.ops.mesh.primitive_plane_add(size=30)
    bpy.context.object.data.materials.append(plain)
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.57, 0.6, 1)
    lamp = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA'))
    lamp.data.energy, lamp.data.size, lamp.location = 160, 3, (2, -2, 4)
    lamp.rotation_euler = (Vector((0, 0, 0)) - lamp.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(lamp)
    colors = {'backpack': (0.03, 0.03, 0.04), 'bagFlat': (0.03, 0.03, 0.035), 'tote': (0.45, 0.25, 0.09), 'plasticBag': (0.8, 0.74, 0.86),
              'clothBag': (0.78, 0.76, 0.69), 'shopBag': (0.018, 0.037, 0.39), 'tornPack': (0.023, 0.019, 0.14),
              'clothPile': (0.03, 0.03, 0.04), 'garmentLong': (0.02, 0.02, 0.024), 'garmentShort': (0.09, 0.1, 0.12), 'backCushion': (0.05, 0.07, 0.12)}

    def put(name, x, y, turn):
        o = bpy.data.objects.new(name, library[name].data)
        o.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(turn, 4, 'Z')
        o.color = (*colors.get(name, (0.5, 0.5, 0.5)), 1)
        scene.collection.objects.link(o)
    if args.preview == 'desk':
        silver, black = (0.48, 0.5, 0.53), (0.012, 0.012, 0.013)
        colors.update(monitor=black, keyboard=(0.75, 0.75, 0.72), laptop=silver, mouse=black, tumbler=black, tumblerOpen=(0.8, 0.35, 0.27), flask=black, cup=black,
                      mug=(0.75, 0.74, 0.7), fan=(0.86, 0.87, 0.86), fanDark=(0.012, 0.012, 0.013), umbrella=(0.01, 0.39, 0.79), snackBag=(0.8, 0.75, 0.03))
        for i, (name, y, turn) in enumerate((('monitor', 0, -1.2), ('monitor', 0, 2.2), ('tower', 0, -1.1), ('tower', 0, 2.3))):
            put(name, i * 0.62, y, turn)
        put('kuaikuai', 1.24, 0, -1.1)
        scene.collection.objects[-1].location.z = 0.4
        for name, x, turn in (('laptop', 0.05, -1.3), ('laptop', 0.5, 2.4), ('keyboard', 1.05, -1.35), ('mouse', 1.42, -1.2), ('kuaikuai', 1.7, 1.2)):
            put(name, x, -0.55, turn)
        render('preview_desk1.png', (0.95, -2.35, 1.0), (0.93, -0.25, 0.16), 34, (1600, 900))
        for i, name in enumerate(['tumbler', 'tumblerOpen', 'flask', 'cup', 'mug', 'fan', 'fanDark']):
            put(name, i * 0.16 + (0.08 if i > 4 else 0) + (0.13 if i > 5 else 0), -10, -1.2 if i != 4 else 0.4)
        put('snackBag', 1.65, -10, 1.3)
        render('preview_desk2.png', (0.85, -11.3, 0.62), (0.85, -10, 0.1), 34, (1600, 800))
        put('umbrella', 0, -20, 0)
        put('umbrella', 0.4, -20, 2.4)
        render('preview_desk3.png', (0.2, -21.3, 0.95), (0.2, -20, 0.72), 40, (900, 1000))
        return
    row = [('chairLeather',), ('chairMeshHead', 'backCushion'), ('chairExec',), ('chairLeather', 'garmentLong'), ('chairLeather', 'garmentShort')]
    for i, group in enumerate(row):
        for turn, y in ((-0.6, 0), (2.4, 1.5)):
            for name in group:
                put(name, 0, 0, 0)
                scene.collection.objects[-1].matrix_world = Matrix.Translation((i * 1.0, y, 0)) @ Matrix.Rotation(turn, 4, 'Z')
    render('preview_chairs.png', (2.0, -4.6, 2.1), (2.0, 0.7, 0.5), 32, (1600, 900))
    for i, name in enumerate(['backpack', 'tote', 'plasticBag', 'bagFlat', 'clothPile', 'backpack']):
        put(name, i * 0.5, -10, -1.1 if i < 5 else 2.0)
    render('preview_bags.png', (1.25, -12.2, 0.95), (1.25, -10, 0.14), 32, (1600, 700))
    for i, (name, turn) in enumerate((('plasticBag', -1.1), ('clothBag', -0.5), ('clothBag', 2.4), ('shopBag', -1.1), ('shopBag', 1.9), ('tornPack', -1.1), ('tornPack', 2.0))):
        put(name, i * 0.4, -20, turn)
    render('preview_bags2.png', (1.2, -22.2, 1.05), (1.2, -20, 0.14), 26, (1800, 700))


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    setup_cycles()
    layers, placements = load_layers()
    library, placed = load_models(placements)
    if args.preview in ('models', 'desk'):
        preview(library)
        return
    if args.preview == 'room':
        eye = lambda x, y, z, yaw, pitch: ((x, -z, y), (x + math.cos(yaw) * math.cos(pitch), -(z + math.sin(yaw) * math.cos(pitch)), y + math.sin(pitch)))
        render('view_aisle.png', *eye(-0.22, 1.52, 0.73, -0.15, -0.16), 32.6)
        render('view_window.png', *eye(13.77, 1.51, -1.75, 3.27, -0.25), 32.6)
        return
    unwrap([layers['arch']], ATLAS['arch'])
    unwrap([layers['props']], ATLAS['props'])
    for o in library.values():
        scene.collection.objects.link(o)
    unwrap(list(library.values()), ATLAS['models'], 72)
    for o in library.values():
        scene.collection.objects.unlink(o)
    bake('arch', ATLAS['arch'], [layers['arch']])
    bake('props', ATLAS['props'], [layers['props']])
    # One light has to suit every place a model stands, so whatever happens to touch this one is left out
    bake('models', ATLAS['models'], [placed[n][min(BAKE_AT.get(n, 0), len(placed[n]) - 1)] for n in library],
         hide=[layers['props'], *(o for objs in placed.values() for o in objs)])
    data = {'lightScale': encode(['arch', 'props', 'models']), 'models': [
        [p['model'], *(round(v, 4) for v in (*p['position'], p['yaw'], p['scale'])), p['color']] for p in placements]}
    json.dump(data, open(os.path.join(WORK, 'placements.json'), 'w'), separators=(',', ':'))
    for objs in placed.values():
        for o in objs:
            bpy.data.objects.remove(o)
    for o in library.values():
        scene.collection.objects.link(o)
    view = bake_outside([*layers.values(), *library.values()])
    for o in [*layers.values(), *library.values(), view[0]]:
        o.data.uv_layers['UVMap'].active_render = True
        o.data.uv_layers.active = o.data.uv_layers['UVMap']
    select([*layers.values(), *library.values(), *view])
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(WORK, 'office.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
        export_materials='EXPORT', export_image_format='NONE', export_vertex_color='ACTIVE', export_normals=True, export_texcoords=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=15, export_draco_normal_quantization=10, export_draco_texcoord_quantization=14, export_draco_color_quantization=10,
        export_animations=False, export_skins=False, export_morph=False)
    log('glb', os.path.getsize(os.path.join(WORK, 'office.glb')) // 1024, 'KB')


main()
