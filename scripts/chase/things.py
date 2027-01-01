"""The blue-and-white flip-flop, the scraps of food and the plug of the network cable. Run by models.mjs.

blender -b --factory-startup --python-exit-code 1 -P scripts/chase/things.py -- <out.glb>

Modelled in millimetres, front = +X, left = +Y, up = +Z, standing on z = 0; metres in the file. All colour is vertex
colour with each model's own ambient occlusion multiplied in, because the game has no lights and no shadows.
"""
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
sys.path.append(str(Path(__file__).resolve().parents[1] / 'office'))
from models import Model, pillow, section, smooth_path  # noqa: E402

MATERIALS = {  # roughness, clear coat, opacity; the see-through one and the thin wrapper show both sides
    'rubber': (0.55, 0, 1),
    'crumb': (0.85, 0, 1),
    'glaze': (0.24, 0, 1),
    'foil': (0.2, 0, 1),
    'plastic': (0.42, 0, 1),
    'metal': (0.28, 0, 1),
    'clear': (0.08, 0, 0.34),
}
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


# ---------------- tools ----------------
def rgb(code):
    """'#rrggbb' as linear light."""
    channels = [int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return Vector([c / 12.92 if c < 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels])


def mix(a, b, t):
    return a + (b - a) * min(1, max(0, t))


def ramp(a, b, x):
    """0 at a, 1 at b, smooth in between; a may lie above b."""
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def curve(*points):
    """Smooth function through (x, y) points without overshoot, constant outside."""
    points = sorted(points)
    xs, ys = zip(*points)
    rise = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(len(xs) - 1)]
    slope = [rise[0], *(2 * a * b / (a + b) if a * b > 0 else 0 for a, b in zip(rise, rise[1:])), rise[-1]]

    def f(x):
        if x <= xs[0] or x >= xs[-1]:
            return ys[0] if x <= xs[0] else ys[-1]
        i = next(k for k in range(len(xs)) if xs[k + 1] >= x)
        h = xs[i + 1] - xs[i]
        t = (x - xs[i]) / h
        return ((1 + 2 * t) * ys[i] + t * h * slope[i]) * (1 - t) ** 2 + ((3 - 2 * t) * ys[i + 1] - (1 - t) * h * slope[i + 1]) * t * t
    return f


class Part(Model):
    """Model with vertex colours: paint() colours everything added since the last call. Edges above `sharp` degrees stay hard."""

    def __init__(self, name, sharp=62):
        super().__init__(name)
        self.sharp = sharp
        self.color = self.bm.loops.layers.float_color.new('Color')
        self.painted = 0

    def paint(self, ink):
        self.bm.faces.ensure_lookup_table()
        for f in self.bm.faces[self.painted:]:
            for loop in f.loops:
                loop[self.color] = (*(ink(loop.vert, f) if callable(ink) else ink), 1)
        self.painted = len(self.bm.faces)

    def ball(self, material, center, size, ink, turn=Matrix(), n=14):
        pillow(self, material, size, 1, 1, n, n // 2 + 1, matrix=Matrix.Translation(center) @ turn)
        self.paint(ink)

    def limb(self, material, points, profile, ink, side=Z, n=8):
        """Bar along a smooth path; profile = [(place 0..1, width along side, thickness)]."""
        path = smooth_path(points, 12)

        def at(t):
            k = min(1, max(0, t)) * (len(path) - 1)
            i = min(int(k), len(path) - 2)
            return path[i].lerp(path[i + 1], k - i)
        rings = []
        for t, w, h in profile:
            d = (at(t + 0.02) - at(t - 0.02)).normalized()
            s = (side - d * side.dot(d)).normalized()
            rings.append(section(at(t), s, d.cross(s), w, h, 1, n))
        self.grid(rings, material)
        self.paint(ink)

    def spine(self, material, root, tip, r, ink):
        d = (tip - root).normalized()
        s = d.orthogonal().normalized()
        foot = [self.bm.verts.new(p) for p in section(root, s, d.cross(s), 2 * r, 2 * r, 1, 4)]
        point = self.bm.verts.new(tip)
        for i in range(4):
            self.face((foot[i], foot[(i + 1) % 4], point), material, True)
        self.paint(ink)

    def finish(self):
        """Everything here is wound consistently, so only closed shells may have to be turned; recalculating guesses wrong on open strips."""
        self.turn_outwards()
        for e in self.bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(self.sharp):
                e.smooth = False
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, mesh)
        obj['slots'] = self.slots
        return obj


def sculpt(raw, voxel, triangles, move=None, soften=0):
    """Fuse a rough Part into one even skin, shift it along its normals by move(point, normal), thin it out."""
    def apply(o, *modifiers):
        bpy.context.collection.objects.link(o)
        for kind, settings in modifiers:
            mod = o.modifiers.new(kind, kind)
            for k, v in settings.items():
                setattr(mod, k, v)
        mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o)
        return mesh
    mesh = apply(raw.finish(), ('REMESH', {'mode': 'VOXEL', 'voxel_size': voxel}), ('SMOOTH', {'factor': 0.5, 'iterations': soften}))
    if move:
        normals = [v.normal.copy() for v in mesh.vertices]
        for v, n in zip(mesh.vertices, normals):
            v.co += n * move(v.co, n)
    return apply(bpy.data.objects.new('sculpt', mesh), ('DECIMATE', {'ratio': triangles / (2 * len(mesh.polygons))}),
                 ('SMOOTH', {'factor': 0.4, 'iterations': soften // 3}))


# ---------------- flip-flop ----------------
BLUE, WHITE = rgb('#2456ad'), rgb('#e9e8e1')
# Right foot seen from above, toe to +X, the big toe's side is +Y
SOLE = [(140, 13), (131, 36), (108, 48), (75, 49), (35, 42), (-10, 35), (-60, 34), (-106, 35), (-131, 24), (-140, 0),
        (-131, -24), (-106, -36), (-60, -38), (-10, -42), (35, -48), (75, -51), (106, -44), (129, -20)]
PLUGS = [Vector((95, 11, 0)), Vector((-20, 22, 0)), Vector((-20, -28, 0))]


def bed(x):
    """Thickness of the sole, more under the heel."""
    return 17 - 0.018 * x


def outline(points, count):
    """Closed smooth outline, counter-clockwise, its points denser in tight bends, and its outward normals."""
    line = smooth_path([points[-1], *points, points[0], points[1]], 24)[24:-24]
    line = [Vector((p[0], p[1], 0)) for p in line]
    along = [0]
    for a, b in zip(line, line[1:]):
        bend = (b - a).angle(a - line[max(0, len(along) - 2)], 0) if len(along) > 1 else 0
        along.append(along[-1] + (b - a).length + 50 * bend)
    out, k = [], 0
    for i in range(count):
        d = along[-1] * i / count
        while along[k + 1] < d:
            k += 1
        out.append(line[k].lerp(line[k + 1], (d - along[k]) / (along[k + 1] - along[k])))
    return out, [(out[(i + 1) % count] - out[i - 1]).normalized().cross(Z) for i in range(count)]


def inside(ring, p):
    """Distance from p to the outline, positive inside."""
    near, odd = 1e9, False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        t = min(1, max(0, (p - a).dot(b - a) / (b - a).length_squared))
        near = min(near, (a + (b - a) * t - p).length)
        if (a.y > p.y) != (b.y > p.y) and p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y):
            odd = not odd
    return near if odd else -near


def rib(m, line, profile, ink):
    """Raised line in the sole: profile = [(across, z)] swept along the points, open where it meets the sole."""
    rings = []
    for i, p in enumerate(line):
        d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        rings.append([p + d.cross(Z) * across + Z * z for across, z in profile])
    grid = m.grid(rings, 'rubber', close_u=False)
    m.face(grid[0][::-1], 'rubber')
    m.face(grid[-1], 'rubber')
    m.paint(ink)


def slipper():
    m = Part('slipper', 75)
    ring, out = outline(SOLE, 94)
    seam = -5  # the white layer starts here, below the top
    profile = [(9.5, 0, 3), (7.2, 0, 3), (6.7, 0, 0.5), (6.1, 0, 0), (2.4, 0, 0), (0.9, 0, 0.7), (0.1, 0, 2.4), (0, 1, seam - 0.8), (0.8, 1, seam - 0.2),
               (0.8, 1, seam + 0.2), (0, 1, seam + 0.8), (0, 1, -2), (0.5, 1, -0.7), (1.7, 1, 0), (4, 1, 0), (4.7, 1, -0.5), (7.2, 1, -0.5)]
    grid = m.grid([[p - o * inset + Z * (share * bed(p.x) + z) for p, o in zip(ring, out)] for inset, share, z in profile], 'rubber')
    level = {v: i for i, r in enumerate(grid) for v in r}
    grime = lambda p: 1 - 0.1 * max(0, noise.noise(p * 0.05)) - 0.05 * noise.noise(p * 0.21)
    m.paint(lambda v, f: (WHITE if min(level[w] for w in f.verts) >= 9 else BLUE) * (0.6 if max(level[w] for w in f.verts) < 2 else 1) * grime(v.co))
    # wavy ridges under the foot, a little grey where heel and ball have stood
    worn = lambda p: 1 - 0.2 * (ramp(34, 12, (p.xy - Vector((-92, -1))).length) + ramp(42, 16, (p.xy - Vector((66, -4))).length)) * (0.75 + 0.5 * noise.noise(p * 0.09))
    for i in range(50):
        x, run = -127 + 5.2 * i, []
        for k in range(28):
            y = -60 + 4.5 * k
            p = Vector((x + 1.6 * math.sin(y * 0.24), y, 0))
            if inside(ring, p) > 7 and all((p - c).length > 12 for c in PLUGS):
                run.append(p + Z * (bed(p.x) - 0.9))
            elif run:
                if len(run) > 3:
                    run[0].z = run[-1].z = run[0].z - 1.3  # the ends dive into the sole
                    m.grid([[p - X * 1.6, p + Z * 1.25, p + X * 1.6] for p in run], 'rubber', close_u=False)
                    m.paint(lambda v, f: WHITE * worn(v.co))
                run = []
    # tread: zigzag bars that leave room for the plugs of the strap
    for i in range(25):
        x, run = -132 + 11 * i, []
        for y in range(-56, 58):
            p = Vector((x + 3.2 * (1 - abs((y / 8) % 2 - 1) * 2), y, 0))
            free = inside(ring, p) > 10 and all((p - c).length > 12 for c in PLUGS)
            if free:
                run.append(p)
            elif run:
                if len(run) > 10:
                    rib(m, [p for p in run if p.y % 8 == 0 or p in (run[0], run[-1])], [(2.6, 3.2), (2.1, 0.5), (1.6, 0), (-1.6, 0), (-2.1, 0.5), (-2.6, 3.2)], lambda v, f: BLUE * grime(v.co))
                run = []
    for c in PLUGS:
        for rings, cap in (([(7, 3.2), (7, 0.7), (7.5, 0.2), (8.8, 0.2), (9.3, 0.7), (9.3, 3.2)], False), ([(0.5, 1), (5.1, 1), (5.6, 1.5), (5.6, 3.2)], 'start')):
            m.grid([[c + Vector((r * math.cos(k * math.pi / 10), r * math.sin(k * math.pi / 10), z)) for k in range(20)] for r, z in rings], 'rubber', cap=cap)
            m.paint(BLUE)
    strap(m)
    o = m.finish()
    occlude(o, [o], reach=26, strength=0.8)
    place(o)


def strap(m):
    """V of two bands that grow out of the toe post, moulded into one piece."""
    raw = Part('strap')
    for path, side in (([(95, 11, 13), (94.5, 11, 24), (90, 12.5, 36), (76, 21, 47), (52, 33, 53), (24, 39.5, 47.5), (-2, 35.5, 33), (-17, 26, 21), (-20, 22, 13)], 1),
                       ([(95, 11, 13), (94.5, 11, 24), (90, 9, 36), (76, 0, 47), (52, -16, 54), (24, -33, 50), (-2, -40, 34.5), (-17, -32.5, 21), (-20, -28, 13)], -1)):
        line = smooth_path(path, 8)
        rings = []
        for i, p in enumerate(line):
            t = i / (len(line) - 1)
            d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
            away = Vector((0.35 + 1.6 * ramp(60, 95, p.x), p.y - 4 * side, p.z - 18)).normalized()
            away = (away - d * away.dot(d)).normalized()
            w = curve((0, 10), (0.16, 10), (0.3, 15), (0.55, 20), (0.82, 17), (1, 15))(t)
            h = curve((0, 9), (0.14, 8.5), (0.3, 6.5), (0.5, 5.6), (0.85, 6), (1, 9))(t)
            rings.append(section(p, d.cross(away), away, w, h, 0.72, 20))
        raw.grid(rings, 'rubber')
    for c, r in zip(PLUGS, (9.5, 10, 10)):  # the collars where it enters the sole
        z = bed(c.x)
        raw.grid([[c + Vector((q * r * math.cos(k * math.pi / 16), q * r * math.sin(k * math.pi / 16), z + h)) for k in range(32)] for q, h in ((0.9, -5), (1, -3), (1, 0.6), (0.9, 2), (0.62, 3.4), (0.5, 6))], 'rubber')
    m.mesh(sculpt(raw, 1.1, 2800, soften=10), 'rubber')
    m.paint(BLUE)


# ---------------- food ----------------
def rough(p, scale, seed=0.0):
    return noise.noise(p * scale + Vector((seed, seed * 1.7, -seed)))


def pores(p, size, seed=0.0):
    """1 in the middle of scattered pits, 0 between them."""
    return ramp(0.48, 0.12, noise.voronoi(p / size + Vector((seed, 0, 0)))[0][0])


def food_cookie():
    raw, n, r0 = Part('raw'), 90, 23
    bites = [(Vector((21, 12.5)), 6.6), (Vector((23.8, 4)), 6.6), (Vector((16, 20)), 5.8)]

    def reach(a, k):
        """Radius at angle a; the bites cut the cookie, not its flat rings."""
        u = Vector((math.cos(a), math.sin(a)))
        r = r0 * (1 + 0.035 * noise.noise(Vector((u.x * 1.6, u.y * 1.6, 3)))) * k
        for c, q in bites:
            b = u.dot(c)
            inner = b * b - c.length_squared + q * q
            if b > 0 and inner > 0:
                r = min(r, b - math.sqrt(inner))
        return Vector((*(u * r), 0))
    raw.grid([[reach(2 * math.pi * i / n, k) + Z * z for i in range(n)] for k, z in
              ((0.05, 0), (0.93, 0), (0.985, 1), (1, 2.8), (0.985, 4.8), (0.945, 6.4), (0.87, 7.5), (0.75, 8.3), (0.5, 8.9), (0.05, 9.1))], 'crumb')
    gnawed = lambda p: max(ramp(q + 1.3, q + 0.5, (p.xy - c).length) for c, q in bites) * ramp(8.3, 7.4, p.z)

    def crack(p):
        near = noise.voronoi(Vector((p.x, p.y, 0)) / 8.5 + Vector((3, 1, 0)))[0]
        return ramp(0.16, 0.03, near[1] - near[0]) * ramp(-0.15, 0.2, rough(p, 0.09, 2)) * ramp(5.5, 7, p.z)
    move = lambda p, d: 0 if p.z < 0.3 else 0.45 * rough(p, 0.22) + 0.25 * rough(p, 0.6) - 0.75 * crack(p) - 1.1 * gnawed(p) * pores(p, 2.8)
    m = Part('food_cookie')
    m.mesh(sculpt(raw, 0.8, 1900, move), 'crumb')

    def ink(v, f):
        p = v.co
        base = mix(rgb('#d6a05a'), rgb('#a8672c'), ramp(0.55, 1, p.xy.length / r0) * 0.75 + 0.5 * rough(p, 0.3) + 0.5 * crack(p))
        return mix(base, rgb('#efcf96'), gnawed(p) * (1 - 0.4 * pores(p, 2.8)))
    m.paint(ink)
    rnd = random.Random(4)
    chips = []
    while len(chips) < 11:
        a, r = rnd.uniform(0, 2 * math.pi), r0 * 0.83 * math.sqrt(rnd.random())
        p = Vector((r * math.cos(a), r * math.sin(a), 8.3 - 1.2 * (r / r0) ** 4))
        if all((p - q).length > 8 for q in chips) and all((p.xy - c).length > q + 2.2 for c, q in bites):
            chips.append(p)
    for p in (*chips, Vector((17.2, 5.2, 4.6)), Vector((12.9, 14.2, 5.0))):
        q = rnd.uniform(4.6, 6)
        m.ball('glaze', p, (q, q * rnd.uniform(0.75, 0.95), q * 0.66), rgb('#3a1a0c'), Matrix.Rotation(rnd.uniform(0, 3), 4, 'Z') @ Matrix.Rotation(rnd.uniform(-0.25, 0.25), 4, 'X'), 8)
    return m


def food_bread():
    """Torn-off corner of a slice of toast bread."""
    raw = Part('raw')
    torn = [(-20, 15), (-17, 9), (-11, 7.5), (-9, 1), (-2, -2), (0, -9), (8, -11), (10, -18), (17, -20)]
    crust = [(18.5, -10), (19, 0), (18.2, 9), (14.5, 15.5), (7, 18.2), (-4, 18.5), (-13, 18)]
    ring, out = outline([*torn, *crust], 80)
    raw.grid([[p - o * inset + Z * z for p, o in zip(ring, out)] for inset, z in ((1.5, 0), (0.4, 0.4), (0, 1.5), (-0.3, 6.5), (0, 11.5), (0.4, 12.6), (1.5, 13))], 'crumb')
    line = smooth_path([(*c, 0) for c in crust], 8)
    baked = lambda p: ramp(2.6, 1.3, min((Vector((p.x, p.y, 0)) - c).length for c in line))
    pit = lambda p: max(pores(p, 4.4, 1), 0.8 * pores(p, 2.6))
    move = lambda p, d: 0 if p.z < 0.3 else (1 - baked(p)) * (0.6 * rough(p, 0.16) - 1.3 * pit(p)) + 0.2 * rough(p, 0.2)
    m = Part('food_bread')
    m.mesh(sculpt(raw, 0.9, 2300, move), 'crumb')
    m.paint(lambda v, f: mix(mix(rgb('#f6e8c8'), rgb('#dbb27a'), 0.7 * pit(v.co)), mix(rgb('#a86026'), rgb('#713812'), 0.5 + rough(v.co, 0.15)), baked(v.co)))
    return m


def food_chip():
    """Potato chip: a saddle with blisters and browned edges."""
    raw, n = Part('raw'), 60

    def sheet(k, a, up):
        k *= 1 + 0.05 * noise.noise(Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, 8)))
        x, y = 27 * k * math.cos(a), 20 * k * math.sin(a)
        return Vector((x, y, 0.0125 * x * x - 0.016 * y * y + 0.9 * math.sin(x * 0.2 + y * 0.12) + 1.5 * k * k * math.sin(3 * a + 1) + up))
    steps = (0.03, 0.25, 0.5, 0.75, 0.93, 1)
    raw.grid([[sheet(k, 2 * math.pi * i / n, up) for i in range(n)] for ks, up in ((steps, 0.6), (steps[::-1], -0.6)) for k in ks], 'crumb')
    blister = lambda p: ramp(0.55, 0.1, noise.voronoi(Vector((p.x, p.y, 0)) / 7.5)[0][0]) * ramp(-0.1, 0.3, rough(Vector((p.x, p.y, 0)), 0.1, 6))
    m = Part('food_chip')
    m.mesh(sculpt(raw, 0.5, 2000, lambda p, d: (0.9 * blister(p) + 0.5 * rough(Vector((p.x, p.y, 0)), 0.2)) * ramp(0.2, 0.6, abs(d.z)) * math.copysign(1, d.z)), 'crumb')

    def ink(v, f):
        p = Vector((v.co.x, v.co.y, 0))
        burnt = ramp(0.72, 1.05, Vector((p.x / 27, p.y / 20)).length + 0.35 * rough(p, 0.11, 4)) * 0.8 + 0.4 * blister(p)
        return mix(mix(rgb('#f4ca5a'), rgb('#e3a636'), 0.5 + 1.2 * rough(p, 0.16)), rgb('#9a5418'), burnt)
    m.paint(ink)
    return m


def food_candy():
    """Boiled sweet in a striped wrapper with twisted ends."""
    m = Part('food_candy')
    n = 32
    radius = curve((0, 8.8), (5, 8.5), (9, 7.0), (11.5, 4.2), (13, 2.3), (14.5, 2.0), (16.5, 3.9), (20, 7.4), (24.5, 10.6))
    pleat = curve((9, 0), (13, 0.13), (16, 0.16), (24.5, 0.2))
    xs = [-24.5, -22.5, -20, -17.5, -15.5, -14.2, -13, -11.8, -10.2, -8, -5, -1.7]
    xs += [-x for x in xs[::-1]]

    def point(x, i):
        a = 2 * math.pi * i / n
        end = abs(x)
        turn = a + 0.045 * x + math.copysign(0.5 * ramp(10, 15, end), x)
        r = radius(end) * (1 + pleat(end) * math.sin(8 * a) + 0.35 * pleat(end) * math.sin(4 * a + x))
        flat = mix(1, 0.72, ramp(14, 20, end))
        return Vector((x + 1.3 * ramp(18, 24, end) * math.sin(5 * a) * math.copysign(1, x), r * math.cos(turn) * mix(1, 1.12, 1 - flat), r * math.sin(turn) * flat))
    rings = [[point(x, i) for i in range(n)] for x in xs]
    grid = m.grid(rings, 'foil', cap=False)
    column = {v: j for ring in grid for j, v in enumerate(ring)}

    def stripe(v, f):
        js = sorted(column[w] for w in f.verts)
        j = js[0] if js[-1] - js[0] < 2 else n - 1
        return rgb('#d3202c') if j % 8 < 4 else rgb('#f6efe2')
    m.paint(stripe)
    low = -8.7
    for v in m.bm.verts:
        v.co.z = max(v.co.z, low)
    return m


def food_puff():
    """Corn puff: a pale yellow curl full of air."""
    raw, n, rows = Part('raw'), 24, 26
    rings = []
    for i in range(rows):
        t = i / (rows - 1)
        a = mix(-1.3, 1.3, t)
        r = 6.9 * max(0.05, math.sqrt(1 - abs(2 * t - 1) ** 4)) * (1 - 0.1 * math.sin(7 * t + 1))
        side = Vector((math.sin(a), math.cos(a), 0))
        rings.append([side * 14.5 + (side * math.cos(b) + Z * math.sin(b)) * r for b in [2 * math.pi * j / n for j in range(n)]])
    raw.grid(rings, 'crumb')
    hole = lambda p: max(pores(p, 3.3, 3), 0.7 * pores(p, 2.2, 5))
    m = Part('food_puff')
    m.mesh(sculpt(raw, 0.7, 2000, lambda p, d: 1.3 * rough(p, 0.13) + 0.5 * rough(p, 0.4) - 0.95 * hole(p)), 'crumb')
    m.paint(lambda v, f: mix(mix(rgb('#fbe59a'), rgb('#f0c862'), 0.5 + 1.3 * rough(v.co, 0.2, 7)), rgb('#c8893a'), 0.6 * hole(v.co)))
    return m


def food_donut():
    """Bitten-off half of a small iced doughnut."""
    m = Part('food_donut')
    ring_r, start, stop = 16.5, -0.25, math.pi + 0.3
    spot = lambda a, b, r: Vector(((ring_r + r * math.cos(b)) * math.cos(a), (ring_r + r * math.cos(b)) * math.sin(a), 0.86 * r * math.sin(b)))
    n, rows = 20, 24
    plump = lambda a, b: 8.8 + 0.3 * rough(spot(a, b, 9), 0.13)
    rings = []
    for k in (0.05, 0.4, 0.75, 0.95):
        rings.append([spot(start - 0.03 * (k < 0.9) + 0.05 * rough(spot(start, 2 * math.pi * j / n, 9 * k), 0.35), 2 * math.pi * j / n, k * 8.8) for j in range(n)])
    for i in range(rows):
        a = mix(start + 0.03, stop - 0.03, i / (rows - 1))
        rings.append([spot(a, 2 * math.pi * j / n, plump(a, 2 * math.pi * j / n)) for j in range(n)])
    for k in (0.95, 0.75, 0.4, 0.05):
        rings.append([spot(stop + 0.03 * (k < 0.9) + 0.05 * rough(spot(stop, 2 * math.pi * j / n, 9 * k), 0.35, 3), 2 * math.pi * j / n, k * 8.8) for j in range(n)])
    grid = m.grid(rings, 'crumb')
    end = {v: min(i, len(rings) - 1 - i) for i, ring in enumerate(grid) for v in ring}
    m.paint(lambda v, f: mix(mix(rgb('#d08f45'), rgb('#b06a2a'), 0.5 + rough(v.co, 0.2)) if abs(v.co.z) > 2 else rgb('#e3b56f'), rgb('#f4dcaa'), ramp(4.5, 3, end[v])))
    # icing, its lower edge runs down in waves
    icing = lambda a, b: spot(a, b, plump(a, b) + 0.95)
    rows, rings = 32, []
    for i in range(rows):
        a = mix(start + 0.045, stop - 0.045, i / (rows - 1))
        lo = 0.12 + 0.2 * math.sin(6.3 * a) + 0.12 * math.sin(11 * a + 1)
        hi = math.pi - 0.1 - 0.17 * math.sin(4 * a + 2) - 0.1 * math.sin(7 * a)
        row = [icing(a, mix(lo, hi, (1 - math.cos(math.pi * (0.06 + 0.88 * j / 9))) / 2)) for j in range(10)]
        low_edge, high_edge = spot(a, lo - 0.03, 9.3), spot(a, hi + 0.03, 9.3)
        rings.append([spot(a, lo + 0.1, 8.1), low_edge, *row, high_edge, spot(a, hi - 0.1, 8.1)])
    sunk = lambda ring: [p.lerp(Vector((p.x, p.y, 0)).normalized() * ring_r, 0.2) for p in ring]  # closes the cut ends
    m.grid([sunk(rings[0]), *rings, sunk(rings[-1])], 'glaze')
    m.paint(rgb('#ec7fa6'))
    rnd = random.Random(8)
    colors = [rgb(c) for c in ('#f6f1e4', '#f2c230', '#3f9ed8', '#5cb85a', '#e2453c')]
    placed = []
    while len(placed) < 30:
        a, b = rnd.uniform(start + 0.15, stop - 0.15), rnd.uniform(0.55, math.pi - 0.55)
        p = icing(a, b)
        if any((p - q).length < 4 for q in placed):
            continue
        placed.append(p)
        up = (p - spot(a, 0, 0)).normalized()
        d = up.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))).normalized()
        c = p + up * 0.3
        m.limb('glaze', [c - d * 1.7, c, c + d * 1.7], [(0, 0.5, 0.5), (0.08, 1.15, 1.15), (0.92, 1.15, 1.15), (1, 0.5, 0.5)], colors[len(placed) % 5], side=up, n=5)
    return m


def food_sugar():
    """Sugar cube with a few loose grains."""
    m = Part('food_sugar', 14)
    cube = bmesh.new()
    bmesh.ops.create_cube(cube, size=16)
    bmesh.ops.subdivide_edges(cube, edges=cube.edges[:], cuts=9, use_grid_fill=True)
    rnd = random.Random(2)
    for v in cube.verts:
        core = Vector([max(-6.4, min(6.4, c)) for c in v.co])
        v.co = core + (v.co - core).normalized() * 1.6 + Vector([rnd.uniform(-0.5, 0.5) for _ in range(3)])
    mesh = bpy.data.meshes.new('cube')
    cube.to_mesh(mesh)
    m.mesh(mesh, 'glaze', Matrix.Rotation(0.35, 4, 'Z'))
    for _ in range(14):
        a, r, q = rnd.uniform(0, 6.28), rnd.uniform(11, 15), rnd.uniform(0.7, 1.2)
        m.block('glaze', (q, q, q * 0.8), (r * math.cos(a), r * math.sin(a), -7.95 + q * 0.4), 0, turn=a * 3)
    m.paint(lambda v, f: rgb('#fbfaf6') * (0.8 + 0.2 * noise.cell(v.co * 2.3)))
    return m


def food_apple():
    """Gnawed apple core lying on its side."""
    m = Part('food_apple')
    n = 40
    # along the core: (x, radius, 1 = skin)
    skin = [(-21.5, 2, 1), (-23.5, 5, 1), (-24.6, 9, 1), (-23.6, 13, 1), (-20.6, 16, 1), (-17, 17.6, 1)]
    flesh = [(-16.4, 17.2, 0), (-14.6, 14.6, 0), (-12, 11.8, 0), (-8.5, 9.8, 0), (-4.5, 8.7, 0), (0, 8.3, 0), (4.5, 8.9, 0), (8.5, 10.3, 0), (12, 12.6, 0), (14.6, 15.8, 0), (16.2, 18.8, 0)]
    crown = [(16.8, 19.4, 1), (20, 18.9, 1), (23.2, 16.6, 1), (25, 13, 1), (25, 9, 1), (23.2, 5.6, 1), (20, 3, 1), (18, 1, 1)]
    shape = skin + flesh + crown
    rings = []
    for x, r, kind in shape:
        row = []
        for j in range(n):
            a = 2 * math.pi * j / n
            tooth = abs(math.sin(2.5 * a + 0.09 * x + 0.6)) ** 0.7
            edge = (1.3 * math.sin(3 * a + 1) + 0.7 * math.sin(5 * a)) * ramp(6, 15, abs(x)) * ramp(21, 17, abs(x))
            q = r * (1 + 0.03 * math.cos(5 * a)) if kind else r - 2.2 * (1 - tooth) * ramp(17, 11, abs(x)) + 0.5 * math.sin(7 * a + x)
            row.append(Vector((x + edge, q * math.cos(a), q * math.sin(a))))
        rings.append(row)
    grid = m.grid(rings, 'glaze')
    kind = {v: (shape[i][2], i) for i, ring in enumerate(grid) for v in ring}

    def ink(v, f):
        if min(kind[w][0] for w in f.verts):
            a = math.atan2(v.co.z, v.co.y)
            red = mix(rgb('#a5121c'), rgb('#d8662e'), 0.25 + 0.8 * noise.noise(Vector((a * 4, v.co.x * 0.05, 1))))
            return mix(red, rgb('#a9a03e'), ramp(9, 3, v.co.yz.length))
        return mix(rgb('#f2e0a8'), rgb('#c98f48'), 0.25 + 0.5 * ramp(11, 7, v.co.yz.length) + 0.6 * rough(v.co, 0.2))
    m.paint(ink)
    m.limb('crumb', [(17, 0, 0), (24, 0.5, 0.4), (30, 2.2, 1.6), (34.5, 4.8, 3)], [(0, 1.8, 1.8), (0.7, 1.7, 1.6), (0.93, 2.3, 2.1), (1, 1.2, 1.0)], rgb('#5a3a1c'), n=7)
    for x, a in ((-2.5, 1.1), (3.5, 1.9), (0.5, 4.0)):  # pips laid bare
        d = Vector((0, math.cos(a), math.sin(a)))
        m.limb('glaze', [d * 7.2 + X * (x - 3.4), d * 8.2 + X * x, d * 7.4 + X * (x + 3.6)], [(0, 0.4, 0.3), (0.2, 2.4, 1.5), (0.45, 3.2, 2.1), (0.75, 2, 1.4), (1, 0.3, 0.3)], rgb('#3b1c0d'), side=X.cross(d), n=8)
    m.ball('crumb', (-20.6, 0, 0), (3, 5, 5), rgb('#4a3018'), n=8)
    bmesh.ops.transform(m.bm, verts=m.bm.verts[:], matrix=Matrix.Rotation(0.04, 4, 'Y') @ Matrix.Rotation(0.5, 4, 'X') @ Matrix.Scale(0.84, 4))
    return m


FOODS = (food_cookie, food_bread, food_chip, food_candy, food_puff, food_donut, food_sugar, food_apple)


def scrap(m):
    """Centre a piece of food over the origin and put it on the floor."""
    corners = [Vector([pick(v.co[k] for v in m.bm.verts) for k in range(3)]) for pick in (min, max)]
    o = m.finish()
    o.data.transform(Matrix.Translation(Vector((-(corners[0].x + corners[1].x) / 2, -(corners[0].y + corners[1].y) / 2, -corners[0].z))))
    occlude(o, [o], reach=9, strength=0.8, floor=True)
    place(o)


# ---------------- plug ----------------
def plug():
    """RJ45 plug; the cable comes in at the origin, the contacts point to +X."""
    m = Part('plug')
    m.block('clear', (5.2, 3.3, 2.3), (3.4, 0, 0), 0.18)
    m.paint((1, 1, 1))
    m.block('clear', (3.6, 0.9, 0.28), (3.4, 0, -1.75), 0.08, matrix=Matrix.Translation((3.4, 0, -1.6)) @ Matrix.Rotation(0.22, 4, 'Y') @ Matrix.Translation((-3.4, 0, 1.6)))
    m.paint((1, 1, 1))
    for i in range(8):
        y = -1.19 + 0.34 * i
        m.block('metal', (1.5, 0.17, 0.5), (5.2, y, 0.98), 0)
        m.paint(rgb('#f0b23c'))
        m.limb('plastic', [(1.6, y * 0.35, 0.05), (2.6, y * 0.9, 0.2), (4.6, y, 0.6)], [(0, 0.24, 0.24), (1, 0.24, 0.24)], rgb(('#f2dcc0', '#e8761c', '#dfeedd', '#1f6fd6', '#dce6f5', '#2a9a43', '#eedfd2', '#7a4320')[i]), n=5)
    m.limb('plastic', [(0, 0, 0), (1, 0, 0), (2, 0, 0)], [(0, 1.5, 1.5), (0.94, 1.5, 1.5), (1, 1.1, 1.1)], rgb('#1668dd'), n=12)
    place(m.finish())


# ---------------- finishing ----------------
RAYS = []
for _i in range(40):  # cosine-weighted directions around +Z
    _r, _a = math.sqrt((_i + 0.5) / 40), _i * 2.39996
    RAYS.append(Vector((_r * math.cos(_a), _r * math.sin(_a), math.sqrt(1 - _r * _r))))


def occlude(obj, others, reach, strength, floor=False):
    """Darken the vertex colours where other surfaces are near."""
    verts, faces = [], []
    for o in others:
        faces += [[i + len(verts) for i in p.vertices] for p in o.data.polygons]
        verts += [v.co for v in o.data.vertices]
    tree = BVHTree.FromPolygons(verts, faces)
    light = []
    for v in obj.data.vertices:
        turn = Z.rotation_difference(v.normal)
        start, dark = v.co + v.normal * 0.06, 0
        for ray in RAYS:
            d = turn @ ray
            far = tree.ray_cast(start, d, reach)[3]
            if floor and d.z < 0:
                far = min(far if far is not None else reach, start.z / -d.z)
            if far is not None and far < reach:
                dark += 1 - far / reach
        light.append(1 - strength * dark / len(RAYS))
    colors = obj.data.color_attributes['Color'].data
    for face in obj.data.polygons:
        shades = [light[i] for i in face.vertices]
        if len(shades) > 20:  # a cap would smear the shade of its rim along thin triangles
            shades = [sum(shades) / len(shades)] * len(shades)
        for i, k in zip(face.loop_indices, shades):
            colors[i].color = (*(x * k for x in colors[i].color[:3]), 1)


def place(obj, pivot=Vector()):
    """Millimetres to metres, origin at the pivot, materials by slot name."""
    obj.data.transform(Matrix.Scale(0.001, 4) @ Matrix.Translation(-pivot))
    obj.location = pivot * 0.001
    for name in obj['slots']:
        obj.data.materials.append(material(name))
    del obj['slots']
    bpy.context.collection.objects.link(obj)


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    rough, coat, alpha = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = name != 'foil'
    tree = mat.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Coat Weight'].default_value = coat
    if coat:  # any other value than the default makes the exporter add the extension
        bsdf.inputs['Coat Roughness'].default_value = 0.12
    bsdf.inputs['Alpha'].default_value = alpha
    color = tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'Color'
    tree.links.new(color.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def main():
    out = sys.argv[sys.argv.index('--') + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    slipper()
    plug()
    for build in FOODS:
        scrap(build())
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_texcoords=False, export_apply=False,
                              export_vertex_color='MATERIAL', export_animations=False, export_skins=False, export_morph=False)
    print('triangles', sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons))


main()
