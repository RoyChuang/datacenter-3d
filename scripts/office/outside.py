"""What the window by the cabinets looks out on: the neighbouring buildings around the court, as real geometry, so
they shift against each other when you walk past the window.

Positions were triangulated from five video frames; the sun height comes from the shadows in the pink wall's deep
windows (noon, mid September). The video never shows the ground, the far right end or anything above the blind:
those parts are made up.

All coordinates here are the page's (metres; x along the room, y up, the window wall at z = -3.07, outdoors is -z).
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

SUN = (0.28, 0.927, 0.25)  # towards the sun
FLOOR = 3.5  # storey height of the neighbours
GROUND = -12.5
TOP = 2.6  # the blind hides everything above; higher parts only cast shadows
ROOF = 9.0

# name: (tile colour, joint colour, tile size, joint width, tile to tile variation, speckle, roughness)
TILED = {
    'out_pink': ((0.56, 0.315, 0.30), (0.40, 0.22, 0.21), (0.92, 0.86), 0.014, 0.10, 0.10, 0.6),
    'out_cream': ((0.74, 0.63, 0.545), (0.36, 0.29, 0.25), (0.925, 0.86), 0.016, 0.07, 0.16, 0.5),
    'out_white': ((0.68, 0.65, 0.60), (0.42, 0.39, 0.355), (1.2, 0.86), 0.014, 0.05, 0.06, 0.55),
    'out_white2': ((0.62, 0.63, 0.62), (0.42, 0.43, 0.43), (1.5, 1.75), 0.02, 0.04, 0.04, 0.6),
    'out_teal': ((0.035, 0.40, 0.37), (0.50, 0.62, 0.60), (0.92, 9.0), 0.05, 0.16, 0.0, 0.12),
    'out_far': ((0.56, 0.55, 0.52), (0.42, 0.42, 0.41), (3.2, 1.75), 0.05, 0.08, 0.05, 0.7),
    'out_ground': ((0.115, 0.115, 0.112), (0.075, 0.075, 0.073), (3.0, 3.0), 0.03, 0.12, 0.22, 0.9),
    'out_granite': ((0.46, 0.38, 0.36), (0.2, 0.17, 0.16), (9.0, 9.0), 0.0, 0.0, 0.75, 0.6),
}
PLAIN = {
    'out_band': (0.24, 0.085, 0.075), 'out_sill': (0.72, 0.62, 0.56), 'out_mint': (0.55, 0.70, 0.64), 'out_rail': (0.30, 0.58, 0.52),
    'out_frame': (0.045, 0.042, 0.042), 'out_slab': (0.72, 0.74, 0.71), 'out_hedge': (0.05, 0.10, 0.03), 'out_line': (0.45, 0.45, 0.43), 'out_trunk': (0.11, 0.085, 0.06),
}
GLASS = {'out_glassGreen': (0.20, 0.31, 0.225), 'out_glassDark': (0.075, 0.065, 0.08), 'out_glassSky': (0.21, 0.26, 0.28)}
# Lightmap density relative to the rest, for what is far away or seldom looked at
DENSITY = {'out_ground': 0.35, 'out_line': 0.35, 'out_far': 0.3, 'out_white2': 0.65, 'out_hedge': 0.35, 'out_granite': 3.5}


class Shell:
    """Quads with a uv in metres."""

    def __init__(self):
        self.points, self.uvs, self.materials = [], [], []

    def quad(self, corner, e1, e2, material, uv):
        c, a, b = (np.array(v, float) for v in (corner, e1, e2))
        self.points.append([c, c + a, c + a + b, c + b])
        (u, v), w, h = uv, np.linalg.norm(a), np.linalg.norm(b)
        self.uvs.append([(u, v), (u + w, v), (u + w, v + h), (u, v + h)])
        self.materials.append(material)

    def mesh(self, name, keep):
        """keep(points) decides which quads go in."""
        picked = [i for i, p in enumerate(self.points) if keep(np.array(p))]
        me = bpy.data.meshes.new(name)
        corners = [(p[0], -p[2], p[1]) for i in picked for p in self.points[i]]
        me.from_pydata(corners, [], [(4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 3) for k in range(len(picked))])
        names = sorted({self.materials[i] for i in picked})
        for n in names:
            me.materials.append(material(n))
        me.polygons.foreach_set('material_index', np.array([names.index(self.materials[i]) for i in picked], np.int32))
        layer = me.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv', np.array([uv for i in picked for uv in self.uvs[i]], np.float32).ravel())
        weld = bmesh.new()  # neighbouring tiles become one piece in the light texture
        weld.from_mesh(me)
        bmesh.ops.remove_doubles(weld, verts=weld.verts, dist=1e-4)
        weld.to_mesh(me)
        weld.free()
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        return obj


class Facade:
    """A wall seen from its front. u runs to the right along the wall, y is up, d sticks out of it."""

    def __init__(self, shell, facing, at):
        self.shell, self.at = shell, at
        self.out, self.right = {'+x': ((1, 0, 0), (0, 0, -1)), '-x': ((-1, 0, 0), (0, 0, 1)), '+z': ((0, 0, 1), (1, 0, 0))}[facing]
        self.sign = sum(self.right)
        self.along = 2 if facing.endswith('x') else 0

    def point(self, u, y, d):
        """u is the world coordinate along the wall (z or x)."""
        p = [0.0, y, 0.0]
        p[self.along] = u
        p[2 - self.along] = self.at + d * sum(self.out)
        return p

    def rect(self, u0, u1, y0, y1, material, d=0.0):
        u0, u1 = sorted((u0, u1), key=lambda u: u * self.sign)
        self.shell.quad(self.point(u0, y0, d), np.multiply(self.right, abs(u1 - u0)), (0, y1 - y0, 0), material, (u0 * self.sign, y0))

    def box(self, u0, u1, y0, y1, d0, d1, material, side=None):
        """Front, top, bottom and both ends."""
        side = side or material
        u0, u1 = sorted((u0, u1), key=lambda u: u * self.sign)
        w, h, r, o = abs(u1 - u0), y1 - y0, np.array(self.right), np.array(self.out)
        s, q = self.shell, self.point
        self.rect(u0, u1, y0, y1, material, d1)
        s.quad(q(u0, y1, d1), r * w, o * (d0 - d1), side, (0, 0))
        s.quad(q(u0, y0, d0), r * w, o * (d1 - d0), side, (0, 0))
        s.quad(q(u0, y0, d0), o * (d1 - d0), (0, h, 0), side, (0, y0))
        s.quad(q(u1, y0, d1), o * (d0 - d1), (0, h, 0), side, (0, y0))

    def wall(self, u, y, paint, holes=()):
        """paint: material name, or a list of (u0, u1, y0, y1, name), the last match wins. holes: (u0, u1, y0, y1)."""
        paint = [(-1e3, 1e3, -1e3, 1e3, paint)] if isinstance(paint, str) else paint
        areas = [(*sorted(a[:2]), *a[2:]) for a in (*paint, *holes)]
        cuts = lambda lo, hi, k: sorted({lo, hi, *(a[i] for a in areas for i in (k, k + 1) if lo < a[i] < hi)})
        us, ys = cuts(*sorted(u), 0), sorted({*cuts(*y, 2), TOP})
        for a, b in zip(us, us[1:]):
            for c, e in zip(ys, ys[1:]):
                m, n = (a + b) / 2, (c + e) / 2
                hit = [k for k in areas if k[0] < m < k[1] and k[2] < n < k[3]]
                if len(hit[-1]) == 5:
                    self.rect(a, b, c, e, hit[-1][4])

    def recess(self, u0, u1, y0, y1, depth, lining):
        """The four sides of a hole."""
        u0, u1 = sorted((u0, u1), key=lambda u: u * self.sign)
        w, h, r, o = abs(u1 - u0), y1 - y0, np.array(self.right), np.array(self.out)
        s, q = self.shell, self.point
        s.quad(q(u0, y0, 0), r * w, o * -depth, lining, (u0 * self.sign, 0))
        s.quad(q(u0, y1, -depth), r * w, o * depth, lining, (u0 * self.sign, 0))
        s.quad(q(u0, y0, 0), o * -depth, (0, h, 0), lining, (0, y0))
        s.quad(q(u1, y0, -depth), o * depth, (0, h, 0), lining, (0, y0))

    def window(self, u0, u1, y0, y1, depth, lining, glass, posts=(0.5,), rails=(), frame=0.055, sill=None):
        """Window set back into the wall. posts and rails: where bars cross it, as a share of its size."""
        u0, u1 = sorted((u0, u1))
        self.recess(u0, u1, y0, y1, depth, lining)
        d = -depth
        self.rect(u0, u1, y0, y1, glass, d)
        f = frame
        for a, b in ((u0, u0 + f), (u1 - f, u1), *((u0 + (u1 - u0) * p - f / 2, u0 + (u1 - u0) * p + f / 2) for p in posts)):
            self.box(a, b, y0, y1, d, d + 0.05, 'out_frame')
        for a, b in ((y0, y0 + f), (y1 - f, y1), *((y0 + (y1 - y0) * p - f / 2, y0 + (y1 - y0) * p + f / 2) for p in rails)):
            self.box(u0, u1, a, b, d, d + 0.045, 'out_frame')
        if sill:
            out, thick, name = sill
            self.box(u0 - 0.06, u1 + 0.06, y0 - thick, y0, 0, out, name)


# ---------------- 材質 ----------------
def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes['Principled BSDF']
    math_node = lambda op, a, b=None: _math(nodes, links, op, a, b)
    if name in GLASS or name in PLAIN:
        shader.inputs['Base Color'].default_value = (*(GLASS.get(name) or PLAIN[name]), 1)
        shader.inputs['Roughness'].default_value = 0.06 if name in GLASS else 0.6
        if name in GLASS:
            shader.inputs['IOR'].default_value = 1.75  # coated panes mirror more than plain glass
        return mat
    tile, joint, (w, h), gap, vary, speckle, rough = TILED[name]
    shader.inputs['Roughness'].default_value = rough
    uv = nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(uv.outputs[0], split.inputs[0])
    cells, edge = [], None
    for axis, size in zip('XY', (w, h)):
        t = math_node('DIVIDE', split.outputs[axis], size)
        cells.append(math_node('FLOOR', t))
        near = math_node('MULTIPLY', math_node('PINGPONG', t, 0.5), size)  # distance to the nearest joint
        edge = near if edge is None else math_node('MINIMUM', edge, near)
    cell = nodes.new('ShaderNodeCombineXYZ')
    links.new(cells[0], cell.inputs[0])
    links.new(cells[1], cell.inputs[1])
    random = nodes.new('ShaderNodeTexWhiteNoise')
    links.new(cell.outputs[0], random.inputs['Vector'])
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value, grain.inputs['Detail'].default_value = 14 if name != 'out_granite' else 90, 4
    place = nodes.new('ShaderNodeTexCoord')
    links.new(place.outputs['Object'], grain.inputs['Vector'])
    stains = nodes.new('ShaderNodeTexNoise')  # rain marks: long and vertical
    stains.inputs['Scale'].default_value, stains.inputs['Detail'].default_value = 1.0, 5
    stretch = nodes.new('ShaderNodeMapping')
    stretch.inputs['Scale'].default_value = (2.2, 2.2, 0.22)
    links.new(place.outputs['Object'], stretch.inputs['Vector'])
    links.new(stretch.outputs[0], stains.inputs['Vector'])
    shade = math_node('ADD', 1.0, math_node('MULTIPLY', math_node('SUBTRACT', random.outputs['Value'], 0.5), vary))
    shade = math_node('ADD', shade, math_node('MULTIPLY', math_node('SUBTRACT', grain.outputs[0], 0.5), speckle * 2))
    shade = math_node('ADD', shade, math_node('MULTIPLY', math_node('SUBTRACT', stains.outputs[0], 0.5), 0.22))
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value, mix.inputs['B'].default_value = (*tile, 1), (*joint, 1)
    if gap:
        links.new(math_node('LESS_THAN', edge, gap / 2), mix.inputs['Factor'])
    else:
        mix.inputs['Factor'].default_value = 0
    scale = nodes.new('ShaderNodeVectorMath')
    scale.operation = 'SCALE'
    links.new(mix.outputs['Result'], scale.inputs[0])
    links.new(shade, scale.inputs['Scale'])
    links.new(scale.outputs[0], shader.inputs['Base Color'])
    return mat


def _math(nodes, links, operation, a, b):
    node = nodes.new('ShaderNodeMath')
    node.operation = operation
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)):
            node.inputs[i].default_value = v
        elif v is not None:
            links.new(v, node.inputs[i])
    return node.outputs[0]


# ---------------- 建築 ----------------
FLOORS = range(-3, 3)


def pink_wing(s):
    """Left: stone wing. Its long side runs away from us (x = 0.8); a cream stone corner closes it at the front."""
    x, front, back = 0.8, -13.25, -27.0
    band = lambda u0, u1: [(u0, u1, y, y + 0.13, 'out_band') for y in np.arange(-0.13 - 1.72 * 8, ROOF, 1.72)]
    openings = [(z, z - 1.5, 0.88 + FLOOR * k, 2.5 + FLOOR * k) for k in FLOORS for z in (-17.05, -19.7, -22.35, -25.0)]
    side = Facade(s, '+x', x)
    side.wall((back, front), (GROUND, ROOF), [(back, front, -99, 99, 'out_pink'), (-15.1, front, -99, 99, 'out_cream'), *band(-15.1, front)], openings)
    for o in openings:
        side.window(*o, 0.43, 'out_pink', 'out_glassDark', posts=(0.62,), sill=(0.05, 0.07, 'out_sill'))
    corner = Facade(s, '+z', front)
    corner.wall((0.1, x), (GROUND, ROOF), [(0, 1, -99, 99, 'out_cream'), *band(0, 1)])
    # 兩翼之間內凹的後牆
    rear = Facade(s, '+z', back)
    holes = [(u, u + 1.3, 0.88 + FLOOR * k, 2.5 + FLOOR * k) for k in FLOORS for u in (1.5, 3.7)]
    rear.wall((x, 6), (GROUND, ROOF), 'out_pink', holes)
    for o in holes:
        rear.window(*o, 0.3, 'out_pink', 'out_glassDark', sill=(0.05, 0.07, 'out_sill'))


def green_wing(s):
    """Left, nearer: glass front with a projecting teal parapet on every floor."""
    f = Facade(s, '+x', -0.9)
    near, far, post = -4.6, -14.3, 0.92
    mint = [(z, z - 1.25) for z in (-7.0,)]
    for k in FLOORS:
        y = FLOOR * k
        f.rect(near, far, y + 0.08, y + 2.3, 'out_glassGreen')
        for a, b in mint:  # 不透明的淡綠壁板，上面有個小通風窗
            f.box(a, b, y + 0.08, y + 2.3, 0, 0.06, 'out_mint')
            f.box(a - 0.45, b + 0.35, y + 1.15, y + 1.75, 0.06, 0.09, 'out_frame')
        for at, t in ((0.2, 0.06), (0.77, 0.06)):
            f.box(near, far, y + at, y + at + t, 0, 0.07, 'out_rail')
        for i in range(11):
            u = near - i * post
            f.box(u, u - 0.03, y + 0.08, y + (1.25 if i % 4 else 2.3), 0, 0.06, 'out_slab')
        f.box(near, far, y - 0.64, y + 0.08, 0, 0.35, 'out_teal', 'out_slab')
        f.box(near, far, y - 1.2, y - 0.64, 0, 0.31, 'out_slab')


def white_block(s):
    """Straight ahead: sunlit white front with one window every 3.9 m."""
    f = Facade(s, '+z', -14.7)
    holes = [(c - 0.58, c + 0.58, 0.79 + FLOOR * k, 2.35 + FLOOR * k) for k in FLOORS for c in (7.1, 11.0, 14.9)]
    f.wall((5.56, 17), (GROUND, ROOF), 'out_white', holes)
    for o in holes:
        f.window(*o, 0.2, 'out_white', 'out_glassSky', rails=(0.62,), sill=(0.05, 0.1, 'out_slab'))
    for at, facing in ((17, '+x'), (5.56, '-x')):
        Facade(s, facing, at).wall((-27, -14.7), (GROUND, ROOF), 'out_white')


def far_block(s):
    """Right, further back: white building with a glazed stairwell; trees hide its end."""
    f = Facade(s, '+z', -20.0)
    y = lambda k: FLOOR * k
    windows = [(u, u + 1.15, -0.38 + y(k), 0.95 + y(k)) for k in FLOORS for u in (18.4, 22.15)]
    dark = [(24.9, 26.45, -1.06 + y(k), 2.2 + y(k)) for k in FLOORS]
    glass = [(26.7, 28.4, -0.9 + y(k), 1.0 + y(k)) for k in FLOORS] + [(29.4, 31.8, -0.9 + y(k), 1.0 + y(k)) for k in FLOORS]
    f.wall((17, 33), (GROUND, ROOF), 'out_white2', [*windows, *dark, *glass])
    for o in windows:
        f.window(*o, 0.18, 'out_white2', 'out_glassSky', sill=(0.08, 0.07, 'out_slab'))
    for o in dark:
        f.window(*o, 0.5, 'out_white2', 'out_glassDark', rails=(0.42,))
    for o in glass:
        f.window(*o, 0.12, 'out_white2', 'out_glassSky', posts=(0.33, 0.67))
    end = Facade(s, '-x', 46.0)  # 視線盡頭的樓，擋住地平線
    holes = [(u, u - 1.8, 0.5 + y(k), 2.0 + y(k)) for k in FLOORS for u in np.arange(-3.0, -44, -3.2)]
    end.wall((-46, -1), (GROUND, ROOF), 'out_far', holes)
    for o in holes:
        end.window(*o, 0.15, 'out_far', 'out_glassSky', frame=0.09)
    behind = Facade(s, '+z', -40.0)
    holes = [(u, u + 1.8, 0.5 + y(k), 2.0 + y(k)) for k in FLOORS for u in np.arange(31.0, 45, 3.2)]
    behind.wall((29, 46), (GROUND, ROOF), 'out_far', holes)
    for o in holes:
        behind.window(*o, 0.15, 'out_far', 'out_glassSky', frame=0.09)


def court(s):
    """Ground between the buildings: paving, a kerbed strip of green along the white block, bay lines."""
    flat = lambda x0, x1, z0, z1, y, name: s.quad((x0, y, z0), (x1 - x0, 0, 0), (0, 0, z1 - z0), name, (x0, -z0))
    flat(-1.3, 46, -3.4, -40, GROUND, 'out_ground')
    for x in np.arange(6, 17.1, 2.75):
        flat(x, x + 0.1, -6.2, -11, GROUND + 0.01, 'out_line')
    for x0, x1, z, name, y in ((5.6, 17, -12.9, 'out_slab', 0.18), (5.75, 16.85, -13.05, 'out_hedge', 0.75), (17.6, 33, -18.2, 'out_slab', 0.18), (17.75, 32.8, -18.35, 'out_hedge', 0.75)):
        depth = -14.7 - z if x0 < 17 else -20.0 - z
        Facade(s, '+z', z).rect(x0, x1, GROUND, GROUND + y, name)
        flat(x0, x1, z, z + depth, GROUND + y, name)


def own_wall(s):
    """Our own building: it shades the court. Only the stone lining outside the glass is ever seen."""
    x0, x1, y0, y1 = 11.62, 13.27, 0.87, 2.2
    inner, outer = -3.2, -3.29
    s.quad((-10.5, ROOF, outer), (27.5, 0, 0), (0, 0, 20), 'out_far', (0, 0))
    for a, b, c, d in ((-10.5, x0, GROUND, ROOF), (x1, 17, GROUND, ROOF), (x0, x1, GROUND, y0), (x0, x1, y1, ROOF)):
        s.quad((b, c, outer), (a - b, 0, 0), (0, d - c, 0), 'out_granite', (0, 0))
    s.quad((x1, y0, inner - 0.01), (x0 - x1, 0, 0), (0, y1 - y0, 0), 'out_granite', (0, 0))  # no light from indoors
    depth = inner - outer
    s.quad((x0, y0, inner), (0, 0, -depth), (0, y1 - y0, 0), 'out_granite', (0, 0))
    s.quad((x1, y0, outer), (0, 0, depth), (0, y1 - y0, 0), 'out_granite', (0, 0))
    s.quad((x0, y0, inner), (x1 - x0, 0, 0), (0, -0.02, -depth), 'out_granite', (0, 0))


# ---------------- 樹 ----------------
TREES = [  # x, z, 樹冠中心高, 半徑
    (31.0, -13.5, -1.6, 2.6), (34.5, -11.0, -2.6, 2.9), (37.5, -15.5, -1.0, 3.0), (28.0, -15.8, -4.6, 2.2), (40.5, -8.0, -2.4, 3.0),
    (19.8, -16.6, -8.6, 1.7), (23.6, -16.9, -8.2, 1.9), (3.2, -20.5, -8.8, 1.8),
]


def trunks(s):
    for x, z, y, r in TREES:
        t = 0.045 * r + 0.03
        ring = [(x + t * math.cos(a), z + t * math.sin(a)) for a in np.arange(6) * -math.pi / 3]
        for (x0, z0), (x1, z1) in zip(ring, ring[1:] + ring[:1]):
            s.quad((x0, GROUND, z0), (x1 - x0, 0, z1 - z0), (0, y - GROUND, 0), 'out_trunk', (0, 0))


def trees():
    """Crowns of loose leaf cards, coloured per leaf; far too small for a lightmap."""
    rng = np.random.default_rng(4)
    sun = np.array(SUN) / np.linalg.norm(SUN)
    corners, colors = [], []
    unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
    for x, z, y, r in TREES:
        lumps = unit(rng.normal(size=(16, 3))) * rng.uniform(0.35, 0.8, (16, 1)) * r * (1, 0.8, 1)
        sizes = rng.uniform(0.34, 0.55, 16) * r
        n = int(600 * r)
        which = rng.integers(0, 16, n)
        out = unit(rng.normal(size=(n, 3)))
        at = lumps[which] + out * (sizes[which] * rng.uniform(0.75, 1.05, n))[:, None]
        lit = np.clip((unit(at) * 0.55 + out * 0.6) @ sun, 0, 1)
        depth = np.clip(np.linalg.norm(at, axis=1) / r, 0.25, 1)
        normal = unit(out + rng.normal(size=(n, 3)) * 0.7)
        a = unit(np.cross(normal, rng.normal(size=(n, 3))))
        b = np.cross(normal, a)
        size = rng.uniform(0.09, 0.17, n)[:, None]
        centre = at + (x, y, z)
        corners.append(np.stack([centre - a * size, centre - b * size * 0.6, centre + a * size, centre + b * size * 0.6], 1))
        green = np.array((0.16, 0.30, 0.05)) * (0.28 + 1.5 * lit * depth)[:, None] * rng.uniform(0.75, 1.25, (n, 1))
        green[:, 0] *= rng.uniform(0.8, 1.4, n)
        colors.append(green)
    corners, colors = np.concatenate(corners), np.concatenate(colors)
    me = bpy.data.meshes.new('outsideLeaves')
    me.from_pydata([(p[0], -p[2], p[1]) for q in corners for p in q], [], [tuple(range(i * 4, i * 4 + 4)) for i in range(len(corners))])
    attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    attr.data.foreach_set('color', np.concatenate([np.repeat(colors, 4, 0), np.ones((len(colors) * 4, 1))], 1).astype(np.float32).ravel())
    mat = bpy.data.materials.new('leaves')
    mat.use_nodes = True
    source = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    source.layer_name = 'Color'
    mat.node_tree.links.new(source.outputs['Color'], mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    me.materials.append(mat)
    obj = bpy.data.objects.new('outsideLeaves', me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ---------------- 組合 ----------------
def seen(points):
    """Could this quad be looked at through the window from anywhere in the room?"""
    if points[:, 1].min() > TOP:
        return False
    normal = np.cross(points[1] - points[0], points[3] - points[0])
    holes = np.array([(x, y, -3.2) for x in (11.6, 13.3) for y in (0.8, 1.5)])
    return bool(((holes[:, None] - points[None]) @ normal > 1e-6).any()) and points[:, 2].min() < -3.1


def build():
    """→ (seen: gets a texture and goes into the page, rest: only shades and reflects, leaves)"""
    s = Shell()
    for part in (pink_wing, green_wing, white_block, far_block, court, own_wall, trunks):
        part(s)
    return s.mesh('outside', seen), s.mesh('outsideRest', lambda p: not seen(p)), trees()


def sky(world):
    """Noon light: warm sun, bright hazy sky. Returns the lamp so it can be removed afterwards."""
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.33, 0.42, 0.52, 1)
    lamp = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    lamp.data.energy, lamp.data.angle, lamp.data.color = 5.2, math.radians(0.6), (1, 0.955, 0.9)
    lamp.rotation_euler = Vector((SUN[0], -SUN[2], SUN[1])).to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(lamp)
    return lamp


def develop_leaves(leaves):
    """The leaves carry their own shading; brought to display colours like the rest."""
    color = np.empty(len(leaves.data.vertices) * 4, np.float32)
    leaves.data.color_attributes['Color'].data.foreach_get('color', color)
    color = color.reshape(-1, 4)
    color[:, :3] = develop(color[:, :3] * 0.65)
    return color


def develop(light):
    """Scene light → display colour: exposed for the pink wall, slightly washed out by haze and glass like in the
    video, highlights rolled off instead of clipped."""
    v = np.maximum(light, 0) * 3.2 * 0.94 + np.array((0.045, 0.05, 0.055))
    knee = 0.62
    return np.where(v <= knee, v, 1 - (1 - knee) * np.exp(-(v - knee) / (1 - knee)))
