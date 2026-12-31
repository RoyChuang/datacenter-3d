"""Soft and curved office objects, modelled in Blender (chairs, bags, clothes).

Local frame: front = +X, up = +Z, metres, standing on z = 0.
Material slots: 'tint' takes the colour of each placement; the others keep their own colour.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

BLACK = (0.032, 0.032, 0.034)
MATERIALS = {
    'tint': (0.5, 0.5, 0.5),
    'leather': BLACK,
    'plastic': (0.03, 0.03, 0.033),
    'dark': (0.038, 0.039, 0.043),
    'chrome': (0.45, 0.46, 0.47),
    'weave': (0.034, 0.034, 0.037),
    'inside': (0.03, 0.028, 0.026),
    'coffee': (0.05, 0.025, 0.012),
    'blade': (0.56, 0.66, 0.66),
    'pic': (0.05, 0.16, 0.5),
    'white': (0.78, 0.78, 0.77),
    'grey': (0.3, 0.31, 0.32),
    'mint': (0.27, 0.74, 0.55),
    'bun': (0.6, 0.36, 0.15),
    'film': (0.8, 0.8, 0.8),  # see-through plastic, coloured by each placement
    # printed at runtime; the colours here only matter for the light they bounce
    'snack': (0.4, 0.62, 0.3),
    'pouch': (0.5, 0.5, 0.5),
}


class Model:
    """Collects parts into one bmesh; every part gets a material by name."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        # How a face gets its place in the lightmap (see bake.py). 0: automatic. 1: too thin, borrows the light of the
        # face marked -1. 2: wrinkled skin, laid out whole along its rings; automatic would cut it into specks.
        self.strip = self.bm.loops.layers.uv.new('Strip')
        self.probe = self.bm.faces.layers.int.new('probe')
        self.mark = 0
        self.slots = []

    def slot(self, material):
        if material not in self.slots:
            self.slots.append(material)
        return self.slots.index(material)

    def face(self, verts, material, smooth=False):
        f = self.bm.faces.new(verts)
        f.material_index, f.smooth, f[self.probe] = self.slot(material), smooth, self.mark
        return f

    def block(self, material, size, center=(0, 0, 0), r=0.002, seg=2, matrix=Matrix(), turn=0.0):
        """Box with bevelled edges (r = 0: plain), turned about the vertical axis through its centre."""
        part = bmesh.new()
        bmesh.ops.create_cube(part, size=1)
        bmesh.ops.scale(part, vec=size, verts=part.verts)
        if r:
            bmesh.ops.bevel(part, geom=part.edges[:], offset=min(r, min(size) * 0.45), segments=seg, profile=0.5, affect='EDGES')
        part.normal_update()
        for f in part.faces:
            f.smooth = max(abs(c) for c in f.normal) < 0.999
        mesh = bpy.data.meshes.new('block')
        part.to_mesh(mesh)
        part.free()
        self.mesh(mesh, material, matrix @ Matrix.Translation(center) @ Matrix.Rotation(turn, 4, 'Z'), smooth=None)
        bpy.data.meshes.remove(mesh)

    def grid(self, rings, material, close_u=True, cap=True, uv_scale=None, uv=None, smooth=True, flat_caps=False):
        """Skin over rings of points (all the same length). cap: True, False or 'start'. uv(i, j) gives each point's uv."""
        index = self.slot(material)
        verts = [[self.bm.verts.new(p) for p in ring] for ring in rings]
        n = len(rings[0])
        if self.mark == 2:
            around = max(sum((ring[j] - ring[j - 1]).length for j in range(n)) for ring in rings) / n
            along = [0.0]
            for a, b in zip(rings, rings[1:]):
                along.append(along[-1] + sum((q - p).length for p, q in zip(a, b)) / n)
        for i in range(len(rings) - 1):
            for j in range(n if close_u else n - 1):
                k = (j + 1) % n
                f = self.bm.faces.new((verts[i][j], verts[i][k], verts[i + 1][k], verts[i + 1][j]))
                f.material_index, f.smooth, f[self.probe] = index, smooth, self.mark
                if self.mark == 2:
                    for loop, (a, b) in zip(f.loops, ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))):
                        loop[self.strip].uv = (a * around, along[b])
                if uv:
                    for loop, (a, b) in zip(f.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))):
                        loop[self.uv].uv = uv(a, b)
                if uv_scale:
                    for loop, (a, b) in zip(f.loops, ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))):
                        loop[self.uv].uv = (a * uv_scale[0], b * uv_scale[1])
        if cap and close_u:
            ends = [verts[0][::-1]] if cap == 'start' else [verts[0][::-1], verts[-1]]
            for ring in ends:
                f = self.bm.faces.new(ring)
                f.material_index, f.smooth, f[self.probe] = index, not flat_caps, self.mark % 2
        return verts

    def mesh(self, source, material, matrix=Matrix(), smooth=True):
        """Append an existing mesh datablock. smooth=None keeps the shading it has."""
        index = self.slot(material)
        known = len(self.bm.faces)
        self.bm.from_mesh(source)
        self.bm.faces.ensure_lookup_table()
        moved = set()
        for f in self.bm.faces[known:]:
            f.material_index, f.smooth, f[self.probe] = index, f.smooth if smooth is None else smooth, self.mark
            moved.update(f.verts)
        bmesh.ops.transform(self.bm, matrix=matrix, verts=list(moved))

    def turn_outwards(self):
        """recalc_face_normals guesses wrong on thin shells (fan blades, sleeves): go by the enclosed volume."""
        lining = self.slots.index('inside') if 'inside' in self.slots else -1
        seen, wrong = set(), []
        for start in self.bm.faces:
            if start in seen:
                continue
            seen.add(start)
            part, todo, closed, volume = [], [start], True, 0.0
            while todo:
                f = todo.pop()
                part.append(f)
                v = [loop.vert.co for loop in f.loops]
                volume += sum(v[0].dot(v[i].cross(v[i + 1])) for i in range(1, len(v) - 1))
                for e in f.edges:
                    closed = closed and len(e.link_faces) == 2
                    for g in e.link_faces:
                        if g not in seen:
                            seen.add(g)
                            todo.append(g)
            if closed and volume < 0 and start.material_index != lining:  # linings are meant to face inwards
                wrong += part
        bmesh.ops.reverse_faces(self.bm, faces=wrong)

    def finish(self, sharp=50, flip=False):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.turn_outwards()
        if flip:  # open shapes can come out facing inwards
            bmesh.ops.reverse_faces(self.bm, faces=self.bm.faces)
        for e in self.bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp):
                e.smooth = False
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, mesh)
        obj['slots'] = self.slots
        return obj


# ---------------- 造形工具 ----------------
def spow(v, e):
    return math.copysign(abs(v) ** e, v)


def section(center, right, up, w, h, e=0.6, n=12):
    """Superellipse outline, w × h, spanned by right and up."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        out.append(center + right * (spow(math.cos(a), e) * w / 2) + up * (spow(math.sin(a), e) * h / 2))
    return out


def smooth_path(points, steps):
    pts = [Vector(p) for p in points]
    ext = [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        a, b, c, d = ext[i - 1:i + 3]
        for s in range(steps):
            t = s / steps
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [pts[-1]]


def sweep(m, material, points, sizes, side=Vector((0, 1, 0)), e=0.6, n=10, steps=5, closed=False):
    """Bar along a smooth path. sizes: (width along side, thickness) at each control point."""
    if closed:
        base = [Vector(p) for p in points]
        path = smooth_path([*base, base[0]], steps)[:-1]
        size = [sizes[0]] * len(path)
    else:
        path = smooth_path(points, steps)
        size = []
        for i in range(len(path)):
            t = i / (len(path) - 1) * (len(sizes) - 1)
            k = min(int(t), len(sizes) - 2) if len(sizes) > 1 else 0
            a, b = sizes[k], sizes[min(k + 1, len(sizes) - 1)]
            size.append(tuple(p + (q - p) * (t - k) for p, q in zip(a, b)))
    rings = []
    count = len(path)
    for i, p in enumerate(path):
        nxt = path[(i + 1) % count] if closed or i < count - 1 else p
        prv = path[i - 1] if closed or i > 0 else p
        d = (nxt - prv).normalized()
        s = (side - d * side.dot(d))
        s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0))
        rings.append(section(p, s, d.cross(s), size[i][0], size[i][1], e, n))
    if closed:
        rings.append(rings[0])
    m.grid(rings, material, cap=not closed)


def turned(m, material, profile, center=(0, 0), n=20):
    """Lathe around a vertical axis; profile = [(radius, z)]."""
    c = Vector((*center, 0))
    m.grid([[c + Vector((r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z)) for i in range(n)] for r, z in profile], material)


def pillow(m, material, size, e_plan=0.45, e_side=0.7, nu=56, nv=24, bend=None, matrix=Matrix(), seam=None):
    """Upholstered cushion lying in XY. bend(p) deforms it, seam draws piping around the edge."""
    a, b, c = (s / 2 for s in size)
    shape = lambda u, v, k=1.0: Vector((
        a * k * spow(math.cos(v), e_side) * spow(math.cos(u), e_plan),
        b * k * spow(math.cos(v), e_side) * spow(math.sin(u), e_plan),
        c * spow(math.sin(v), e_side)))
    bend = bend or (lambda p: p)
    rings = []
    for j in range(nv + 1):
        v = -math.pi / 2 + math.pi * j / nv
        v = max(-1.545, min(1.545, v))
        rings.append([matrix @ bend(shape(2 * math.pi * i / nu, v)) for i in range(nu)])
    m.grid(rings, material)
    if seam:
        line = [matrix @ bend(shape(2 * math.pi * i / nu, 0.0, 1.004)) for i in range(nu)]
        center = sum(line, Vector()) / nu
        normal = (matrix.to_3x3() @ Vector((0, 0, 1))).normalized()
        rings = []
        for i, p in enumerate(line):
            d = (line[(i + 1) % nu] - line[i - 1]).normalized()
            rings.append(section(p, d.cross(normal).normalized(), normal, seam, seam, 1, 6))
        m.grid([*rings, rings[0]], material, cap=False)


def crease(p, scale, seed=0.0):
    """Ridged noise in 0..1: sharp folds like crumpled fabric."""
    v = Vector(p) * scale + Vector((seed, seed * 1.7, -seed))
    return 1 - abs(noise.noise(v)) * 2


def displaced(obj, amount):
    """Move every vertex along its normal by amount(co) — for wrinkles."""
    me = obj.data
    normals = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, normals):
        v.co += n * amount(v.co)
    me.update()


# ---------------- 椅子 ----------------
def star_base(m, metal=False):
    leg = 'chrome' if metal else 'plastic'
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        d, s = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        z = Vector((0, 0, 1))
        sweep(m, leg, [d * 0.02 + z * 0.1, d * 0.12 + z * 0.098, d * 0.22 + z * 0.085, d * 0.295 + z * 0.07],
              [(0.062, 0.05), (0.05, 0.04), (0.04, 0.03), (0.034, 0.022)], side=s, steps=3)
        hub = d * 0.285
        turned(m, 'plastic', [(0.006, 0.05), (0.011, 0.052), (0.011, 0.07), (0.006, 0.072)], hub[:2], 8)
        # 雙輪與上蓋
        w = Matrix.Translation(hub + z * 0.027) @ Matrix.Rotation(a * 1.7 + i, 4, 'Z')
        for y in (-0.0135, 0.0135):
            rings = []
            for r, o in ((0.012, -0.0095), (0.0235, -0.0095), (0.027, -0.006), (0.027, 0.006), (0.0235, 0.0095), (0.012, 0.0095)):
                rings.append([w @ Vector((r * math.cos(2 * math.pi * k / 14), y + o, r * math.sin(2 * math.pi * k / 14))) for k in range(14)])
            m.grid(rings, 'dark')
        rings = []
        for j in range(5):
            t = -0.35 + (math.pi / 2 + 0.3) * j / 4
            rings.append([w @ Vector((0.0305 * math.cos(t) * math.cos(2 * math.pi * k / 14), 0.0265 * math.cos(t) * math.sin(2 * math.pi * k / 14), 0.0305 * math.sin(t))) for k in range(14)])
        m.grid(rings, 'plastic')
    turned(m, leg, [(0.02, 0.066), (0.04, 0.07), (0.043, 0.115), (0.034, 0.13), (0.02, 0.131)])


def lift(m, seat):
    turned(m, 'plastic', [(0.018, 0.125), (0.031, 0.13), (0.031, 0.235), (0.026, 0.24), (0.026, 0.32), (0.02, 0.323)])
    turned(m, 'chrome', [(0.0135, 0.31), (0.0135, seat - 0.07)], n=14)
    sweep(m, 'plastic', [(0.12, 0, seat - 0.065), (0, 0, seat - 0.07), (-0.13, 0, seat - 0.065)], [(0.15, 0.03), (0.17, 0.045), (0.13, 0.03)], steps=4)
    sweep(m, 'plastic', [(0.03, -0.05, seat - 0.075), (0.035, -0.16, seat - 0.08), (0.05, -0.235, seat - 0.085)], [(0.01, 0.01), (0.01, 0.01), (0.03, 0.008)], side=Vector((1, 0, 0)), n=8, steps=3)


BACK_TILT = Matrix.Rotation(-0.13, 4, 'Y')


def chair_leather():
    m = Model('chairLeather')
    star_base(m)
    lift(m, 0.46)

    def seat(p):
        front = max(0, p.x / 0.24)
        edge = min(1, (p.x ** 2 + p.y ** 2) / 0.055)
        dish = -0.012 * (1 - edge) if p.z > 0 else 0
        return Vector((p.x, p.y, p.z + dish - 0.022 * front ** 3 + 0.01 * (p.y / 0.24) ** 2))
    pillow(m, 'leather', (0.47, 0.48, 0.095), 0.62, 0.62, 64, 22, seat, Matrix.Translation((0.03, 0, 0.455)), 0.007)

    def back(p):
        # p.x is the height, p.y the width, p.z the thickness (towards the sitter)
        wide = 1 + 0.05 * math.cos((p.x + 0.03) * 7)
        wrap = 0.55 * p.y ** 2
        lumbar = 0.022 * math.exp(-((p.x + 0.09) / 0.09) ** 2) - 0.1 * max(0, p.x - 0.1) ** 1.5
        return Vector((p.x, p.y * wide, p.z + wrap + lumbar))
    up = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))
    pillow(m, 'leather', (0.49, 0.43, 0.085), 0.62, 0.6, 64, 22, back, Matrix.Translation((-0.235, 0, 0.775)) @ BACK_TILT @ up, 0.007)
    sweep(m, 'plastic', [(-0.08, 0, 0.39), (-0.2, 0, 0.385), (-0.272, 0, 0.44), (-0.285, 0, 0.58), (-0.296, 0, 0.74)],
          [(0.075, 0.008), (0.075, 0.008), (0.07, 0.009), (0.065, 0.009), (0.065, 0.007)])
    m.block('plastic', (0.044, 0.12, 0.17), (0, 0, 0), 0.01, 3, Matrix.Translation((-0.2745, 0, 0.735)) @ BACK_TILT)  # carries the back
    turned(m, 'plastic', [(0.01, 0.52), (0.022, 0.525), (0.022, 0.555), (0.01, 0.56)], (-0.305, 0), 12)
    return m.finish()


def mesh_chair(name, headrest=False, width=0.47, height=0.56, frame='plastic', metal=False):
    m = Model(name)
    star_base(m, metal)
    lift(m, 0.47)

    def seat(p):
        front = max(0, p.x / 0.25)
        return Vector((p.x, p.y, p.z - 0.03 * front ** 3 + 0.012 * (p.y / 0.25) ** 2))
    pillow(m, 'dark', (0.49, width + 0.03, 0.085), 0.42, 0.6, 60, 18, seat, Matrix.Translation((0.03, 0, 0.462)), 0.006)
    sweep(m, frame, [(0.18, 0, 0.415), (0, 0, 0.41), (-0.18, 0, 0.415)], [(0.3, 0.018), (0.34, 0.02), (0.3, 0.018)], steps=4)

    base = Matrix.Translation((-0.23, 0, 0.53)) @ BACK_TILT
    h, w = height, width

    def surface(y, z):
        # 椅背曲面：左右包覆、腰部前凸、上緣後仰
        t = z / h
        return base @ Vector((0.85 * y * y + 0.035 * math.exp(-((t - 0.28) / 0.2) ** 2) - 0.05 * max(0, t - 0.55) ** 1.5, y, z))
    outline = []
    for i in range(40):
        a = 2 * math.pi * i / 40
        y, z = spow(math.cos(a), 0.42) * w / 2, spow(math.sin(a), 0.42) * h / 2 + h / 2
        outline.append(surface(y * (0.93 + 0.07 * math.sin(math.pi * min(1, z / h))), z))
    rings = []
    for i, p in enumerate(outline):
        d = (outline[(i + 1) % 40] - outline[i - 1]).normalized()
        x = Vector((1, 0, 0))
        x = (x - d * x.dot(d)).normalized()
        rings.append(section(p, x, d.cross(x), 0.026, 0.03, 0.7, 10))
    m.grid([*rings, rings[0]], frame, cap=False)
    # 網布：貼著框內的一片曲面，uv 以公尺計，網目由執行時的貼圖決定
    rows = []
    for j in range(15):
        z = h * (0.01 + 0.98 * j / 14)
        s = abs(2 * z / h - 1)
        half = w / 2 * (1 - s ** (2 / 0.42)) ** 0.21 * (0.93 + 0.07 * math.sin(math.pi * z / h)) if s < 1 else 0
        rows.append([surface(half * (2 * i / 14 - 1), z) for i in range(15)])
    m.grid(rows, 'weave', close_u=False, uv_scale=(w / 14 / 0.05, h / 14 / 0.05))
    # 背後的支架與腰靠
    x0 = base @ Vector((-0.05, 0, 0))
    sweep(m, frame, [(-0.1, 0, 0.405), (-0.24, 0, 0.41), (x0.x - 0.02, 0, 0.5), base @ Vector((-0.045, 0, 0.18)), base @ Vector((-0.03, 0, h * 0.72))],
          [(0.09, 0.022), (0.085, 0.022), (0.075, 0.026), (0.055, 0.022), (0.035, 0.014)])
    for s in (-1, 1):
        sweep(m, frame, [base @ Vector((-0.04, 0, h * 0.42)), base @ Vector((-0.02, s * w * 0.25, h * 0.55)), surface(s * w * 0.485, h * 0.66)],
              [(0.03, 0.016), (0.026, 0.014), (0.022, 0.012)], side=Vector((0, 0, 1)))
    lumbar = Matrix.Translation(base @ Vector((0.012, 0, h * 0.27))) @ BACK_TILT @ Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))
    pillow(m, frame, (0.09, w * 0.66, 0.016), 0.6, 0.8, 32, 10, lambda p: Vector((p.x, p.y, p.z + 0.75 * p.y ** 2)), lumbar)
    for s in (-1, 1):  # clips that hold it to the spine
        sweep(m, frame, [base @ Vector((-0.045, s * 0.012, h * 0.27)), base @ Vector((-0.02, s * 0.035, h * 0.27)), base @ Vector((0.012, s * 0.06, h * 0.27))],
              [(0.03, 0.01), (0.032, 0.009), (0.03, 0.008)], side=Vector((0, 0, 1)), steps=3)
    # 扶手
    for s in (-1, 1):
        y = s * (w / 2 + 0.045)
        sweep(m, frame, [(0.02, s * 0.14, 0.41), (0.02, s * (w / 2 + 0.01), 0.415), (0.015, y, 0.46), (0, y, 0.56), (0, y, 0.655)],
              [(0.055, 0.018), (0.055, 0.02), (0.05, 0.024), (0.045, 0.024), (0.045, 0.02)], side=Vector((1, 0, 0)))
        pillow(m, 'dark', (0.26, 0.085, 0.034), 0.5, 0.6, 32, 10, lambda p: Vector((p.x, p.y, p.z - 0.6 * max(0, abs(p.x) - 0.06) ** 2)), Matrix.Translation((0.025, y, 0.672)))
    if headrest:
        sweep(m, frame, [base @ Vector((-0.036, 0, h * 0.6)), base @ Vector((-0.04, 0, h * 0.8)), base @ Vector((-0.045, 0, h + 0.05)), base @ Vector((-0.012, 0, h + 0.13))],
              [(0.032, 0.012), (0.05, 0.014), (0.045, 0.014), (0.05, 0.014)])
        for s in (-1, 1):  # hinge between the post and the pad
            m.block(frame, (0.05, 0.012, 0.03), (0, 0, 0), 0.003, 2, Matrix.Translation(base @ Vector((-0.004, s * 0.022, h + 0.13))) @ BACK_TILT)
        m.block(frame, (0.018, 0.06, 0.018), (0, 0, 0), 0.006, 2, Matrix.Translation(base @ Vector((-0.016, 0, h + 0.13))) @ BACK_TILT)
        pad = Matrix.Translation(base @ Vector((0.028, 0, h + 0.14))) @ Matrix.Rotation(-0.05, 4, 'Y') @ Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))
        pillow(m, 'dark', (0.15, 0.3, 0.052), 0.55, 0.6, 44, 14, lambda p: Vector((p.x, p.y, p.z + 1.1 * p.y ** 2)), pad, 0.005)
    return m.finish()


def back_cushion():
    m = Model('backCushion')
    up = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))

    def shape(p):
        lobe = 1 + 0.09 * math.cos(p.y * 15) * (1 if p.x > 0 else 0.4)
        return Vector((p.x * lobe, p.y * (1 - 0.35 * (p.x + 0.19) * 0.6), p.z * (1 - 0.25 * math.exp(-(p.y / 0.045) ** 2)) + 0.7 * p.y ** 2))
    pillow(m, 'tint', (0.38, 0.4, 0.11), 0.6, 0.65, 64, 26, shape, Matrix.Translation((-0.165, 0, 0.72)) @ BACK_TILT @ up, 0.006)
    obj = m.finish()
    displaced(obj, lambda p: 0.004 * noise.noise(p * 14) - 0.003 * max(0, crease(p, 9) - 0.82) * 5)
    return obj


# ---------------- 包 ----------------
def backpack(flat=False):
    m = Model('bagFlat' if flat else 'backpack')
    up = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))

    def body(p):
        # p.x 高、p.y 寬、p.z 厚
        t = p.x / 0.23
        narrow = 1 - 0.13 * max(0, t) ** 2.5
        belly = 1 + 0.12 * math.exp(-((t + 0.35) / 0.5) ** 2)
        lean = -0.02 * max(0, t) ** 2
        z = p.z * belly * narrow if p.z > 0 else p.z * 0.75
        return Vector((p.x, p.y * narrow * (1 + 0.03 * belly), z + lean))
    pillow(m, 'tint', (0.46, 0.31, 0.2), 0.5, 0.55, 88, 44, body, Matrix.Translation((0, 0, 0.23)) @ up)

    def pocket(p):
        t = p.x / 0.13
        return Vector((p.x, p.y * (1 - 0.1 * max(0, t) ** 2), p.z * (1 + 0.15 * math.exp(-((t + 0.4) / 0.6) ** 2)) if p.z > 0 else p.z))
    pillow(m, 'tint', (0.25, 0.265, 0.085), 0.42, 0.5, 64, 26, pocket, Matrix.Translation((0.088, 0, 0.152)) @ up)
    pillow(m, 'tint', (0.11, 0.21, 0.045), 0.4, 0.5, 48, 16, None, Matrix.Translation((0.095, 0, 0.345)) @ Matrix.Rotation(-0.22, 4, 'Y') @ up)
    for s in (-1, 1):
        side = Matrix.Translation((0.0, s * 0.15, 0.11)) @ Matrix.Rotation(s * -0.05, 4, 'X')
        pillow(m, 'dark', (0.13, 0.035, 0.17), 0.6, 0.5, 32, 14, None, side)
    # 拉鍊：主袋拱形、前袋上緣
    arc = [(0.034 - 0.012 * abs(math.cos(a)), 0.152 * math.cos(a) * 1.0, 0.24 + 0.2 * math.sin(a)) for a in [math.pi * i / 16 for i in range(17)]]
    sweep(m, 'dark', arc, [(0.012, 0.012)], side=Vector((1, 0, 0)), n=6, steps=2)
    sweep(m, 'dark', [(0.124, -0.112, 0.225), (0.133, -0.05, 0.243), (0.134, 0.05, 0.243), (0.124, 0.112, 0.225)], [(0.011, 0.011)], n=6, steps=4)
    for top, end in (((0.125, 0.105, 0.229), (0.14, 0.102, 0.197)), ((0.026, -0.086, 0.405), (0.066, -0.088, 0.373))):
        sweep(m, 'chrome', [top, end], [(0.008, 0.003), (0.01, 0.003)], n=6, steps=2)
    # 提把與背帶
    sweep(m, 'dark', [(-0.055, -0.045, 0.445), (-0.06, -0.035, 0.49), (-0.06, 0.035, 0.49), (-0.055, 0.045, 0.445)], [(0.024, 0.008)], side=Vector((1, 0, 0)), n=8)
    for s in (-1, 1):
        sweep(m, 'dark', [(-0.062, s * 0.05, 0.43), (-0.105, s * 0.075, 0.39), (-0.13, s * 0.1, 0.27), (-0.12, s * 0.12, 0.14), (-0.075, s * 0.135, 0.045)],
              [(0.05, 0.014), (0.062, 0.016), (0.062, 0.016), (0.04, 0.012), (0.025, 0.004)])
    obj = m.finish()

    def folds(p):
        amount = 0.0055 * noise.noise(p * 9) + 0.0035 * noise.noise(p * 21)
        return amount - 0.004 * max(0, crease(p, 6.5, 3) - 0.7) * 3.3
    displaced(obj, folds)
    if flat:
        # 躺平、塌陷：背面貼桌
        for v in obj.data.vertices:
            x, y, z = v.co
            sag = 1 - 0.3 * min(1, max(0, (z - 0.05) / 0.4))
            v.co = Vector((-(z - 0.23), y * 1.06, max(0.004, (x + 0.1) * 0.78 * sag)))
        obj.data.update()
    return obj


def tote():
    m = Model('tote')
    h, w, d = 0.3, 0.29, 0.13
    n = 64

    def ring(t, inset):
        z = h * t
        pinch = 1 - 0.45 * max(0, t - 0.35) ** 1.3
        out = []
        for i in range(n):
            a = 2 * math.pi * i / n
            x, y = spow(math.cos(a), 0.35) * (d / 2 * pinch - inset), spow(math.sin(a), 0.35) * (w / 2 * (1 + 0.03 * t) - inset)
            sway = 0.012 * t * math.sin(y * 19 + 0.8) + 0.007 * t * math.sin(y * 43)
            bulge = 0.014 * math.sin(math.pi * min(1, t * 1.3)) * math.copysign(1, x) * (1 - (2 * y / w) ** 2)
            out.append(Vector((x + sway + bulge, y, z + 0.007 * t * math.cos(y * 21))))
        return out
    outer = [ring(0.0, 0.012), *[ring(max(0.012, i / 22), 0) for i in range(23)]]
    m.mark = 2
    m.grid(outer, 'tint', cap='start')
    m.mark = 0
    m.grid([ring(1.0, 0.0), ring(1.0, 0.004), *[ring(1 - i / 8, 0.014) for i in range(1, 7)], ring(0.12, 0.06)], 'inside')
    for s, lean in ((-1, 0.6), (1, 1.0)):
        x = s * 0.026
        sweep(m, 'tint', [(x, -0.065, 0.24), (x * 1.3, -0.063, 0.31), (x + s * 0.02 * lean, -0.045, 0.385), (x + s * 0.03 * lean, 0, 0.41),
                          (x + s * 0.02 * lean, 0.045, 0.385), (x * 1.3, 0.063, 0.31), (x, 0.065, 0.24)], [(0.005, 0.024)], side=Vector((1, 0, 0)), n=8)
    obj = m.finish()
    displaced(obj, lambda p: (0.004 * noise.noise(p * 12) - 0.006 * max(0, crease(p, 7, 5) - 0.8) * 5) * min(1, p.z / 0.04))
    return obj


def ball(m, material, center, size, matrix=Matrix(), n=20):
    """Ellipsoid with a slightly flattened look: buns, spoon bowls."""
    pillow(m, material, size, 0.95, 0.9, n, n // 2, matrix=Matrix.Translation(center) @ matrix)


def plastic_bag():
    """Thin see-through carrier bag with buns in it, its two handles tied into a knot."""
    m = Model('plasticBag')
    for x, y, z, r, turn in ((0.022, -0.045, 0.053, 0.106, 0.4), (-0.018, 0.045, 0.053, 0.108, 1.9), (0.008, 0.0, 0.1, 0.1, 1.1)):
        ball(m, 'bun', (x, y, z), (r, r * 0.86, 0.078), Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(0.25, 4, 'X'))
    profile = [(0.02, 0.002), (0.088, 0.003), (0.112, 0.02), (0.12, 0.052), (0.112, 0.09), (0.086, 0.125), (0.05, 0.152), (0.024, 0.172), (0.012, 0.186)]
    line = smooth_path([(q, 0, z) for q, z in profile], 5)
    n = 96
    rings = []
    for p in line:
        gather = max(0, min(1, (p.z - 0.07) / 0.09))
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            k = 1 + gather * (0.16 * math.sin(8 * a + 1.3) + 0.1 * math.sin(15 * a) + 0.05 * math.sin(27 * a + 2)) + 0.03 * math.sin(3 * a + p.z * 30)
            ring.append(Vector((p.x * k * math.cos(a) * 0.86, p.x * k * math.sin(a) * 1.06, p.z)))
        rings.append(ring)
    m.mark = 2
    m.grid(rings, 'film', cap='start')
    m.mark = 0
    ball(m, 'film', (0, 0, 0.192), (0.036, 0.042, 0.03))
    # 打結後翹起的兩隻提把，邊緣有皺褶
    for s, lean in ((-1, 0.8), (1, 1.0)):
        rows = []
        for j in range(15):
            t = j / 14
            c = Vector((0.018 * t * s * lean, s * (0.012 + 0.075 * t - 0.018 * t * t), 0.196 + 0.085 * lean * math.sin(1.9 * t) - 0.012 * t))
            w = 0.009 + 0.032 * math.sin(math.pi * min(1, t * 0.82 + 0.05)) ** 0.8
            rows.append([c + Vector((w * v, 0, 0.007 * math.sin(v * 9 + 5 * t + s) * t + 0.01 * v * v)) for v in [k / 6 - 1 for k in range(13)]])
        m.grid(rows, 'film', close_u=False)
    obj = m.finish(180)
    film = obj['slots'].index('film')
    skin = {v for f in obj.data.polygons if f.material_index == film for v in f.vertices}
    normals = [v.normal.copy() for v in obj.data.vertices]
    for i in skin:
        p = obj.data.vertices[i].co
        calm = min(1, p.z / 0.03) * (1 - 0.7 * min(1, max(0, p.z - 0.06) / 0.06))
        obj.data.vertices[i].co += normals[i] * calm * (0.006 * noise.noise(p * 15) - 0.004 * max(0, crease(p, 13, 2) - 0.55) * 2.5)
    return obj


def cloth_bag():
    """Canvas drawstring bag lying on its side: squared bottom end, gathered mouth towards +X, straps on the desk."""
    m = Model('clothBag')
    # (x, width, height, squareness, gather)
    shape = [(-0.152, 0.1, 0.03, 0.5, 0), (-0.155, 0.15, 0.075, 0.45, 0), (-0.14, 0.182, 0.112, 0.45, 0), (-0.09, 0.196, 0.13, 0.5, 0), (-0.02, 0.19, 0.136, 0.6, 0),
             (0.045, 0.16, 0.118, 0.75, 0.15), (0.085, 0.108, 0.084, 0.9, 0.6), (0.112, 0.06, 0.054, 1, 1), (0.128, 0.052, 0.048, 1, 1), (0.15, 0.092, 0.06, 1, 1),
             (0.178, 0.13, 0.056, 1, 1), (0.196, 0.142, 0.044, 1, 1)]
    xs = smooth_path([(x, w, h) for x, w, h, _, _ in shape], 4)
    es = smooth_path([(e, g, 0) for *_, e, g in shape], 4)
    n = 96
    rings = []
    for (x, w, h), (e, g, _) in zip(xs, es):
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            k = 1 + g * (0.13 * math.sin(9 * a + 0.7) + 0.07 * math.sin(16 * a + 2))
            y, z = spow(math.cos(a), e) * w / 2 * k, spow(math.sin(a), e) * h / 2 * k
            sag = 0.012 * math.sin(x * 21 + 1) * (1 - g)
            ring.append(Vector((x + 0.008 * g * math.sin(5 * a), y + 0.02 * math.sin(x * 9), max(0.002, max(h / 2, 0.056 if x < -0.13 else 0) + z + (sag if z > 0 else 0)))))
        rings.append(ring)
    m.mark = 2
    m.grid(rings, 'tint', cap='start')
    m.mark = 0
    straps = (
        [(0.12, 0.024, 0.045), (0.15, 0.06, 0.05), (0.2, 0.1, 0.012), (0.235, 0.05, 0.005), (0.26, -0.03, 0.005), (0.215, -0.09, 0.005), (0.15, -0.085, 0.02), (0.12, -0.024, 0.045)],
        [(0.12, -0.02, 0.052), (0.1, -0.075, 0.045), (0.05, -0.13, 0.006), (-0.03, -0.155, 0.004), (-0.09, -0.14, 0.004), (-0.05, -0.12, 0.007), (0.04, -0.11, 0.012), (0.11, -0.03, 0.035)],
    )
    for path in straps:
        sweep(m, 'tint', path, [(0.02, 0.003)], side=Vector((0, 0, 1)) if path is straps[0] else Vector((0.3, 0.2, 1)), n=8, steps=7)
    turned_ring = [Vector((0.12, 0.031 * math.cos(2 * math.pi * i / 14), 0.028 + 0.029 * math.sin(2 * math.pi * i / 14))) for i in range(14)]
    sweep(m, 'tint', turned_ring, [(0.007, 0.007)], side=Vector((1, 0, 0)), n=8, steps=2, closed=True)
    obj = m.finish(60)

    def folds(p):
        if p.x > 0.09 or p.y < -0.105:
            return 0
        return min(1, p.z / 0.02) * (0.009 * noise.noise(p * 11 + Vector((2, 0, 5))) - 0.006 * max(0, crease(p, 9, 3) - 0.6) * 2.5)
    displaced(obj, folds)
    return obj


def outline(n, w, d, e=0.42):
    """n evenly spaced points (x, y) around a rounded rectangle, d × w."""
    dense = [Vector((spow(math.cos(a), e) * d / 2, spow(math.sin(a), e) * w / 2)) for a in (2 * math.pi * i / 4000 for i in range(4001))]
    along = [0.0]
    for p, q in zip(dense, dense[1:]):
        along.append(along[-1] + (q - p).length)
    out, k = [], 0
    for i in range(n):
        goal = along[-1] * i / n
        while along[k + 1] < goal:
            k += 1
        out.append(dense[k].lerp(dense[k + 1], (goal - along[k]) / max(1e-9, along[k + 1] - along[k])))
    return out


def open_sack(m, material, h, w, d, rim, n=96, rows=34, inset=0.012):
    """Standing bag without a lid. rim(a) lifts its upper edge at angle a. Returns the upper edge and, for every
    face, its place on the flat bag: (x, y, height 0..1)."""
    around = outline(n, w, d)
    heights = [0, *[0.02 + 0.98 * i / rows for i in range(rows + 1)]]

    def ring(t):
        out = []
        for x, y in around:
            z = h * t + rim(math.atan2(y / w, x / d)) * t ** 5
            tuck = 1 - inset / (w / 2) * max(0, 1 - z / 0.018)
            belly = (1 + 0.07 * math.sin(math.pi * min(1, z / h)) + 0.05 * t ** 6) * tuck
            out.append(Vector((x * belly + 0.006 * t * math.sin(y * 40), y * belly, z + 0.0015)))
        return out
    m.mark = 2
    verts = m.grid([ring(t) for t in heights], material, cap='start')
    m.mark = 0
    place = [(*((around[j] + around[(j + 1) % n]) / 2), (a + b) / 2) for a, b in zip(heights, heights[1:]) for j in range(n)]
    return [v.co.copy() for v in verts[-1]], place


def lining(m, material, edge, depth, steps=5):
    """Inner side of an open bag, from its upper edge down."""
    c = sum(edge, Vector()) / len(edge)
    rows = []
    for j in range(steps + 1):
        t = j / steps
        rows.append([Vector((c.x + (p.x - c.x) * (0.985 - 0.06 * t), c.y + (p.y - c.y) * (0.985 - 0.06 * t), p.z - 0.0005 - depth * t)) for p in edge])
    m.grid(rows, material, cap=False)


def crumple(p):
    return min(1, p.z / 0.03) * (0.007 * noise.noise(p * 10 + Vector((4, 1, 0))) - 0.006 * max(0, crease(p, 8, 6) - 0.62) * 2.6 - 0.0025 * max(0, crease(p, 19, 3) - 0.6) * 2.5)


def shop_bag():
    """Open reusable shopping bag stuffed with odds and ends: a crumpled plastic bag, a ladle, a yellow box."""
    m = Model('shopBag')
    rim = lambda a: 0.02 * math.sin(2 * a + 0.4) + 0.012 * math.sin(5 * a + 1) + 0.006 * math.sin(11 * a)
    edge, _ = open_sack(m, 'tint', 0.275, 0.25, 0.15, rim)
    lining(m, 'tint', edge, 0.06)
    pillow(m, 'white', (0.115, 0.13, 0.13), 0.7, 0.85, 40, 20, lambda p: p + p.normalized() * (0.02 * noise.noise(p * 26) - 0.012 * max(0, crease(p, 24, 1) - 0.5)), Matrix.Translation((-0.012, 0.032, 0.268)))
    m.block('bun', (0.05, 0.06, 0.14), (-0.02, -0.072, 0.25), 0.004, matrix=Matrix.Rotation(0.12, 4, 'X'))
    sweep(m, 'mint', [(0.02, 0.0, 0.3), (0.055, -0.01, 0.318), (0.092, -0.02, 0.304), (0.112, -0.03, 0.262), (0.119, -0.04, 0.212)], [(0.012, 0.007), (0.012, 0.006), (0.015, 0.006), (0.018, 0.006), (0.02, 0.006)], steps=5)
    ball(m, 'mint', (0.008, 0.006, 0.312), (0.07, 0.074, 0.034), Matrix.Rotation(0.35, 4, 'Y'))
    for s in (-1, 1):  # handles hanging down outside
        x = s * 0.082
        sweep(m, 'tint', [(x * 0.96, -0.06, 0.262), (x * 1.1, -0.058, 0.236), (x * 1.13, -0.04, 0.16), (x * 1.14, 0.0, 0.135), (x * 1.13, 0.04, 0.16), (x * 1.1, 0.058, 0.236), (x * 0.96, 0.06, 0.262)],
              [(0.004, 0.022)], side=Vector((1, 0, 0)), n=8)
    obj = m.finish(60)
    blue = obj['slots'].index('tint')
    skin = {v for f in obj.data.polygons if f.material_index == blue for v in f.vertices}
    normals = [v.normal.copy() for v in obj.data.vertices]
    for i in skin:
        p = obj.data.vertices[i].co
        if p.z < 0.25 and abs(p.x) < 0.086:
            obj.data.vertices[i].co += normals[i] * crumple(p)
    return obj


def torn_pack():
    """Large printed plastic pack, its top torn open: white torn edge, white packets inside."""
    m = Model('tornPack')
    rim = lambda a: 0.022 * math.sin(a + 0.9) + 0.012 * math.sin(4 * a) + 0.009 * math.sin(9 * a + 2) + 0.005 * math.sin(23 * a)
    first = len(m.bm.faces)
    edge, place = open_sack(m, 'tint', 0.335, 0.2, 0.135, rim, 160, 90)
    # Printing: a white seam down the sides, a label and a few lines of print, and the torn edge itself
    white = m.slot('white')
    m.bm.faces.ensure_lookup_table()
    for f, (x, y, t) in zip(m.bm.faces[first:], place):
        front = abs(x) > 0.055
        text = 0.565 < t < 0.735 and -0.042 < y < 0.05 - 0.05 * (int(t * 29) % 3) / 2 and t * 29 % 1 > 0.45
        label = front and abs(y) < 0.058 and 0.5 < t < 0.8 and not text
        lines = front and -0.07 < y < 0.045 - 0.04 * (int(t * 26) % 3) and 0.14 < t < 0.34 and t * 26 % 1 > 0.55
        if label or lines or (abs(y) > 0.09 and abs(x) < 0.003) or t > 0.945 + 0.02 * math.sin(x * 190 + y * 260):
            f.material_index = white
    lining(m, 'white', edge, 0.05)
    for y, z, turn in ((-0.045, 0.335, 0.05), (0.046, 0.325, -0.08)):
        pillow(m, 'white', (0.116, 0.09, 0.13), 0.35, 0.45, 40, 18, lambda p: p + Vector((0, 0, 0.012 * noise.noise(p * 30))) * (p.z > 0), Matrix.Translation((0, y, z)) @ Matrix.Rotation(turn, 4, 'X'))
    obj = m.finish(60)
    displaced(obj, lambda p: crumple(p) * (0.75 if p.z < 0.31 else 0.3))
    return obj


# ---------------- 衣物 ----------------
def cloth_pile():
    """A jacket dropped on the desk: a low heap with long warped folds and an uneven hem."""
    m = Model('clothPile')
    n, rows = 150, 56

    def point(i, j):
        a, t = 2 * math.pi * i / n, j / rows
        d = Vector((math.cos(a), math.sin(a), 0))
        reach = 0.17 + 0.045 * noise.noise(d * 1.6 + Vector((3, 1, 0))) + 0.018 * noise.noise(d * 5)
        p = d * (reach * t)
        p.y *= 1.15
        warp = Vector((noise.noise(p * 7 + Vector((9, 0, 0))), noise.noise(p * 7 + Vector((0, 9, 0))), 0)) * 0.055
        q = p + warp
        ridge = (1 - abs(noise.noise(Vector((q.x * 13 + q.y * 6, q.y * 11, 0.3)))) * 2.4)
        fine = (1 - abs(noise.noise(Vector((q.x * 24, q.y * 30 + q.x * 12, 4)))) * 2.2)
        dome = max(0, 1 - t ** 2.4)
        edge = min(1, (1 - t) / 0.12)
        z = 0.01 + 0.062 * dome * (1 + 0.6 * noise.noise(p * 9)) + (0.026 * max(0, ridge) + 0.008 * max(0, fine)) * edge * min(1, 0.2 + dome)
        if t > 0.93:  # hem turns down onto the desk
            z = max(0.003, z * (1 - ((t - 0.93) / 0.07) ** 2 * 0.9))
        return Vector((q.x, q.y, z))
    m.grid([[point(i, max(j, 0.02)) for i in range(n)] for j in range(rows + 1)], 'tint', cap='start')
    for _ in range(3):
        bmesh.ops.smooth_vert(m.bm, verts=m.bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    return m.finish(180)


def thicken(obj, t):
    mod = obj.modifiers.new('thick', 'SOLIDIFY')
    mod.thickness, mod.offset, mod.use_rim = t, 0, True
    bpy.context.scene.collection.objects.link(obj)
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.context.scene.collection.objects.unlink(obj)
    obj.modifiers.clear()
    old, obj.data = obj.data, me
    me.name = obj.name
    bpy.data.meshes.remove(old)


def garment(name, length):
    """Jacket hung over a chair back: closed over the shoulders, open towards the seat, sleeves at the sides."""
    top = 1.05  # a little above the chair back
    lean = lambda z: -0.243 - 0.13 * (z - 0.775)
    m = Model(name)
    n, rows = 110, 60

    def body(i, j):
        t = j / rows
        shoulder = min(1, t / 0.2)
        rise = math.sin(shoulder * math.pi / 2)
        z = top - 0.055 * (1 - math.cos(shoulder * math.pi / 2)) - length * max(0, t - 0.2) / 0.8
        w = 0.1 + 0.145 * rise + 0.012 * t
        d = 0.012 + 0.062 * rise + 0.016 * t
        gap = 0.12 + 0.5 * max(0, t - 0.12) ** 0.8  # the fronts fall open towards the hem
        a = gap + (2 * math.pi - 2 * gap) * i / n
        x, y = spow(math.cos(a), 0.75) * d, spow(math.sin(a), 0.75) * w
        hang = max(0, t - 0.15)
        fold = hang * (0.02 * math.sin(a * 7 + 0.6 + 2 * t) + 0.013 * math.sin(a * 12 + 3 * t) + 0.02 * noise.noise(Vector((a * 1.5, t * 1.5, length))))
        return Vector((lean(z) + x + fold * math.cos(a) + 0.35 * y * y, y + fold * 0.7 * math.sin(a), z + 0.012 * hang * math.sin(a * 3)))
    m.grid([[body(i, j) for i in range(n + 1)] for j in range(rows + 1)], 'tint', close_u=False)

    # 領子：沿著頸後立起再翻下
    for inner in (0, 1):
        ring = []
        for j in range(7):
            v = j / 6
            r = 0.012 * inner + 0.016 * v
            z = top + 0.035 - 0.05 * v if inner else top - 0.015 + 0.05 * v
            ring.append([Vector((lean(top) + (0.052 + r) * math.cos(a) * 1.0 + 0.01, (0.09 + r) * math.sin(a), z - 0.022 * math.cos(a) ** 2 * (1 if math.cos(a) > 0 else 0)))
                         for a in [0.5 + (2 * math.pi - 1.0) * i / 40 for i in range(41)]])
        m.grid(ring, 'tint', close_u=False)

    for s in (-1, 1):
        at = lambda y, z, dx=0: (lean(z) + dx, s * y, z)
        path = [at(0.15, top - 0.03), at(0.215, top - 0.065), at(0.268, top - 0.17, 0.005), at(0.283, top - 0.34, 0.015), at(0.272, top - 0.5, 0.035), at(0.268, top - 0.6, 0.05)]
        sweep(m, 'tint', path, [(0.1, 0.05), (0.145, 0.075), (0.14, 0.07), (0.125, 0.062), (0.11, 0.058), (0.1, 0.055)], side=Vector((1, 0, 0)), e=0.85, n=28, steps=11)
    obj = m.finish(180)

    def folds(p):
        low = min(1, max(0, (top - p.z) / 0.15))
        long = noise.noise(Vector((p.x * 14, p.y * 14, p.z * 4 + length)))
        cross = max(0, crease(Vector((p.x, p.y, p.z * 1.6 + p.y * 0.7)), 8, 4) - 0.78) * 4
        return low * (0.008 * long - 0.007 * cross + 0.0025 * noise.noise(p * 34))
    displaced(obj, folds)
    thicken(obj, 0.005)
    return obj


def build_all():
    models = [
        chair_leather(), mesh_chair('chairMesh'), mesh_chair('chairMeshHead', headrest=True),
        mesh_chair('chairExec', headrest=True, width=0.54, height=0.62, metal=True),
        back_cushion(), backpack(), backpack(flat=True), tote(), plastic_bag(), cloth_bag(), shop_bag(), torn_pack(),
        cloth_pile(), garment('garmentLong', 0.7), garment('garmentShort', 0.47),
    ]
    return {o.name: o for o in models}
