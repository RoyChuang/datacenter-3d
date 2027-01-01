"""Textures of the rider. Run by build.mjs after model.py:

blender -b --factory-startup --python-exit-code 1 -P scripts/rider/bake.py -- <folder> → body.json, body.bin and the pictures

The thin parts are laid out on one picture, into which colour, relief and roughness of the fine ones are baked. The cloak is
a sheet of its own, drawn here without a model; src/rider/cloak.js moves it."""
import json
import sys
import time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'chase'))
import bpy
import numpy as np
from people import linear, noise, step
from surface import MATERIALS, make_materials

HERE = Path(sys.argv[sys.argv.index('--') + 1])
SIZE, MARGIN = 2048, 8
# How much finer than the rest a part is on the picture
FINER = dict(head=1.7, labrum=1.7, jaw=1.5, palp=1.2, brooch=1.5, buckle=1.5, buttons=1.4, flange=1.2, house=1.1, sole=.5, case=.8, antenna=.8, hose=.6, thread=1, trousers=.9)
START = time.time()
scene = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)


def mesh(name, v, t, material=None, colour=None, normals=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.astype(float).tolist(), [], t.tolist())
    me.shade_smooth()
    if normals is not None:
        me.normals_split_custom_set_from_vertices(normals.astype(float).tolist())
    if colour is not None:
        a = me.attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.concatenate([colour, np.ones((len(v), 1))], 1).astype(np.float32).ravel())
        a = me.attributes.new('rest', 'FLOAT_VECTOR', 'POINT')
        a.data.foreach_set('vector', v.astype(np.float32).ravel())
    if material:
        me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def select(*obs):
    for o in scene.objects:
        o.select_set(o in obs)
    bpy.context.view_layer.objects.active = obs[-1]


def picture(name, size, data=False):
    i = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    i.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    return i


def save(image, quality):
    image.file_format = 'WEBP'
    image.filepath_raw = str(HERE / f'{image.name}.webp')
    image.save(quality=quality)


# ------------------------------------------------------------------ body

def body():
    model = np.load(HERE / 'model.npz', allow_pickle=True)
    low = [p for p in model['low'] if p['uv'] is None]
    make_materials()
    fine = [mesh(p['name'], p['v'], p['t'], MATERIALS[p['material']], p['c']) for p in model['high']]
    for p in model['high']:                                                                                                     # the other half of each pair, for the shade it throws
        if p['name'] in {q['name'] for q in low if q['side']}:
            mesh('shade', p['v'] * [-1, 1, 1], p['t'][:, ::-1], MATERIALS[p['material']], p['c'])
    target = bpy.data.materials.new('target')
    target.use_nodes = True
    node = target.node_tree.nodes.new('ShaderNodeTexImage')
    target.node_tree.nodes.active = node
    first = [p for p in low if not p['side']]
    thin = [mesh('low ' + p['name'], p['v'], p['t'], target, normals=p['n']) for p in first]

    # Lay the parts out, each at its own fineness
    select(*thin)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.25, island_margin=0, area_weight=.3, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    for p, o in zip(first, thin):
        uv = o.data.uv_layers.active.uv
        a = np.empty(len(uv) * 2, np.float32)
        uv.foreach_get('vector', a)
        uv.foreach_set('vector', a * FINER.get(p['name'], 1))
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.0022, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    print(f'laid out {time.time() - START:.0f} s', flush=True)

    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = 'GPU'
                break
        except TypeError:
            pass
    scene.render.engine = 'CYCLES'
    scene.cycles.use_denoising = False
    b = scene.render.bake
    b.use_selected_to_active, b.cage_extrusion, b.max_ray_distance, b.margin, b.use_clear = True, .005, .014, MARGIN, False
    for o in thin:
        o.visible_shadow = o.visible_diffuse = o.visible_glossy = o.visible_transmission = False
        o.hide_render = True
    views = {}
    for m in {p['material'] for p in model['high']}:                                                                            # two more ways to see each material: its colour and its roughness
        t = MATERIALS[m].node_tree
        principled = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
        out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
        glow = t.nodes.new('ShaderNodeEmission')
        mixed = t.nodes.new('ShaderNodeCombineColor')
        ao = t.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples, ao.inputs['Distance'].default_value = 16, .07
        t.links.new(ao.outputs['AO'], mixed.inputs[0])
        for k, name in ((1, 'Roughness'), (2, 'Metallic')):
            s = principled.inputs[name]
            if s.is_linked:
                t.links.new(s.links[0].from_socket, mixed.inputs[k])
            else:
                mixed.inputs[k].default_value = s.default_value
        views[m] = (t, out, glow, principled.outputs[0], {'colour': principled.inputs['Base Color'].links[0].from_socket, 'surface': mixed.outputs[0]})
    for name, kind, samples, quality in (('colour', 'EMIT', 12, 90), ('surface', 'EMIT', 12, 88), ('relief', 'NORMAL', 4, 92)):
        image = picture(name, SIZE, name != 'colour')
        image.generated_color = {'colour': (.1, .06, .04, 1), 'surface': (1, .6, 0, 1), 'relief': (.5, .5, 1, 1)}[name]
        node.image = image
        scene.cycles.samples = samples
        for t, out, glow, shaded, ways in views.values():
            if kind == 'EMIT':
                t.links.new(ways[name], glow.inputs[0])
                t.links.new(glow.outputs[0], out.inputs[0])
            else:
                t.links.new(shaded, out.inputs[0])
        for a, o in zip(fine, thin):
            o.hide_render = False
            select(a, o)
            bpy.ops.object.bake(type=kind)
            o.hide_render = True
        save(image, quality)
        print(f'{name} {time.time() - START:.0f} s', flush=True)

    # Corners that differ in their place on the picture become vertices of their own
    groups, place = {}, {p['name'] + str(i): o for i, (p, o) in enumerate(zip(first, thin))}
    keys = iter(place.values())
    at = None
    for p in model['low']:
        g = groups.setdefault(p['material'] if p['uv'] is not None else 'body', [])
        t = p['t']
        if p['uv'] is not None:
            g.append((p['v'], p['n'], np.asarray(p['uv'], np.float32), p['w'], t))
            continue
        if not p['side']:
            o = next(keys)
            at = np.empty(len(o.data.loops) * 2, np.float32)
            o.data.uv_layers.active.uv.foreach_get('vector', at)
            at = at.reshape(-1, 3, 2)
        corner = (at[:, ::-1] if p['side'] else at).reshape(-1, 2)                                                              # its twin has every triangle the other way round
        pairs = np.concatenate([t.reshape(-1, 1).astype(np.float64), np.round(corner * SIZE * 8)], 1)
        _, where, index = np.unique(pairs, axis=0, return_index=True, return_inverse=True)
        v = t.ravel()[where]
        g.append((p['v'][v], p['n'][v], corner[where], p['w'][v], index.reshape(-1, 3)))
    pack(groups)


def pack(groups):
    """The four strongest bones of every vertex, and everything in one file."""
    blob, meta = bytearray(), {}
    for name, parts in groups.items():
        start, out = 0, [[] for _ in range(6)]
        for v, n, uv, w, t in parts:
            bones = np.argsort(-w, 1)[:, :4]
            share = np.take_along_axis(w, bones, 1)
            share[share < .004] = 0
            byte = np.round(share / share.sum(1, keepdims=True) * 255).astype(int)
            byte[:, 0] += 255 - byte.sum(1)
            bones[byte == 0] = 0
            for k, a in enumerate((v, n, uv, bones, byte, t + start)):
                out[k].append(a)
            start += len(v)
        meta[name] = {}
        for key, a, kind in zip(('position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'index'), out, ('<f4', '<f4', '<f4', 'u1', 'u1', '<u4')):
            a = np.concatenate(a).astype(kind)
            while len(blob) % 4:
                blob.append(0)
            meta[name][key] = [len(blob), int(a.size)]
            blob += a.tobytes()
        print(name, start, 'vertices', meta[name]['index'][1] // 3, 'triangles')
    (HERE / 'body.bin').write_bytes(blob)
    (HERE / 'body.json').write_text(json.dumps(meta))


# ------------------------------------------------------------------ cloak

WIDE, LONG = .84, .62  # of the cloth as it is drawn


def cloak(size=1024):
    """u runs from the right edge to the left one (0..1), t from the neck to the hem (0..1, downwards)."""
    x, y = np.meshgrid((np.arange(size) + .5) / size, 1 - (np.arange(size) + .5) / size)                                        # the first row of a picture is at the bottom
    u, t = x.ravel() * 2 - 1, y.ravel()
    at = np.stack([u * WIDE / 2, t * LONG, 0 * u], 1).astype(np.float32)
    worn = np.clip(.5 + .22 * noise(at, .16, 201) + .18 * noise(at, .045, 202) + .12 * noise(at, .015, 204), 0, 1)[:, None]
    c = linear('#1f3a24') + (linear('#3a5f3b') - linear('#1f3a24')) * worn
    # Folds that stay pressed in below the collar, fading out downwards
    fold = np.sin(u * 27 + 2 * np.sin(u * 5)) * (.35 + .65 * step(.9, .05, t)) + .5 * np.sin(u * 51 + 3 * np.sin(u * 7 + 2 * t)) * step(.6, .0, t) + .6 * noise(at, .10, 211) * step(0, .4, t)
    height = .0060 * fold
    # A patch, sewn on by hand
    px, py = (u + .30) * WIDE / 2, (t - .44) * LONG
    px, py = px * .97 - py * .24, px * .24 + py * .97
    inside = np.maximum(np.abs(px) - .046, np.abs(py) - .038)
    c = np.where((inside < 0)[:, None], linear('#4d5230') * (.8 + .4 * worn), c)
    height += .0012 * step(.0012, -.0008, inside)
    along = np.where(np.abs(px) / .046 > np.abs(py) / .038, py, px)
    stitch = (np.abs(inside + .0045) < .0013) & (np.sin(along * 2 * np.pi / .011) > -.1)
    c = np.where(stitch[:, None], linear('#b5a77c'), c)
    height += .0008 * stitch
    dirt = (step(.5, 1.0, t) * np.clip(.55 + .5 * noise(at, .07, 203), 0, 1))[:, None] * .75
    c = c * (1 - dirt) + linear('#3a3222') * dirt
    c = c * (.80 + .20 * np.clip(fold, -1, 1))[:, None]                                                                         # the valleys lie in the shade
    weave = np.sin(at[:, 0] * 2 * np.pi / .0042) * np.sin(at[:, 1] * 2 * np.pi / .0042)
    height += .00022 * weave + .0003 * noise(at, .006, 212)
    h = height.reshape(size, size)
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * size / 2 / WIDE, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * size / 2 / LONG
    gx[:, [0, -1]] = 0
    gy[[0, -1]] = 0
    n = np.stack([-gx, -gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    srgb = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055).reshape(size, size, 3)
    draw('cloak-colour', srgb, 88)
    draw('cloak-relief', n * .5 + .5, 88)

    # How far inside the cloth a spot is (.5 = the edge), for three states of wear: red whole, green torn, blue in rags
    s = 512
    x, y = np.meshgrid((np.arange(s) + .5) / s, 1 - (np.arange(s) + .5) / s)
    u, t = x.ravel() * 2 - 1, y.ravel()
    near = lambda d: np.clip(.5 - d * 9, 0, 1).reshape(s, s)
    draw('cloak-wear', np.stack([near(edge(u, t, 0)), near(edge(u, t, 1)), near(edge(u, t, 2))], -1), 100)


TEARS = [[(-.86, .10, .20), (-.62, .07, .11), (-.43, .09, .26), (-.17, .06, .10), (.02, .10, .17), (.26, .06, .24), (.47, .10, .12), (.66, .05, .22), (.88, .11, .15)],
         [(-.74, .13, .34), (-.38, .08, .30), (-.20, .06, .16), (.12, .09, .38), (.40, .10, .22), (.72, .12, .36)],
         [(-.66, .14, .28), (-.30, .12, .40), (.06, .07, .22), (.30, .13, .36), (.70, .16, .30)]]
SLITS = [[(-.34, .70, .010, .050, .5), (.16, .78, .009, .036, -.3), (.58, .62, .011, .060, .2), (-.70, .72, .010, .032, 0)],
         [(-.52, .46, .016, .070, .4), (.22, .40, .020, .060, -.3), (.56, .50, .014, .070, .2), (-.10, .58, .012, .05, .1)],
         [(-.40, .30, .018, .060, .3), (.44, .28, .022, .050, -.2), (.10, .36, .014, .05, .2)]]
SHORTER = [0, .24, .50]


def edge(u, t, state):
    """Below 0 inside the cloth: a ragged hem with long tears and a few slits."""
    r = np.random.RandomState(12 + state)
    length = 1 - SHORTER[state]
    hem = np.zeros(len(u))
    for centre, width, depth in TEARS[state]:
        hem = np.maximum(hem, depth * np.maximum(0, 1 - np.abs(u - centre - .12 * (length - t)) / width) ** .75)
    hem = hem + .020 + .05 * np.interp(u, np.linspace(-1, 1, 130), r.rand(130)) ** 2 + .016 * np.interp(u + .35 * (length - t), np.linspace(-1.5, 1.5, 420), r.rand(420))
    d = t - (length - hem)
    d = np.maximum(d, np.abs(u) - (1 - .012 - (.04 + .1 * state) * np.interp(t, np.linspace(0, 1, 50), r.rand(50)) ** 3 - .012 * np.interp(t, np.linspace(0, 1, 200), r.rand(200))))
    for cu, ct, a, b, lean in SLITS[state]:
        x, y = u - cu - lean * (t - ct) * .6, t - ct
        angle = np.arctan2(y / b, x / a)
        d = np.maximum(d, (1 - np.hypot(x / a, y / b) + .10 * np.sin(3 * angle + cu * 20) + .07 * np.sin(13 * angle)) * .03)
    return d


def draw(name, rows, quality):
    i = picture(name, len(rows), True)
    i.pixels.foreach_set(np.concatenate([rows, np.ones((*rows.shape[:2], 1))], -1).astype(np.float32).ravel())
    i.update()
    save(i, quality)


if __name__ == '__main__':
    only = sys.argv[sys.argv.index('--') + 2:]
    if only != ['cloak']:
        body()
    cloak()
    print(f'{time.time() - START:.0f} s')
