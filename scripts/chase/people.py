"""The rigged people of the office, modelled from code: four colleagues, the cleaner, the manager and the exterminator.

blender -b --factory-startup --python-exit-code 1 -P scripts/chase/people.py -- <out.glb> [name ...]

Every soft shape is a distance field (negative inside) that is meshed, thinned out and then pulled back onto the field,
which also gives the normals, so that a few thousand triangles look smooth. Blender axes: +X front, +Y the person's left,
+Z up, metres.
"""
import json
import re
import sys
from collections import namedtuple
from concurrent.futures import ThreadPoolExecutor
import bpy
import numpy as np
import openvdb
from mathutils import Vector
from mathutils.bvhtree import BVHTree

V3 = lambda *v: np.array(v, np.float32)
POOL = ThreadPoolExecutor(6)

# ------------------------------------------------------------------ skeleton

PARENTS = {
    'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'eyeL': 'head', 'eyeR': 'head',
    'shoulderL': 'chest', 'upperArmL': 'shoulderL', 'foreArmL': 'upperArmL', 'handL': 'foreArmL',
    'shoulderR': 'chest', 'upperArmR': 'shoulderR', 'foreArmR': 'upperArmR', 'handR': 'foreArmR',
    'thighL': 'hips', 'shinL': 'thighL', 'footL': 'shinL', 'thighR': 'hips', 'shinR': 'thighR', 'footR': 'shinR',
}
BONES = list(PARENTS)


Part = namedtuple('Part', 'material v t n colour kind thin', defaults=(False,))    # kind: how it is skinned; thin: throws no shade


def unit(v):
    return v / np.linalg.norm(v)


def skeleton(b):
    """Joint positions: name -> (head, tail)."""
    k = b['height'] / 1.74
    at = lambda x, y, z: V3(x * k, y, z * k)
    sh, hip = b['shoulder'], b['hip']
    upper, fore = unit(V3(0, .27, -.96)), unit(V3(.17, .18, -.95))
    shoulder = at(-.02, sh, 1.40)
    elbow = shoulder + upper * .30 * k
    wrist = elbow + fore * .257 * k
    knee, ankle = at(.008, hip + .004, .505), at(-.018, hip + .008, .10)
    eye = V3(*EYE) * .01 * b['face']['size'] + at(0, 0, 1.60)
    j = {
        'hips': (at(-.005, 0, .945), at(-.01, 0, 1.06)), 'spine': (at(-.01, 0, 1.06), at(-.015, 0, 1.20)),
        'chest': (at(-.015, 0, 1.20), at(-.022, 0, 1.455)), 'neck': (at(-.022, 0, 1.455), at(0, 0, 1.545)),
        'head': (at(0, 0, 1.545), at(0, 0, 1.73)), 'eyeL': (eye, eye + V3(.03, 0, 0)),
        'shoulderL': (at(-.005, .03, 1.415), shoulder), 'upperArmL': (shoulder, elbow), 'foreArmL': (elbow, wrist),
        'handL': (wrist, wrist + unit(V3(.10, .10, -.98)) * .09 * k),
        'thighL': (at(0, hip, .925), knee), 'shinL': (knee, ankle), 'footL': (ankle, at(.13, hip + .012, .03)),
    }
    for name in [n for n in j if n.endswith('L')]:
        j[name[:-1] + 'R'] = tuple(p * V3(1, -1, 1) for p in j[name])
    return j


def armature(name, joints):
    data = bpy.data.armatures.new(name + '_rig')
    rig = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for bone in BONES:
        e = data.edit_bones.new(bone)
        e.head, e.tail = (Vector(p.tolist()) for p in joints[bone])
        if PARENTS[bone]:
            e.parent = data.edit_bones[PARENTS[bone]]
        # Local X is the person's right in every bone: a positive turn about it swings a limb forward
        y = (e.tail - e.head).normalized()
        e.align_roll(Vector((0, -1, 0)).cross(y))
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


# ------------------------------------------------------------------ fields

def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def spline(xs, ys, x):
    """Monotone cubic through the points, constant outside."""
    xs, ys = np.asarray(xs, np.float32), np.asarray(ys, np.float32)
    h, d = np.diff(xs), np.diff(ys) / np.diff(xs)
    m = np.zeros_like(ys)
    same = d[1:] * d[:-1] > 0
    m[1:-1][same] = 2 * (d[1:] * d[:-1])[same] / (d[1:] + d[:-1])[same]
    m[0], m[-1] = d[0], d[-1]
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(h) - 1)
    t = np.clip((x - xs[i]) / h[i], 0, 1).astype(np.float32)
    return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h[i] * m[i] + t * t * (3 - 2 * t) * ys[i + 1]
            + t * t * (t - 1) * h[i] * m[i + 1])


def linear(hexa):
    c = np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def dot(a, b):
    return np.einsum('ij,j->i', a, np.asarray(b, a.dtype))


def capsule(p, a, b, ra, rb=None):
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    rb = ra if rb is None else rb
    ab = b - a
    h = np.clip(dot(p - a, ab) / float(ab @ ab), 0, 1)
    return np.linalg.norm(p - a - h[:, None] * ab, axis=1) - (ra + (rb - ra) * h)


def tube(p, points, radii, k=0):
    """Round bar through points; a single radius or one per point."""
    radii = np.broadcast_to(radii, len(points))
    d = capsule(p, points[0], points[1], radii[0], radii[1])
    for i in range(1, len(points) - 1):
        e = capsule(p, points[i], points[i + 1], radii[i], radii[i + 1])
        d = smin(d, e, k) if k else np.minimum(d, e)
    return d


def ellipsoid(p, c, r):
    q = p - np.asarray(c, np.float32)
    r = np.asarray(r, np.float32)
    k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def dent(p, points, width, depth):
    """Soft groove (or ridge, with a negative depth) along a line, to be added to a field."""
    return depth * np.exp(-(tube(p, points, 0) / width) ** 2)


def loft(x, y, z, rows):
    """Stack of rounded sections along z. Rows: z, centre x, radius towards +x, towards -x, half width, roundness (2 = ellipse)."""
    t, *columns = np.array(rows, np.float32).T
    cx, front, back, ry, e = (spline(t, c, z) for c in columns)
    u = x - cx
    rx = np.where(u > 0, front, back)
    X, Y = np.abs(u) / rx + 1e-4, np.abs(y) / ry + 1e-4
    k0 = (X ** e + Y ** e) ** (1 / e)
    d = (k0 - 1) / (np.hypot(X ** (e - 1) / rx, Y ** (e - 1) / ry) * k0 ** (1 - e))
    return np.maximum(d, np.maximum(t[0] - z, z - t[-1]))


def gradient(f, p, e=4e-4):
    return np.stack([f(p + e * axis) - f(p - e * axis) for axis in np.eye(3, dtype=np.float32)], 1) / (2 * e)


def unit_rows(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)


def sample(f, points, chunk=60000):
    """f over many points, on a few threads (numpy lets go of the interpreter lock)."""
    if len(points) <= chunk:
        return f(points)
    return np.concatenate(list(POOL.map(f, np.array_split(points, -(-len(points) // chunk)))))


def mesh_field(f, lo, hi, h, block=8):
    """Quads of the zero surface. Only blocks that the surface can pass through are sampled."""
    lo = np.asarray(lo, np.float32)
    n = np.ceil((np.asarray(hi) - lo) / (h * block)).astype(int)
    grid = lambda m: np.stack(np.meshgrid(*[np.arange(c) for c in m], indexing='ij'), -1).reshape(-1, 3)
    blocks = grid(n)
    size = block * h
    d = sample(f, (lo + (blocks + .5) * size).astype(np.float32))
    hit = blocks[np.abs(d) < size * 1.6]
    a = (np.sign(d).reshape(n).astype(np.float32) * size).repeat(block, 0).repeat(block, 1).repeat(block, 2)
    index = (hit[:, None] * block + grid((block,) * 3)[None]).reshape(-1, 3)
    a[index[:, 0], index[:, 1], index[:, 2]] = sample(f, (lo + index * h).astype(np.float32))
    vdb = openvdb.FloatGrid(size)
    vdb.copyFromArray(a)
    v, q = vdb.convertToQuads(isovalue=0)
    return lo + v.astype(np.float32) * h, q.astype(np.int32)


def project(f, v, steps=2):
    for _ in range(steps):
        g = sample(lambda p: gradient(f, p), v)
        v = v - g * np.clip(sample(f, v) / np.maximum((g * g).sum(1), .05), -.003, .003)[:, None]
    return v


def decimate(v, faces, target, symmetric=False, fine=None):
    """fine: 0..1 per vertex, where to keep more triangles."""
    me = bpy.data.meshes.new('tmp')
    me.from_pydata(v, [], faces)
    ob = bpy.data.objects.new('tmp', me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1, target / (len(faces) * (faces.shape[1] - 2)))
    m.use_collapse_triangulate = True
    m.use_symmetry, m.symmetry_axis = symmetric, 'Y'
    if fine is not None:
        group = ob.vertex_groups.new(name='w')
        level = np.round(1 - .9 * fine, 1)
        for w in np.unique(level):
            group.add(np.flatnonzero(level == w).tolist(), float(w), 'REPLACE')
        m.vertex_group, m.vertex_group_factor = 'w', .02
    v, t = arrays(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return v, t


def arrays(me):
    me.calc_loop_triangles()
    v, t = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.loop_triangles) * 3, np.int32)
    me.vertices.foreach_get('co', v)
    me.loop_triangles.foreach_get('vertices', t)
    return v.reshape(-1, 3), t.reshape(-1, 3)


def solid(f, lo, hi, h, target, symmetric=False, hidden=None, fine=None, loops=()):
    """Field -> thinned triangle mesh (vertices, triangles, normals); triangles wholly inside `hidden` are left out first.
    loops: functions whose zero line gets a row of edges, to keep the shade of a hem at the hem."""
    v, q = mesh_field(f, lo, hi, h)
    v = project(f, v)
    if hidden:
        v, q = drop(v, q, sample(hidden, v) < 0)
    v, t = decimate(v, q, target, symmetric, fine(v) if fine else None)
    for loop in loops:
        v, t, _ = split(v, t, loop(v))
    t = t[np.sort(np.unique(np.sort(t, 1), axis=0, return_index=True)[1])]
    v = project(f, v)
    return v, t, unit_rows(sample(lambda p: gradient(f, p), v))


def drop(v, faces, gone):
    """Without the faces whose corners are all gone."""
    faces = faces[~gone[faces].all(1)]
    used, index = np.unique(faces, return_inverse=True)
    return v[used], index.reshape(faces.shape).astype(np.int32)


def split(v, t, value):
    """Cut the triangles along value = 0, for clean borders between colours. Returns vertices, triangles and which are inside (< 0)."""
    v, value = v.copy(), value.copy()
    e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0)
    e = e[value[e[:, 0]] * value[e[:, 1]] < 0]
    for i, j in e:                                                  # pull corners that nearly lie on the line onto it
        if value[i] * value[j] < 0:
            f = value[i] / (value[i] - value[j])
            if f < .22 or f > .78:
                n, m = (i, j) if f < .5 else (j, i)
                v[n] += (v[m] - v[n]) * min(f, 1 - f)
                value[n] = 0
    side = np.sign(value)[t]
    mixed = (side.min(1) < 0) & (side.max(1) > 0)
    extra, cuts, triangles, inside = [], {}, [], []
    for tri in t[mixed]:
        rings = {-1: [], 1: []}
        for i, j in zip(tri, np.roll(tri, -1)):
            for s in rings:
                if value[i] * s >= 0:
                    rings[s].append(i)
            if value[i] * value[j] < 0:
                key = (min(i, j), max(i, j))
                if key not in cuts:
                    cuts[key] = len(v) + len(extra)
                    extra.append(v[i] + (v[j] - v[i]) * value[i] / (value[i] - value[j]))
                for ring in rings.values():
                    ring.append(cuts[key])
        for s, ring in rings.items():
            for k in range(1, len(ring) - 1):
                triangles.append((ring[0], ring[k], ring[k + 1]))
                inside.append(s < 0)
    if not extra and not triangles:
        return v, t, side.max(1) <= 0
    v = np.concatenate([v, np.array(extra, np.float32).reshape(-1, 3)])
    return v, np.concatenate([t[~mixed], np.array(triangles, np.int32)]), np.concatenate([side[~mixed].max(1) <= 0, inside])


def pick(v, t, *more):
    """The triangles t with only the vertices they use."""
    used, index = np.unique(t, return_inverse=True)
    return (v[used], index.reshape(t.shape).astype(np.int32), *(x[used] for x in more))


def vertex_normals(v, t):
    n = np.zeros((len(v), 3))
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for k in range(3):
        np.add.at(n, t[:, k], f)
    return unit_rows(n).astype(np.float32)


def sheet(points, closed=False):
    """Triangles of a grid of points [rows][columns]; closed: the last column joins the first."""
    points = np.asarray(points, np.float32)
    r, c = points.shape[:2]
    i, j = (x.ravel() for x in np.meshgrid(np.arange(r - 1), np.arange(c if closed else c - 1), indexing='ij'))
    a, b = i * c + j, i * c + (j + 1) % c
    return points.reshape(-1, 3), np.concatenate([np.stack([a, b, b + c], 1), np.stack([a, b + c, a + c], 1)]).astype(np.int32)


def bar(points, radius, sides=6, flat=1, up=None):
    """Mesh of a round or flattened bar along a line, closed at the ends. radius: one or per point; flat: thickness / width."""
    points = np.asarray(points, np.float32)
    radius = np.broadcast_to(radius, len(points))
    tangent = unit_rows(np.gradient(points, axis=0))
    up = np.broadcast_to(V3(0, 0, 1) if up is None else up, points.shape)
    side = unit_rows(np.cross(tangent, up))
    up = np.cross(side, tangent)
    angle = np.arange(sides) * 2 * np.pi / sides
    rings = points[:, None] + radius[:, None, None] * (side[:, None] * np.cos(angle)[None, :, None] + flat * up[:, None] * np.sin(angle)[None, :, None])
    v, t = sheet(rings, True)
    ends = [(0, (i + 1), i) for i in range(1, sides - 1)]
    last = len(v) - sides
    return v, np.concatenate([t[:, ::-1], [(a, c, b) for a, b, c in ends], [(last + a, last + b, last + c) for a, b, c in ends]]).astype(np.int32)


def lathe(centre, axis, profile, sides=20):
    """Turned around an axis. profile: (height along the axis, radius) from one end to the other."""
    axis = unit(np.asarray(axis, float))
    u = unit(np.cross(axis, V3(0, 0, 1) if abs(axis[2]) < .9 else V3(0, 1, 0)))
    w = np.cross(axis, u)
    a = np.arange(sides) * 2 * np.pi / sides
    way = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w
    return sheet([np.asarray(centre, float) + axis * h + way * max(r, .01) for h, r in profile], True)


def emblem(centre, n, up, r):
    """A roach with a line through it: [(vertices, triangles, colour)] on a surface with the normal n. The legs have two
    tones, and not only for the look: models.mjs leaves alone what changes its colour within a triangle."""
    n = unit(np.asarray(n, float))
    side = unit(np.cross(np.asarray(up, float), n))
    up = np.cross(n, side)
    at = lambda x, y, z=.0: np.asarray(centre, float) + r * (side * x + up * y) + n * z
    a = np.linspace(0, 2 * np.pi, 25)
    red, dark, stripes = (.72, .03, .03), (.09, .035, .015), np.array([(.5, .24, .09), (.04, .015, .01)] * 2 * 3, np.float32)
    disc = lathe(centre, n, ((-.15, r), (.12, r), (.16, .96 * r), (.16, 0)), 24)
    body, t = ball(10, 5)
    body = np.asarray(centre, float) + n * .2 + r * (body[:, [1]] * .29 * side + body[:, [0]] * .56 * up) + n * body[:, [2]] * .22
    out = [(*disc, (.92, .9, .82)), (body, t[:, ::-1], dark)]
    for x, y, e in ((1, .28, .5), (1, 0, .06), (1, -.24, -.5), (-1, .28, .5), (-1, 0, .06), (-1, -.24, -.5)):
        out.append((*bar([at(x * .15, y, .25), at(x * .46, (y + e) / 2 + .04, .3), at(x * .6, e, .25)], .065 * r, 4), stripes))
    for x in (1, -1):
        out.append((*bar([at(x * .08, .42, .25), at(x * .22, .68, .3), at(x * .42, .76, .25)], .05 * r, 4), stripes))
    out.append((*bar([at(np.cos(k) * .92, np.sin(k) * .92, .2) for k in a], .11 * r, 5), red))
    out.append((*bar([at(-.64, .64, .45), at(.64, -.64, .45)], .1 * r, 5), red))
    return out


# ------------------------------------------------------------------ head

# Shape of a face, as factors or centimetres; each person overrides some of it
FACE = dict(size=1.03, width=1, jaw=1, chin=1, chin_out=0, brow=1, nose=1, nose_width=1, bridge=0, lips=1, mouth=2.45, smile=.28,
            eye=1.5, open=1, tilt=3, fold=.09, cheek=1, neck=5.5, adam=.3, ears=.95, lashes=0, brows=1, brow_z=0, brow_in=.1, blush=.5, beard=0)
EYE = (7.55, 3.2, 0)  # centre of the left eyeball, head coordinates (cm, origin between the ears at eye level)
LID_U = (-62, -48, -28, -5, 18, 42, 64)
LID_TOP = (-7, 10, 22, 27.5, 26, 16, 3)
LID_LOW = (-7, -13, -18.5, -21, -20.5, -13, 3)


HAIR_LOCKS = {
    'part': [([(9.6, 3.2, 8.6), (11.4, 1.6, 9.9), (11.3, -1.2, 9.8), (9.6, -3.6, 8.9), (7.0, -5.6, 7.9)], 1.05), ([(8.0, 3.4, 10.0), (9.9, 1.5, 11.6), (9.8, -1.5, 11.7), (7.8, -4.2, 10.6), (5.0, -6.3, 8.9)], 1.05),
             ([(10.0, 1.8, 7.9), (11.3, .2, 8.4), (10.9, -2.2, 8.1), (9.3, -4.2, 7.0)], .7)],
    'bob': [([(7.0, 2.6, 11.0), (9.8, .4, 9.6), (10.4, -2.2, 7.0), (9.2, -4.9, 3.6), (7.4, -6.6, -.6), (6.6, -7.3, -4)], 1.15), ([(5.0, 2.6, 12.2), (8.4, -.6, 11.0), (9.4, -3.8, 8.0), (8.0, -6.4, 3.8), (6.2, -7.8, -1), (5.6, -8.0, -6)], 1.2),
            ([(7.0, 2.8, 11.0), (9.2, 4.0, 8.8), (9.0, 5.5, 5.2), (7.8, 6.8, 1), (6.6, 7.5, -4)], 1.1), ([(5.0, 2.8, 12.0), (7.6, 5.0, 9.6), (7.4, 6.9, 5.0), (6.2, 7.9, 0), (5.4, 8.1, -6)], 1.15)],
    # Seven long ones from the left side, laid over the top
    'bald': [([(x - .6, 7.6, 5.0), (x, 5.6, 9.2), (x + .5, 1.6, 11.8), (x + .7, -2.6, 11.6), (x + .5, -6.4, 8.2)], .5) for x in (4.6, 3.3, 2.0, .7, -.6, -1.9, -3.2)],
}


def mirror(q):
    return np.stack([q[:, 0], np.abs(q[:, 1]), q[:, 2]], 1)


class Head:
    """Head and neck. Works in centimetres around the point between the ears at eye level."""

    def __init__(self, b, joints):
        self.f = {**FACE, **b['face']}
        self.scale = .01 * self.f['size']
        self.origin = (joints['eyeL'][0] - V3(*EYE) * self.scale) * V3(1, 0, 1)
        self.teeth = None

    def local(self, p):
        return ((p - self.origin) / self.scale).astype(np.float32)

    def world(self, q):
        return (np.asarray(q, np.float32) * self.scale + self.origin).astype(np.float32)

    def lids(self, u):
        """Edges of the eye opening: elevation (degrees) over the angle u from the nose side outwards."""
        f = self.f
        slant = f['tilt'] * u / 64
        return spline(LID_U, LID_TOP, u) * f['open'] + slant, spline(LID_U, LID_LOW, u) * f['open'] ** .5 + slant

    def skull(self, q):
        """Without eyes, lips and ears: what hair and brows lie on."""
        f = self.f
        x, y, z = q.T
        w, j, c, o = f['width'], f['jaw'], f['chin'], f['chin_out']
        d = ellipsoid(q, (.5, 0, 4.1), (9.5, 7.55 * w, 7.8))
        face = loft(x, y, z, [
            (-11.3, 6.6 + o, 1.8, 1.9, 1.3 * c, 2), (-10.0, 5.9 + o, 3.5, 3.0, 2.6 * c, 2.0),
            (-8.4, 4.6, 4.5, 3.6, 4.0 * j, 2.05), (-6.6, 3.2, 6.1, 3.9, 5.0 * j, 2.05), (-4.6, 2.6, 6.85, 4.3, 5.95 * w, 2.1),
            (-2.2, 2.5, 7.0, 5, 6.5 * w, 2.15), (0, 2.5, 6.8, 6, 6.75 * w, 2.15), (2.4, 2.5, 7.3, 6, 6.8 * w, 2.1), (8.5, 1.5, 3, 3, 3, 2)])
        d = smin(d, face, 2.2)
        m = mirror(q)
        d = smin(d, capsule(m, (.8, 4.75 * j, -5.9), (7.0, 1.3 * c, -10.0), 1.0, 1.25), 1.8)             # jaw line
        d = smin(d, ellipsoid(q, (7.85 + o, 0, -9.9), (1.9, 1.9 * c, 1.4)), 1.3)                         # chin
        d = smin(d, ellipsoid(q, (7.3, 0, -6.6), (2.45, 3.0, 2.5)), 1.6)                                 # muzzle
        d = smin(d, ellipsoid(m, (6.1, 4.0, -2.7), (2.5, 2.1, 1.8 * f['cheek'])), 2.1)                 # cheek
        return smin(d, capsule(m, (8.45, 1.2, 1.85), (6.5, 5.0, 2.1), .95 * f['brow'], .8 * f['brow']), 1.5)   # brow ridge

    def eye_sockets(self, q, d):
        f, r = self.f, self.f['eye']
        m = mirror(q)
        d = smax(d, -ellipsoid(m, (10.35, 3.35, .15), (1.9, 2.2, 1.45)), 1.5)
        e = m - V3(*EYE)
        dist = np.linalg.norm(e, axis=1)
        u = np.degrees(np.arctan2(e[:, 1], e[:, 0]))
        v = np.degrees(np.arcsin(np.clip(e[:, 2] / np.maximum(dist, 1e-3), -1, 1)))
        top, low = self.lids(u)
        ends = step(-66, -45, u) * step(72, 50, u)
        fold = f['fold'] * np.exp(-((v - top - 11) / 3.2) ** 2) * ends                                  # crease over the lid
        bag = .05 * np.exp(-((v - low + 16) / 5) ** 2) * ends
        d = smin(d, dist - (r + .17) + fold + bag, .55)
        arc = np.radians(np.maximum(v - top, low - v)) * r
        arc = np.maximum(arc, np.radians(np.abs(u - 3) - 60) * r)
        opening = np.maximum(np.maximum(arc, r - .14 - dist), dist - r - .7)
        return smax(d, -opening, .09)

    def nose(self, q, d):
        f = self.f
        n, w, b = f['nose'], f['nose_width'], f['bridge']
        m = mirror(q)
        d = smin(d, tube(q, [(8.9 + b, 0, 1.6), (9.75 + b, 0, -.7), (10.7 + .6 * b + .4 * (n - 1), 0, -2.9)], (.5, .5, .62), .8), 1.3)
        d = smin(d, ellipsoid(q, (10.75 + .9 * (n - 1), 0, -3.6), (.92, .88 * w, .76)), .7)              # tip
        d = smin(d, ellipsoid(m, (9.95, 1.02 * w, -3.95), (1.1, .68, .62)), .55)                         # wings
        d = d + dent(m, [(10.6, 1.35 * w, -3.0), (9.7, 1.95 * w, -3.5), (9.3, 1.95 * w, -4.4)], .3, .1)
        return smax(d, -ellipsoid(m, (10.55, .5 * w, -4.45), (.52, .26, .42)), .15)                        # nostrils

    def lips(self, q):
        """Upper and lower lip as bars that follow the curve of the teeth, and the line between them."""
        f = self.f
        half, full = f['mouth'], f['lips']
        m = mirror(q)
        knots, t = (0, .18, .42, .72, 1.02), np.linspace(0, 1.02, 9)
        at = lambda *values: spline(knots, values, t) * full
        line = self.mouth_line
        if self.teeth is None:                                      # where the face is behind the middle of the mouth
            self.teeth = np.linspace(0, 1.1, 12), self.on(self.base, np.linspace(0, 1.1, 12) * half, line(np.linspace(0, 1.1, 12)))[:, 0]
        front = lambda t: np.interp(t, *self.teeth)
        lip = lambda out, z, r: tube(m, np.stack([front(t) + spline(knots, out, t) * (.5 + .5 * full) - r, t * half, line(t) + z], 1).astype(np.float32), r, .12)
        upper = lip((.34, .33, .28, .18, .05), at(.34, .42, .32, .16, .0), spline(knots, (.36, .38, .35, .25, .08), t) * (.6 + .4 * full))
        lower = lip((.36, .35, .29, .17, .04), -at(.50, .49, .40, .22, .0), spline(knots, (.50, .49, .42, .26, .08), t) * (.6 + .4 * full))
        t = np.linspace(0, 1.05, 8)
        return upper, lower, np.stack([front(t) + .1, t * half, line(t)], 1).astype(np.float32), m

    def mouth_line(self, t):
        return -6.75 + self.f['smile'] * t ** 2.4 - .07 * np.exp(-(t / .2) ** 2)

    def mouth_outline(self, q):
        f, t = self.f, np.abs(q[:, 1]) / self.f['mouth']
        knots = (0, .18, .42, .72, 1.0)
        z = q[:, 2] - self.mouth_line(t)
        high, low = spline(knots, (.50, .62, .50, .27, 0), t) * f['lips'], spline(knots, (.84, .82, .68, .36, 0), t) * f['lips']
        return np.maximum(np.maximum(z - high, -low - z), 7 - q[:, 0]) + .8 * step(.97, 1.3, t)

    def base(self, q):
        return self.nose(q, self.eye_sockets(q, self.skull(q)))

    def skin(self, q):
        f = self.f
        d = self.base(q)
        upper, lower, line, m = self.lips(q)
        w = f['nose_width']
        d = d + dent(q, [(10.4, 0, -4.8), (10.5, 0, -6.0)], .3, .09)                                    # philtrum
        d = d + dent(m, [(10.1, 0, -8.3), (9.2, 1.6, -8.1)], .55, .16)                                  # under the lower lip
        d = d + dent(m, [(9.5, 2.1 * w, -4.3), (9.2, 2.9, -5.4), (8.6, 3.45, -6.6)], .55, .07)          # fold from nose to mouth
        d = smin(smin(d, upper, .3), smin(d, lower, .35), .05)
        d = d + dent(m, line, .1, .17) + dent(m, [line[-1], line[-1] + V3(-.1, .12, .03)], .28, .12)
        d = smin(d, self.ear(m), .35)
        return smin(d, self.neck(q), 1.3)

    def ear(self, m):
        """m: mirrored to the left side. Ear coordinates: a forward, b up, c out of the head."""
        k = self.f['ears']
        o = m - V3(.15, 7.0 * self.f['width'], -1.1)
        out = unit(V3(-.36, 1, .10))
        fwd = unit(V3(1, .36, -.16) - out * float(V3(1, .36, -.16) @ out))
        up = np.cross(fwd, out)
        up = up * np.sign(up[2])
        e = np.stack([o @ fwd, o @ up, o @ out], 1) / k
        rim = [(.75, -.25, .05), (1.25, .9, .35), (1.05, 2.1, .6), (.1, 2.85, .75), (-1.0, 2.35, .8), (-1.5, 1.0, .8), (-1.3, -.5, .65), (-.75, -1.6, .45), (-.1, -2.3, .3)]
        d = ellipsoid(e, (-.1, .3, .05), (1.5, 2.55, .38))
        d = smin(d, tube(e, [V3(*p) for p in rim], (.16, .22, .25, .26, .26, .25, .23, .24, .3), .2), .22)
        d = smin(d, ellipsoid(e, (.2, -2.25, .15), (.62, .72, .3)), .4)
        d = smin(d, tube(e, [V3(-.35, 1.7, .5), V3(-.75, .6, .62), V3(-.6, -.6, .55), V3(.1, -1.35, .35)], (.14, .2, .2, .18), .15), .22)
        d = smax(d, -ellipsoid(e, (.15, -.25, .55), (.62, .95, .62)), .2)
        return smin(d, ellipsoid(e, (.95, -.55, .25), (.3, .5, .32)), .25) * k

    def neck(self, q):
        f, r = self.f, self.f['neck'] / self.f['size']
        x, y, z = q.T
        d = loft(x, y, z, [(-27, -3.4, 1.10 * r, 1.15 * r, 1.25 * r, 2), (-19, -2.8, 1.02 * r, 1.12 * r, 1.08 * r, 2), (-15, -2.0, 1.0 * r, 1.05 * r, r, 2),
                           (-11, -1.2, .98 * r, 1.03 * r, .97 * r, 2), (-7, -.6, .95 * r, 1.05 * r, .96 * r, 2), (-2, -.3, .6 * r, .9 * r, .8 * r, 2), (1, .2, 1, 1, 1, 2)])
        d = smin(d, capsule(mirror(q), (-1.9, .9 * r, -3.6), (3.0, 1.3, -18.2), .14 * r, .13 * r), 1.5)                     # the muscle from ear to collar bone
        if f['adam']:
            d = smin(d, ellipsoid(q, (4.6, 0, -12.6), (.9, .7, 1.1)) + .35 - f['adam'], 1.0)
        return d

    def field(self, p):
        return self.skin(self.local(p)) * self.scale

    # ---- hair

    def hairline(self, q, line):
        """Roughly the distance below the hairline (negative: hair). line: height over the angle from the front (0) to the nape (180)."""
        angle = np.degrees(np.arctan2(np.abs(q[:, 1]), q[:, 0] - .5))
        xs, zs = np.array(line, np.float32).T
        slope = (spline(xs, zs, angle + 2) - spline(xs, zs, angle - 2)) / (4 * .14)
        return (spline(xs, zs, angle) - q[:, 2]) / np.sqrt(1 + slope ** 2)

    @staticmethod
    def locks(u, q, seed, wander=1.1):
        """Relief of strands lying side by side along u (locks per unit): 0 in the gaps, 1 on top."""
        a = np.abs(np.sin(np.pi * u + wander * noise(q, 7, seed)))
        b = np.abs(np.sin(np.pi * u * 2.3 + 1.6 * wander * noise(q, 5, seed + 1)))
        return .68 * a ** .75 + .32 * b ** .8

    def hair(self, q):
        d = getattr(self, 'hair_' + self.f['hair'])(q)
        return d if self.f['hair'] == 'bob' else smax(d, .2 - self.ear(mirror(q)), .2)

    def scalp(self, q):
        return smin(self.skull(q), self.neck(q), 1.6)

    def hair_part(self, q):
        """Short sides, longer on top, combed over from a parting on the left."""
        x, y, z = q.T
        d = self.scalp(q)
        top = step(4.5, 8.5, z + .10 * np.maximum(-x, 0))
        side = y - 3.9 + .05 * x
        rise = spline((-9, -3, 3, 8, 10.5), (1.1, 1.8, 2.5, 3.0, 2.3), x) * (1 - .35 * step(-3, -7.5, side))
        thick = .7 + .6 * step(-5, 4, z) + (rise - 1.2) * top * step(.1, -2.2, side) + .15 * top
        u = np.where(side < 0, .34 * x + .15 * z + .035 * side * side * .6, .5 * (.75 * x + .55 * z))
        cut = self.hairline(q, ((0, 6.9), (25, 7.3), (40, 7.5), (52, 5.4), (61, 2.6), (69, .6), (75, -2.4), (83, -2.0), (91, 2.6), (118, 2.2), (130, -2.4), (145, -5.8), (180, -6.4)))
        relief = 1 - self.locks(u, q, 11)
        cut = cut + .5 * relief
        d = d - thick * (.45 + .55 * step(0, -2.6, cut)) + .55 * relief * (.35 + .65 * top)
        d = d + .5 * np.exp(-(side / .35) ** 2) * top * step(-8, -4, x)
        return smax(d, cut, .45)

    def hair_crew(self, q):
        x, y, z = q.T
        d = self.scalp(q)
        top = step(4.0, 8.0, z)
        thick = .36 + .2 * step(-3, 4, z) + .75 * top + .35 * top * step(4, 9.5, x)
        cut = self.hairline(q, ((0, 7.3), (26, 7.5), (40, 7.3), (50, 5.5), (59, 3.0), (67, 1.2), (74, -1.6), (83, -1.4), (91, 2.6), (118, 2.2), (130, -2.0), (145, -4.6), (180, -5.2)))
        d = d - thick * (.6 + .4 * step(0, -2.4, cut)) + .28 * (1 - self.locks(.42 * x + .1 * y, q * V3(1, 1.5, 1), 21, 1.9)) * top
        return smax(d, cut, .3)

    def hair_capped(self, q):
        """Short, and nothing of it under the cap, where it would only come through."""
        return smax(self.hair_crew(q), q[:, 2] - 6 - .13 * q[:, 0], .4)

    def hair_bob(self, q):
        x, y, z = q.T
        d = loft(x, y, z, [(-10.5, -1.6, 7.6, 7.6, 7.3, 2.2), (-9, -1.5, 8.4, 8.3, 8.2, 2.2), (-6, -1.3, 8.8, 9.2, 8.95, 2.2), (-1, -.9, 9.0, 10.0, 9.05, 2.15), (4, -.3, 10.0, 10.4, 8.95, 2.1),
                           (8, 0, 9.5, 9.6, 8.1, 2.05), (11, .2, 7.0, 7.6, 6.1, 2), (12.9, .3, 3.9, 4.6, 3.4, 2), (13.7, .3, 1.5, 1.8, 1.3, 2)])
        side = y - 2.6
        around = np.arctan2(y - 1.2 * step(6, 12, z), x + .5)
        d = d + .5 * (1 - self.locks(around * 4.5, q * V3(1, 1, .35), 31, .7)) * (.5 + .5 * step(2, -6, z)) * step(1.5, 6, np.hypot(x + .5, y))
        d = d + .5 * np.exp(-(side / .35) ** 2) * step(8, 10, z) * step(-7, -2, x)                         # parting
        face = np.sqrt((y / 6.15) ** 2 + ((z + 3.6) / spline((-9, 9), (11.3, 10.1), y)) ** 2)
        opening = np.maximum((face - 1) * 6, 3.4 + .16 * np.maximum(-z, 0) - x)
        d = smax(d, -opening, 1.0)
        room = np.maximum(loft(x, y, z, [(-12, -1.2, 7, 6.0, 5.9, 2.2), (-6, -1.1, 7, 7.4, 7.2, 2.2), (-2, -.8, 6, 7.6, 7.2, 2.2), (1, -.4, 3, 4, 4, 2)]), z - 1)
        return smax(d, -room, .5)

    def hair_tail(self, q):
        """Combed back tightly into a pony tail."""
        x, y, z = q.T
        d = self.scalp(q)
        tie = V3(-8.9, 0, 6.2)
        around = np.arctan2(y, z - tie[2] + .35 * (x - tie[0]))
        cut = self.hairline(q, ((0, 7.1), (25, 7.0), (45, 6.2), (56, 4.2), (64, 1.6), (71, -.4), (77, -1.8), (84, -1.0), (91, 2.9), (118, 2.6), (130, -1.6), (145, -4.6), (180, -5.4)))
        near = np.linalg.norm(q - tie, axis=1)
        d = d - .75 - .5 * step(3, 9, z) + .42 * (1 - self.locks(around * 3.4, q * V3(.4, 1, 1), 41, .6)) * step(0, 5, near)
        d = smax(d, cut, .7)
        line = [V3(-8.3, 0, 6.2), V3(-10.6, 0, 6.9), V3(-12.6, 0, 5.4), V3(-13.6, 0, 1.5), V3(-13.4, 0, -4), V3(-12.2, 0, -9), V3(-11.4, 0, -12)]
        at = np.r_[0, np.cumsum([np.linalg.norm(b - a) for a, b in zip(line, line[1:])])]
        tail, s = limb(q * V3(1, .9, 1), line, at, (1.3, 1.0, 1.9, 2.5, 2.35, 1.5, .15))
        ring = np.arctan2(y, x - np.interp(s, at, [p[0] for p in line]) + .3 * (z - np.interp(s, at, [p[2] for p in line])))
        tail = tail + .5 * (1 - self.locks(ring * 1.6 + .03 * s, q * V3(.5, .5, .3), 51, .8)) * step(1.5, 6, s)
        return smin(d, tail, .5)

    def hair_perm(self, q):
        """Short and permed: a cap of round curls that covers half of the ears."""
        z = q[:, 2]
        d = self.scalp(q)
        cut = self.hairline(q, ((0, 6.9), (25, 6.6), (42, 5.2), (55, 3.0), (65, .2), (74, -2.4), (83, -2.6), (95, -.6), (118, -1.0), (130, -4.6), (145, -7.2), (180, -7.8)))
        w = q + .5 * np.stack([noise(q, 6, 61), noise(q, 6, 62), noise(q, 6, 63)], 1)
        curls = np.abs(np.sin(1.5 * w[:, 0]) * np.sin(1.5 * w[:, 1] + .8) + np.sin(1.5 * w[:, 1]) * np.sin(1.5 * w[:, 2] + .4) + np.sin(1.5 * w[:, 2]) * np.sin(1.5 * w[:, 0] + 1.9))
        d = d - (1.5 + .7 * step(0, 9, z)) * (.55 + .45 * step(0, -2.2, cut)) - .95 * np.minimum(curls, 1.2) + .5
        return smax(d, cut - .6 * curls, .7)

    def hair_slick(self, q):
        """Combed back with a lot of wax; the temples have gone a long way up."""
        x, y, z = q.T
        d = self.scalp(q)
        top = step(4.5, 9, z)
        cut = self.hairline(q, ((0, 8.4), (14, 8.8), (30, 10.0), (43, 8.2), (53, 4.4), (62, 2.0), (70, -.4), (76, -2.2), (83, -1.6), (91, 2.6), (118, 2.2), (130, -2.4), (145, -5.6), (180, -6.2)))
        relief = 1 - self.locks(.62 * y + .05 * x, q * V3(.25, 1, .6), 81, .5)
        d = d - (.5 + .25 * step(-4, 4, z) + .75 * top * step(-9, 4, x)) * (.5 + .5 * step(0, -2.2, cut)) + .34 * relief * (.3 + .7 * top)
        return smax(d, cut, .4)

    def hair_bald(self, q):
        """What is left of it: a ring from ear to ear."""
        x, y, z = q.T
        d = self.scalp(q)
        cut = self.hairline(q, ((0, 14), (48, 14), (58, 7), (65, 2.2), (72, -.6), (78, -2.0), (84, -1.2), (91, 2.6), (118, 2.2), (130, -2.6), (145, -5.6), (180, -6.2)))
        d = d - .85 * (.5 + .5 * step(0, -2, cut)) * step(7.2, 3.5, z + .12 * x) + .3 * (1 - self.locks(.5 * x + .5 * z, q, 91, 1.2))
        return smax(smax(d, cut, .4), z + .12 * x - 6.2, .6)

    def strand(self, points, width, seed=0, flat=.4, over=None):
        """One loose lock, thick in the middle. over: what it lies on, if not on the hair."""
        over = over or self.hair
        points = np.asarray(points, np.float32)
        t = np.linspace(0, len(points) - 1, 9)
        line = np.stack([spline(np.arange(len(points)), points[:, i], t) for i in range(3)], 1)
        radius = width * np.array([.35, .8, 1, 1, .95, .85, .65, .4, .06])
        for _ in range(4):                                          # half sunk into the hair, never under it
            n = unit_rows(gradient(over, line, .1))
            line = line + n * np.clip(radius * flat * .45 - over(line), -1 if over is not self.hair else -.15, 1)[:, None]
        v, tri = bar(line, radius, 6, flat, unit_rows(line))
        return Part('hair', self.world(v), tri, vertex_normals(v, tri), np.ones((len(v), 3)), 'head')

    def hair_mesh(self, target):
        f = lambda p: self.hair(self.local(p)) * self.scale
        scalp = lambda p: (self.skull(self.local(p)) + .25) * self.scale
        v, t, n = solid(f, self.world((-16.5, -10.5, -13.5)), self.world((14, 10.5, 15)), .0016, target, hidden=scalp)
        q = self.local(v)
        tone = 1 - .22 * step(.2, -1, noise(q * V3(1, 1, .4), 4, 77))
        parts = [Part('hair', v, t, n, np.repeat(tone[:, None], 3, 1), 'head')]
        parts += [self.strand(p, w, over=(lambda q: self.scalp(q) - .22) if self.f['hair'] == 'bald' else None) for p, w in HAIR_LOCKS.get(self.f['hair'], ())]
        if self.f['hair'] == 'tail':
            a = np.linspace(0, 2 * np.pi, 13)
            v, t = bar(np.stack([-10.3 + .35 * np.sin(a), 1.35 * np.cos(a), 6.75 + 1.3 * np.sin(a)], 1), .42, 6)
            parts.append(Part('detail', self.world(v), t, vertex_normals(v, t), np.full((len(v), 3), .03), 'head'))
        return parts

    def glasses(self, colour=(.025, .022, .02)):
        parts = []
        x0 = 10.45
        a = np.linspace(0, 2 * np.pi, 25)
        sq = lambda c: np.sign(c) * np.abs(c) ** .72
        wrap = lambda y: x0 - .035 * y ** 2
        for s in (1, -1):
            y, z = 3.3 + 2.35 * sq(np.cos(a)), -.35 + 1.85 * sq(np.sin(a))
            parts.append(bar(np.stack([wrap(y), y * s, z], 1), .15, 6))
            parts.append(bar([(wrap(5.6), 5.6 * s, .5), (8.6, 6.55 * s, .7), (8.0, 6.85 * s, .8), (3.5, 7.2 * s, 1.5), (1.2, 7.2 * s, 1.8)], (.16, .17, .16, .14, .12), 6, 1))
            parts.append(bar([(10.25, 1.15 * s, -.6), (9.75, 1.05 * s, -1.0), (9.55, 1.1 * s, -1.4)], (.07, .07, .14), 5))
        y = np.linspace(-1.05, 1.05, 7)
        parts.append(bar(np.stack([x0 + .12 - .1 * y ** 2, y, .35 + .18 * (1 - y ** 2)], 1), .14, 6))
        return [Part('detail', self.world(v), t, vertex_normals(v, t), np.tile(np.asarray(colour), (len(v), 1)), 'head') for v, t in parts]

    def piece(self, v, t, colour, thin=False):
        v = self.world(v)
        return Part('detail', v, t, vertex_normals(v, t), np.broadcast_to(np.asarray(colour, np.float32), (len(v), 3)).copy(), 'head', thin)

    def cap(self, colour, brim):
        """Pulled down to the goggles, with the sign of the company over the brim."""
        rim = lambda x: 4.5 + .13 * x
        crown = lambda q: smax(ellipsoid(q, (.3, 0, 4.4), (11.0, 8.95, 9.7)) + .16 * np.exp(-(np.sin(3 * np.arctan2(q[:, 1], q[:, 0])) / .1) ** 2) * step(13.6, 11, q[:, 2]), rim(q[:, 0]) - q[:, 2], .35)
        v, t, n = solid(lambda p: crown(self.local(p)) * self.scale, self.world((-12.5, -10.5, 1)), self.world((13, 10.5, 15.5)), .0018, 900)
        parts = [Part('detail', v, t, n, np.tile(np.asarray(colour, np.float32), (len(v), 1)), 'head')]
        a = np.radians(np.linspace(-64, 64, 17))
        root = np.stack([.1 + 10.7 * np.cos(a), 8.7 * np.sin(a), 0 * a], 1)
        root[:, 2] = rim(root[:, 0]) + .35
        edge = root + np.stack([7.6 * np.cos(a) ** .6, .2 * np.sin(a), -.6 - 2.1 * np.sin(a) ** 2], 1)
        arch = lambda k: root * (1 - k) + edge * k + V3(0, 0, .9) * np.sin(np.pi * k) * .5
        thick = V3(0, 0, .32)
        v, t = sheet([arch(k) - thick * .5 for k in (0, .5, .97)] + [edge] + [arch(k) + thick * .5 for k in (.97, .5, 0)])
        parts += [self.piece(v, t, brim), self.piece(*lathe((.3, 0, 14.0), (0, 0, 1), ((0, 1.0), (.3, .9), (.45, 0)), 8), brim)]
        top = V3(20, 0, 9.2)
        for _ in range(20):
            top[0] -= crown(top[None])[0] * .8
        return parts + [self.piece(*x, True) for x in emblem(top, unit_rows(gradient(crown, top[None], .05))[0], (0, 0, 1), 2.5)]

    def goggles(self, colour, lens):
        """Two thick tubes in front of the eyes that look through walls, on a strap that runs over the ears."""
        parts, under = [], lambda q: np.minimum(self.scalp(q), self.hair(q))
        for s in (1, -1):
            way, at = unit(V3(1, .1 * s, -.02)), V3(8.0, 3.45 * s, .1)
            parts.append(self.piece(*lathe(at, way, ((-2, 3.1), (1.6, 3.15), (1.75, 2.85), (2.3, 2.85), (2.45, 3.3), (4.2, 3.35), (4.45, 3.2), (4.5, 2.75), (4.0, 2.65)), 20), colour))
            parts.append(self.piece(*lathe(at, way, ((3.9, 2.75), (4.15, 2.6), (4.35, 1.4), (4.42, 0)), 20), lens))
            parts.append(self.piece(*lathe(at + V3(1.6, 1.6 * s, 2.9), (0, .35 * s, 1), ((-.4, .8), (.9, .8), (1.05, .65), (1.05, 0)), 8), (.5, .5, .48)))
        parts.append(self.piece(*bar([(10.4, -1.3, .3), (10.9, 0, .5), (10.4, 1.3, .3)], .75, 6), colour))
        a = np.radians(np.linspace(38, 322, 41))
        way = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
        height = spline((38, 62, 92, 130, 180), (.2, 1.5, 3.1, 2.7, 2.2), np.degrees(np.minimum(a, 2 * np.pi - a)))
        rows = []
        for h, lift in ((-1.15, .1), (-1.05, .42), (1.05, .42), (1.15, .1)):
            p = way * 16 + np.stack([0 * a, 0 * a, height + h], 1)
            for _ in range(24):
                p = p - way * np.clip(under(p.astype(np.float32)), -2, 6)[:, None] * .85
            rows.append(p + way * lift)
        v, t = sheet(rows)
        if (vertex_normals(v, t) * np.tile(way, (4, 1))).sum() < 0:
            t = t[:, ::-1]
        return parts + [self.piece(v, t, (.03, .03, .03))]

    def respirator(self, colour, filters):
        """Covers nose, mouth and chin: a rubber mask with a valve in front and a filter on either side."""
        f = lambda q: smin(smin(ellipsoid(q, (7.9, 0, -5.3), (4.1, 4.3, 4.9)), ellipsoid(q, (7.2, 0, -9.3), (3.5, 3.6, 2.3)), 1.5), capsule(q, (9.5, 0, -6.6), (12.0, 0, -7.4), 1.9, 1.6), .8)
        f = lambda q, f=f: smin(f(q), capsule(q, (9.5, 0, -1.3), (10.2, 0, -4.2), 1.15, 1.9), 1)
        v, t, n = solid(lambda p: f(self.local(p)) * self.scale, self.world((1, -6, -13)), self.world((15.5, 6, 1)), .0016, 700, True)
        parts = [Part('detail', v, t, n, np.tile(np.asarray(colour, np.float32), (len(v), 1)), 'head')]
        parts.append(self.piece(*lathe((12.2, 0, -7.45), (1, 0, -.28), ((0, 1.75), (1.3, 1.7), (1.5, 1.5), (1.5, 1.1), (1.25, 1.0), (1.25, 0)), 14), (.13, .13, .13)))
        for s in (1, -1):
            at, way = V3(9.0, 3.6 * s, -7.3), V3(.62, .74 * s, -.26)
            parts.append(self.piece(*lathe(at, way, ((-.5, 1.3), (1.0, 1.35), (1.1, 2.6), (1.3, 2.75), (2.9, 2.75), (3.1, 2.55), (3.1, 2.1), (2.9, 2.0)), 18), colour))
            parts.append(self.piece(*lathe(at, way, ((2.85, 2.2), (3.0, 2.0), (3.0, 0)), 18), filters))
            a = np.radians(np.linspace(30, 176, 17))
            way = np.stack([np.cos(a), s * np.sin(a), 0 * a], 1)
            p = way * 14 + np.stack([0 * a, 0 * a, spline((30, 80, 110, 176), (-5.4, -6.4, -7.0, -7.4), np.degrees(a))], 1)
            skin = lambda q: np.minimum(self.skin(q), self.hair(q))
            for _ in range(24):
                p = p - way * np.clip(skin(p.astype(np.float32)), -2, 6)[:, None] * .85
            parts.append(self.piece(*bar(p + way * (.25 + .45 * step(1.2, 2, a))[:, None], .6, 6, .4, way), (.03, .03, .03)))
        return parts

    def on(self, f, y, z, x=9.5):
        """Points of the face (field f) in front of (y, z)."""
        q = np.stack([np.full_like(y, x), y, z], 1).astype(np.float32)
        for _ in range(12):
            q[:, 0] -= np.clip(f(q), -.5, .5) * .9
        return q

    def brow(self, side):
        f = self.f
        t = np.linspace(0, 1, 13)
        y = spline((0, .3, .68, 1), (1.4, 2.7, 4.3, 5.5), t)
        z = spline((0, .3, .68, 1), (2.15 + f['brow_in'], 2.5 + .6 * f['brow_in'], 2.72, 2.25), t) + f['brow_z']
        half = spline((0, .12, .4, .7, 1), (.1, .3, .31, .21, .03), t) * f['brows']
        rows = []
        for s, lift in ((-1, -.05), (-.5, .03), (.1, .045), (.6, .03), (1, -.05)):
            q = self.on(self.skin, y, z + s * half)
            q[:, 0] += lift
            rows.append(q * V3(1, side, 1))
        v, tri = sheet(rows)
        tri = tri if side > 0 else tri[:, ::-1]
        return Part('hair', self.world(v), tri, vertex_normals(v, tri), np.ones((len(v), 3)), 'head', True)

    def lash(self, side):
        """Dark line along the edge of the upper lid, longer at the outer corner."""
        f = self.f
        u = np.linspace(-50, 66, 13)
        top, _ = self.lids(u)
        r = f['eye'] + .17 + .1 * f['lashes'] * step(0, 60, u)
        a, b = np.radians(u), np.radians(top + .5 + 5 * f['lashes'] * step(30, 66, u))
        q = np.stack([np.cos(b) * np.cos(a) * r, np.cos(b) * np.sin(a) * r, np.sin(b) * r], 1) + V3(*EYE)
        v, tri = bar(q * V3(1, side, 1), (.035 + .035 * f['lashes']) * (.4 + step(-50, 10, u)) * (1 - .8 * step(50, 66, u)), 4)
        return Part('detail', self.world(v), tri, vertex_normals(v, tri), np.full((len(v), 3), .012), 'head', True)

    def features(self, p):
        m = mirror(self.local(p))
        near = lambda c, r: step(1, .6, np.linalg.norm((m - V3(*c)) / r, axis=1))
        return np.maximum.reduce([(.55 * near((10, 0, -6.9), V3(3, 3.4, 1.9))), .8 * near(EYE, V3(4, 2.3, 1.9)), .6 * near((10.5, 0, -4), V3(3, 2.4, 1.4))])

    def skin_mesh(self, target, bust, hidden, neckline):
        """The skin of head, neck and neckline, and the lips, with their colours."""
        f = self.f
        field = lambda p: smin(self.field(p), bust(p), .015)
        v, t, n = solid(field, self.world((-15, -17, -25)), self.world((13, 17, 13)), .0011, target, True, hidden, self.features,
                        [lambda p: neckline(p) - .8, lambda p: self.hair(self.local(p)) - .45])
        v, t, inside = split(v, t, self.mouth_outline(self.local(v)))
        v = project(field, v)
        n = unit_rows(sample(lambda p: gradient(field, p), v))
        q = self.local(v)
        m = mirror(q)
        near = lambda c, r: np.exp(-(((m - V3(*c)) / r) ** 2).sum(1))[:, None]
        blush = f['blush'] * np.maximum.reduce([near((8.2, 4.6, -2.9), 1.7), .7 * near((11, 0, -3.6), 1.1), .6 * near((0, 8, -1), 2.5)])
        colour = 1 - blush * np.array([.04, .24, .22])
        colour = colour * (1 - .10 * np.maximum(near((9, 3.2, 1.2), 1.0), .7 * near((9, 3.2, -1.6), .8)))
        beard = f['beard'] * step(-4.6, -6.2, q[:, 2]) * step(-12.5, -10, q[:, 2]) * step(.5, 3.5, q[:, 0])
        colour = colour * (1 - beard[:, None] * np.array([.17, .13, .09]))
        white = np.ones_like(colour)
        return [Part('skin', *pick(v, t[~inside], n, colour), 'top'), Part('mouth', *pick(v, t[inside], n, white), 'head')]

    def eyeball(self, side):
        """Ball with rings around the front pole: white, iris with a dark rim and a pupil."""
        r, n = self.f['eye'], 22
        rings = np.radians([0, 6, 11.5, 12, 17, 23, 28, 30, 30.5, 37, 47, 60, 80, 105, 140])
        iris_rings = 8
        shade = np.array([.02, .02, .02, .55, .8, 1, .7, .2])
        v = [(r, 0, 0)] + [(r * np.cos(t), r * np.sin(t) * np.cos(a), r * np.sin(t) * np.sin(a)) for t in rings[1:] for a in np.arange(n) * 2 * np.pi / n]
        v = np.array(v, np.float32)
        faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        for k in range(len(rings) - 2):
            o = 1 + k * n
            for i in range(n):
                i2 = (i + 1) % n
                faces += [(o + i, o + n + i, o + n + i2), (o + i, o + n + i2, o + i2)]
        faces = np.array(faces, np.int32)
        ring = np.r_[0, np.repeat(np.arange(1, len(rings)), n)]
        centre = V3(EYE[0], EYE[1] * side, 0)
        out = []
        for name, keep in (('iris', ring < iris_rings), ('eye', ring >= iris_rings - 1)):
            use, t = np.flatnonzero(keep), faces[keep[faces].all(1)]
            index = np.full(len(v), -1)
            index[use] = np.arange(len(use))
            colour = np.repeat(shade[np.minimum(ring[use], iris_rings - 1)][:, None], 3, 1) if name == 'iris' else np.ones((len(use), 3))
            out.append(Part(name, self.world(v[use] + centre), index[t], unit_rows(v[use]), colour, 'eyeL' if side > 0 else 'eyeR'))
        return out


# ------------------------------------------------------------------ cloth

def noise(q, size, seed):
    """Smooth and cheap: a few plane waves, about -1..1."""
    r = np.random.RandomState(seed)
    k = unit_rows(r.normal(size=(5, 3))) * (2 * np.pi / size * r.uniform(.6, 1.3, (5, 1)))
    return np.sin(q @ k.T.astype(np.float32) + r.uniform(0, 6.3, 5).astype(np.float32)).sum(1) / 2.6


def creases(q, across, spacing, seed, warp=1.5):
    """Folds of cloth, 0..1: rounded ridges that repeat along the direction `across`, wander and fade."""
    r = np.random.RandomState(seed + 100)
    out = 0
    for i in range(2):
        k = (unit(np.asarray(across, float)) + .28 * r.normal(size=3)) * 2 * np.pi / spacing * (.85 + .4 * i)
        phase = q @ k.astype(np.float32) + warp * noise(q, spacing * 3.2, seed + i)
        out = out + np.exp(-1.5 * (1 - np.cos(phase))) * step(-.5, .7, noise(q, spacing * 2.6, seed + 7 + i))
    return out


def limb(q, points, at, radii):
    """Round limb along a bent line: distance and the position along the line. at, radii: thickness along the length."""
    d, s, start = None, None, 0
    for a, b in zip(points[:-1], points[1:]):
        ab = (b - a).astype(np.float32)
        length = float(np.linalg.norm(ab))
        h = dot(q - a, ab) / length ** 2
        lo, hi = (-9 if start == 0 else 0), (9 if b is points[-1] else 1)
        e = np.linalg.norm(q - a - np.clip(h, max(lo, 0), min(hi, 1))[:, None] * ab, axis=1)
        pos = start + np.clip(h, lo, hi) * length
        d, s = (e, pos) if d is None else (np.minimum(d, e), np.where(e < d, pos, s))
        start += length
    return d - spline(at, radii, s), s


def hollow(d, out, wall, depth):
    """Cut a solid where out > 0 and sink the cut, so that it reads as an open sleeve, leg or neck hole."""
    return smax(smax(d, out, .12), -np.maximum(d + wall, -(out + depth)), .08)


# ------------------------------------------------------------------ body

class Body:
    """Everything below the head, in centimetres of a 1.74 m person (z = 0 is the floor)."""

    def __init__(self, b, joints):
        self.b, self.scale = b, b['height'] / 174
        self.j = {n: a / self.scale for n, (a, _) in joints.items()}
        j = self.j
        self.arm = [j['upperArmL'], j['foreArmL'], j['handL']]
        self.elbow = float(np.linalg.norm(j['foreArmL'] - j['upperArmL']))
        self.wrist = self.elbow + float(np.linalg.norm(j['handL'] - j['foreArmL']))
        a = unit(joints['handL'][1] - joints['handL'][0])
        palm = V3(.12, -1, 0) - a * float(V3(.12, -1, 0) @ a)     # the palm looks at the thigh
        self.hand_axes = np.stack([a, np.cross(unit(palm), a) * -1, unit(palm)])
        if self.hand_axes[1][0] < 0:
            self.hand_axes[1] *= -1

    def field(self, f):
        return lambda p: f((p / self.scale).astype(np.float32)) * self.scale

    # ---- shapes of the clothes

    def trunk(self, q, rows, shoulders):
        m = mirror(q)
        d = loft(m[:, 0], m[:, 1], m[:, 2], rows)
        s = self.j['upperArmL']
        r0, r1 = shoulders
        d = smin(d, capsule(m, (-2.4, 4.5, s[2] + 3.6), s - V3(0, 1.5, .2), r0, r1), 5)
        for c, r, k in self.b.get('masses', ()):
            d = smin(d, ellipsoid(m, c, r), k)
        return d

    def sleeve(self, q, radii):
        return limb(mirror(q), self.arm, np.array([0, .25, .5, .8, 1.0, 1.25, 1.55, 1.85, 2]) * self.elbow * np.array([1] * 9), radii)

    def halves(self, q):
        """The shirt without the sleeves, the sleeves, and how far down the arm."""
        b, c = self.b, self.b['top']
        body = self.trunk(q, b['torso'], c['shoulders'])
        arm, s = self.sleeve(q, c['sleeve'])
        seed, a = b['seed'], c['folds']
        z = q[:, 2]
        # Folds: around the elbow and the lower sleeve, out of the armpit, and hanging or blousing above the waist
        bend = np.exp(-((s - self.elbow) / 6.5) ** 2) + .45 * step(self.elbow + 6, self.wrist - 2, s) + .25
        arm = arm - a * .42 * creases(q, (.1, .25, 1), 3.6, seed) * bend
        pull = np.exp(-(np.linalg.norm(mirror(q) - self.j['upperArmL'] + V3(-2, 3.5, 9), axis=1) / 9) ** 2)
        body = body - a * (.55 * creases(q, (.2, .9, .45), 5, seed + 1) * pull + .7 * creases(q * V3(1, 1, .28), (.5, 1, .1), 5.2, seed + 2) * step(122, 108, z)
                           + .3 * creases(q, (0, .7, .7), 9, seed + 3) * step(146, 136, z))
        over = self.lower(mirror(q))
        if c.get('tucked'):
            body = smax(body, over + .7 - 99 * step(b['trousers']['top'], b['trousers']['top'] + 4, z), .5)
        else:
            body = smin(body, over - 1.2 + 9 * step(94, 116, z), 5)
        body = body + c.get('rib', .0) * step(c['hem'] + 5.2, c['hem'] + 4, z)
        body = hollow(body, c['hem'] + .05 * np.minimum(q[:, 0], 0) - z, .4, 5)
        arm = smax(arm, .7 - 9 * step(15, 10, s) - np.minimum(body, over), .3)   # a gap between sleeve and side, so that they can part when the arm moves
        return body, arm, s

    def shirt(self, q):
        c = self.b['top']
        body, arm, s = self.halves(q)
        d = smin(body, hollow(arm, s - c['length'] * self.wrist, c.get('wall', .42), 2.6), 2.2 - 1.9 * step(10, 15, s))
        return hollow(d, self.neckline(q), .5, 3)

    def neckline(self, q):
        """Height above the tilted plane that cuts the neck hole."""
        z0, lean = self.b['top']['neck']
        return (q[:, 2] - z0) * np.cos(lean) + q[:, 0] * np.sin(lean)

    def neckband(self, width=.95, material='shirt', colour=(1, 1, 1)):
        z0, lean = self.b['top']['neck']
        a = np.linspace(0, 2 * np.pi, 41)
        way = np.stack([np.cos(a) * np.cos(lean), np.sin(a), -np.cos(a) * np.sin(lean)], 1)
        body = lambda q: self.trunk(q, self.b['torso'], self.b['top']['shoulders'])
        rim = self.reach(body, V3(-2.2, 0, z0 + 2.2 * np.tan(lean)) + way * 16 - V3(np.sin(lean), 0, np.cos(lean)) * .5, -way)
        out = unit_rows(gradient(body, rim, .05))
        along = unit_rows(np.gradient(rim, axis=0))
        up = unit_rows(np.cross(along, out))
        up = up * np.sign(up[:, 2:])
        rows = [rim + up * (width * h - .3) + out * o for h, o in ((-1, -.1), (-.97, .2), (-.3, .3), (.5, .24), (.95, .02), (1.0, -.2), (.75, -.5), (.6, -2.2))]
        v, t = sheet([r[:-1] for r in rows], True)
        return self.part(material, v, t, colour, 'collar')

    def hem(self, q):
        """Distance below the hem of the trousers, which rides up over the shoe."""
        c = self.b['trousers']
        return c['hem'] + .26 * np.clip(q[:, 0] - self.j['footL'][0], -7, 9) * c.get('slant', 1) - q[:, 2]

    def hips(self, m):
        return smin(loft(*m.T, self.b['trousers']['hips']), ellipsoid(m, (-5.2, 7.0, 91), (6.3, 7.6, 8.2)), 3)

    def leg(self, m):
        x, y, z = m.T
        return loft(x, y - np.interp(z, (10, 92), (self.j['footL'][1], self.j['thighL'][1])).astype(np.float32), z, self.b['trousers']['legs'])

    def lower(self, m):
        return smin(self.hips(m), self.leg(m), 2.6)

    def pants(self, q):
        b, c = self.b, self.b['trousers']
        m = mirror(q)
        x, y, z = m.T
        d, leg = self.hips(m), self.leg(m)
        seed, a = b['seed'] + 20, c['folds']
        low = c['hem']
        stack = step(low + 17, low + 1, z) * c.get('stack', 1)
        knee = np.exp(-((z - 50) / 9) ** 2) * step(3, -3, x) + .35 * np.exp(-((z - 50) / 9) ** 2)
        leg = leg - a * (.45 * creases(q, (.25, 0, 1), 5.2, seed) * stack + .42 * creases(q, (.3, .1, 1), 5.4, seed + 1) * knee
                         + .2 * creases(q * V3(1, 1, .35), (.7, .7, .1), 7, seed + 4))
        d = smin(d, leg, 2.6)
        side = np.where(q[:, 1] > 0, 1, -1)
        lap = np.exp(-(((x - 8) / 7) ** 2 + ((y - 5) / 6) ** 2 + ((z - 86) / 7) ** 2))
        d = d - a * .42 * creases(np.stack([q[:, 0], y, z], 1), (0, .5, 1), 4.4, seed + 2 + (side > 0).any()) * lap
        d = d - a * .4 * creases(q, (0, .25, 1), 4.5, seed + 3) * np.exp(-(((x + 9) / 6) ** 2 + ((z - 80) / 5) ** 2))
        d = hollow(d, self.hem(m), .45, 5)
        return hollow(d, z - c['top'] - .06 * np.maximum(-x, 0), .35, 3)

    # ---- skin

    def bust(self, q):
        """Chest and shoulders under an open collar."""
        d = self.trunk(q, [(z, cx, f - .8, r - .8, w - .8, e) for z, cx, f, r, w, e in self.b['torso']], [r - .8 for r in self.b['top']['shoulders']])
        m = mirror(q)
        d = smin(d, capsule(m, (5.2, 1.6, 139.6), (.5, 13.5, 143.2), .5, .45), 1.4)                      # collar bones
        return d + .35 * np.exp(-(np.linalg.norm(q - V3(5.6, 0, 140.5), axis=1) / 1.3) ** 2)

    def hand(self, q):
        """Forearm and hand, mirrored to the left. Hand coordinates: along, towards the thumb, out of the palm."""
        g = self.b['hand']
        m = mirror(q)
        t = self.b['arm']
        d, _ = self.sleeve(q, np.array([5.0, 4.7, 4.3, 3.9, 3.75, 3.85, 3.3, 2.55, 2.5]) * t)
        h = ((m - self.j['handL']) @ self.hand_axes.T.astype(np.float32)) / g
        s, w, n = h.T
        palm = loft(w, n, s, [(-3, 0, 2.6, 2.6, 2.1, 2), (0, .1, 2.75, 2.75, 1.75, 2.2), (2.5, .2, 3.3, 3.4, 1.45, 2.4), (5, .1, 3.9, 3.9, 1.3, 2.5), (8, 0, 4.15, 3.95, 1.15, 2.5),
                              (9.4, 0, 3.9, 3.7, .9, 2.4), (10.3, 0, 2.6, 2.6, .5, 2)])
        palm = smin(palm, ellipsoid(h, (3.7, 2.3, .85), (3.0, 1.45, 1.15)), .8)
        palm = smin(palm, ellipsoid(h, (4.0, -2.4, .7), (3.2, 1.25, 1.0)), .8)
        d = smin(d / g, palm, 1.2)
        fingers = None
        for bones, radii in self.fingers():
            f = tube(h, bones, radii, .25)
            fingers = f if fingers is None else smin(fingers, f, .1)
        return smin(d, fingers, .55) * g

    def fingers(self):
        """Joints and radii of the five fingers, slightly curled as in a hanging hand."""
        out = []
        for base, length, r, curl, splay in (((8.9, 2.95), 7.0, .84, 17, 2), ((9.3, .98), 7.8, .87, 21, .5), ((8.9, -.98), 7.2, .82, 25, -1.5), ((8.0, -2.8), 5.8, .72, 29, -4)):
            p, points, angle = V3(base[0], base[1], -.1), [], 0
            points.append(p)
            for part, turn in ((.47, 1), (.30, 1.35), (.23, .7)):
                angle += np.radians(curl * turn)
                p = p + length * part * V3(np.cos(angle), np.sin(np.radians(splay)), np.sin(angle))
                points.append(p)
            out.append((points, (r * 1.08, r * .98, r * .9, r * .76)))
        out.append(([V3(2.2, 2.2, .8), V3(5.6, 4.1, 1.7), V3(8.3, 4.9, 2.35), V3(10.4, 5.1, 3.0)], (1.35, 1.1, .95, .74)))
        return out

    def nails(self, side):
        parts = []
        g, axes = self.b['hand'], self.hand_axes
        for i, (bones, radii) in enumerate(self.fingers()):
            a = unit(bones[-1] - bones[-2])
            back = V3(0, 0, -1) if i < 4 else unit(V3(0, .75, -.65))
            back = unit(back - a * float(back @ a))
            r = radii[-1]
            c = bones[-1] - a * .25 * r + back * r * .72
            v, t = ball(8, 4)
            v = v * V3(r * .85, r * .62, r * .36) @ np.stack([a, np.cross(back, a), back])
            p = ((v + c) * g) @ axes + self.j['handL']
            t = t if side > 0 else t[:, ::-1]
            p = (p * V3(1, side, 1) * self.scale).astype(np.float32)
            parts.append(Part('skin', p, t, vertex_normals(p, t), np.tile((1, .86, .82), (len(p), 1)), 'arm', True))
        return parts

    # ---- things on the clothes

    def reach(self, f, p, way, steps=24):
        """Slide points p along `way` until they touch the field."""
        p, way = np.asarray(p, np.float32), np.asarray(way, np.float32)
        for _ in range(steps):
            p = p + way * np.clip(f(p), -2, 6)[:, None] * .85
        return p

    def part(self, material, v, t, colour=(1, 1, 1), kind='top', thin=False):
        v = (np.asarray(v, np.float32) * self.scale).astype(np.float32)
        return Part(material, v, t, vertex_normals(v, t), np.broadcast_to(np.asarray(colour, np.float32), (len(v), 3)).copy(), kind, thin)

    def ribbon(self, material, f, line, width, lift, colour=(1, 1, 1), kind='top', across=None, flat=False):
        """Flat strip that lies on the field f along a line (points already on the surface)."""
        line = np.asarray(line, np.float32)
        n = unit_rows(gradient(f, line, .05))
        side = unit_rows(np.cross(np.gradient(line, axis=0), n)) if across is None else np.broadcast_to(across, line.shape)
        rows = []
        for s, h in ((-1, 1), (1, 1)) if flat else ((-1, -.05), (-.86, 1), (.86, 1), (1, -.05)):
            p = line + side * s * width / 2
            p = p - n * f(p)[:, None]                       # back onto the surface
            rows.append(p + n * (h * lift))
        v, t = sheet(rows)
        if (vertex_normals(v, t) * np.tile(n, (len(rows), 1))).sum() < 0:
            t = t[:, ::-1]
        return self.part(material, v, t, colour, kind, True)

    def ring(self, f, centre, axis, start, rows, sides, material, colour=(1, 1, 1), kind='top', far=30):
        """Band around a limb or the waist. rows: (height along the axis, lift over the field f)."""
        axis = unit(np.asarray(axis, float))
        u = unit(np.asarray(start, float) - axis * float(np.dot(start, axis)))
        w = np.cross(axis, u)
        a = np.arange(sides) * 2 * np.pi / sides
        way = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w
        out = [self.reach(f, centre + axis * h + way * far, -way) + way * lift for h, lift in rows]
        v, t = sheet(out, True)
        return self.part(material, v, t, colour, kind)

    def belt(self, colour, metal=(.75, .73, .7), loops=True):
        top = self.b['trousers']['top']
        f = self.pants
        rows = ((top - 3.6, .02), (top - 3.5, .42), (top - 3.2, .5), (top - .9, .5), (top - .6, .42), (top - .5, .02))
        parts = [self.ring(f, V3(0, 0, 0), V3(0, 0, 1), V3(1, 0, 0), rows, 36, 'detail', colour)]
        front = self.reach(f, [V3(30, 0, top - 2.05)], V3(-1, 0, 0))[0] + V3(.75, 0, 0)
        frame = [V3(0, y, z) for y, z in ((-2.3, -1.6), (-2.3, 1.6), (2.3, 1.6), (2.3, -1.6), (-2.3, -1.6), (-2.3, 0))]
        v, t = bar(front + np.array(frame), .26, 5)
        parts.append(self.part('detail', v, t, metal))
        v, t = bar(front + np.array([V3(.12, -2.2, 0), V3(.2, -.5, .05), V3(.1, 1.6, 0)]), .17, 4)
        parts.append(self.part('detail', v, t, metal))
        if loops:
            for a in (38, -38, 100, -100, 180):
                way = V3(np.cos(np.radians(a)), np.sin(np.radians(a)), 0)
                side = V3(-way[1], way[0], 0)
                z = np.array([-4.3, -3.9, -2, -.1, .1])
                line = self.reach(f, [way * 30 + V3(0, 0, top + h) for h in z], -way) + way * np.array([.1, .62, .68, .62, .1])[:, None]
                v, t = sheet([line - side * .5, line + side * .5])
                parts.append(self.part('pants', v, t[:, ::-1]))
        return parts

    def collar(self, skin, shirt, leaf, drop, spread=0, open_=172, material='shirt', colour=(1, 1, 1)):
        """Turned-down shirt collar: stands up along the neck, folds over and ends in two points."""
        u = np.linspace(-1, 1, 35)
        a = np.abs(u)
        knots = (0, .3, .6, .82, 1)
        base = self.j['neck'][2]
        turn = lambda angles: np.sign(u) * np.radians(spline(knots, angles, a))
        ray = lambda t, z, r=24: np.stack([-np.cos(t) * r - 1, np.sin(t) * r, z], 1)
        t0 = turn((0, 60, 115, 150, open_))
        z0 = base + spline(knots, (7.9, 7.2, 5.1, 3.2, 1.7), a) - drop
        way = unit_rows(ray(t0, 0 * z0) - V3(-1, 0, 0))
        fold = self.reach(skin, ray(t0, z0), -way)
        out_way = unit_rows(ray(turn((0, 58, 108, 128 - spread, 140 - spread)), 0 * z0) - V3(-1, 0, 0))
        edge = fold + out_way * (spline(knots, (.42, .48, .55, .62, .85), a) * leaf)[:, None] - V3(0, 0, 1) * (spline(knots, (1.0, .9, .85, .95, 1.15), a) * leaf)[:, None]
        for _ in range(6):
            edge = edge + unit_rows(gradient(shirt, edge, .05)) * np.clip(.42 - shirt(edge), -1.5, 1.5)[:, None]
        rows = [fold + way * .45 - V3(0, 0, 3.4), fold + way * .5 - V3(0, 0, .5), fold + way * .72 + V3(0, 0, .12), fold + way * 1.0 - V3(0, 0, .2)]
        for s in (.33, .66, 1):
            p = rows[3] * (1 - s) + edge * s + way * .5 * np.sin(np.pi * s)
            for _ in range(3):                                # never under the shirt
                g = unit_rows(gradient(shirt, p, .05))
                p = p + g * np.maximum(.42 - shirt(p), 0)[:, None]
            rows.append(p)
        rows.append(rows[-1] - way * .3 + V3(0, 0, .25))
        v, t = sheet(rows)
        return self.part(material, v, t, colour, 'collar')

    def placket(self, top, bottom, width, buttons, colour=(1, 1, 1), button=(.93, .92, .88)):
        f = self.shirt
        z = np.linspace(top, bottom, int((top - bottom) / 1.7))
        line = self.reach(f, np.stack([0 * z + 30, 0 * z, z], 1), V3(-1, 0, 0))
        parts = [self.ribbon('shirt', f, line, width, .16, colour, across=V3(0, 1, 0))]
        for z in buttons:
            p = self.reach(f, [V3(30, 0, z)], V3(-1, 0, 0))[0]
            parts.append(self.button(p, unit_rows(gradient(f, p[None], .1))[0], .16, button))
        return parts

    def button(self, p, n, lift, colour, r=.55):
        v, t = ball(9, 4)
        side = unit(np.cross(n, V3(0, .3, 1)))
        v = v * V3(.16, r, r) @ np.stack([n, side, np.cross(n, side)])
        return self.part('detail', v + p + n * lift, t, colour, thin=True)

    def seam(self, f, points, way, width=.2, colour=(.5, .5, .52), material='pants', lift=.09, n=14):
        """Thin line on the surface through a few points, seen along `way`."""
        points = np.asarray(points, np.float32)
        t = np.linspace(0, len(points) - 1, n)
        line = np.stack([spline(np.arange(len(points)), points[:, i], t) for i in range(3)], 1)
        return self.ribbon(material, f, self.reach(f, line - np.asarray(way, np.float32) * 25, way), width, lift, colour, 'legs', flat=True)

    def jeans_seams(self, colour, material, back_pockets=True):
        top, parts = self.b['trousers']['top'], []
        f = self.pants
        line = lambda *a, **k: parts.append(self.seam(f, *a, colour=colour, material=material, **k))
        line([(0, 0, top - 4), (0, .0, top - 12), (0, .0, top - 19)], (-1, 0, 0))
        line([(0, 2.6, top - 4.2), (0, 2.6, top - 12), (0, .8, top - 16)], (-1, 0, 0), width=.2)
        for s in (1, -1):
            line([(0, s * 8.2, top - 4.2), (0, s * 9.3, top - 8), (0, s * 13.5, top - 11.5), (0, s * 16, top - 12.2)], (-1, 0, 0))
            low = self.b['trousers']['hem'] + 2
            line([(1.0, 0, top - 5), (.6, 0, 80), (.8, 0, 52), (-1.2, 0, low)], (0, -s, 0), n=36, width=.17, lift=.13)
            if back_pockets:
                line([(0, s * 3.2, top - 8.5), (0, s * 3.4, top - 17), (0, s * 7.4, top - 19.5), (0, s * 11.4, top - 17), (0, s * 12, top - 9), (0, s * 3.2, top - 8.6)], (1, 0, 0), n=22)
            else:
                line([(0, s * 4, top - 9), (0, s * 12, top - 9.3)], (1, 0, 0), n=8, width=.4)
        return parts

    def watch(self, side, strap, face=(.92, .93, .95)):
        """On the wrist, just above the hand."""
        down = unit(self.arm[2] - self.arm[1])
        c = self.arm[2] - down * .1
        f = lambda q: self.hand(q)
        out = -self.hand_axes[2]
        rows = ((-1.0, .05), (-.95, .28), (.95, .28), (1.0, .05))
        band = self.ring(f, c, down, out, rows, 18, 'detail', strap, 'arm', 8)
        p = self.reach(f, [c + out * 8], -out)[0]
        v, t = ball(14, 5)
        frame = np.stack([out, unit(np.cross(down, out)), down])
        case = self.part('detail', np.sign(v) * np.abs(v) ** .8 * V3(.45, 1.75, 1.75) @ frame + p + out * .3, t, (.55, .55, .57), 'arm')
        dial = self.part('detail', v * V3(.12, 1.4, 1.4) @ frame + p + out * .72, t, face, 'arm', True)
        return [q if side > 0 else mirrored(q) for q in (band, case, dial)]

    def tie(self, colour, top, bottom, width=7.2, point=True):
        """Hangs down the front to a point, or into a jacket, with a knot at the collar."""
        f = self.shirt
        z = np.linspace(top, bottom, 20)
        line = self.reach(f, np.stack([0 * z + 30, 0 * z, z], 1), V3(-1, 0, 0))
        wide = spline((bottom, bottom + 4.2, top - 6, top), (.3, width, 4.0, 3.0), z) if point else np.minimum(spline((bottom, top - 6, top), (width, 4.4, 3.0), z), 2 * self.gap(z) + .5)
        v, t = ball(10, 5)
        knot = self.part('detail', v * V3(1.05, 1.75, 1.9) + line[0] + V3(.55, 0, .3), t, np.asarray(colour) * .85)
        return [self.ribbon('detail', f, line, wide[:, None], .8, colour, across=V3(0, 1, 0)), knot]

    def opening(self, q):
        """Inside (< 0) is what a jacket leaves open of the shirt below."""
        return np.maximum(np.abs(q[:, 1]) - self.gap(q[:, 2]), np.maximum(2 - q[:, 0], 112 - q[:, 2]))

    def gap(self, z):
        return spline((112, 130, 147), (.2, 4.6, 7.6), z)

    def lapels(self, shade=.8):
        """Turned over along the opening, with a notch below the collar; the edge further down, and two buttons."""
        f, parts = self.shirt, []
        z = np.r_[np.linspace(112, 137, 12), 137.4, np.linspace(139, 146.5, 5)]
        wide = np.r_[spline((112, 120, 137), (.5, 3.9, 6.6), z[:12]), 3.6, spline((139, 146.5), (4.2, 4.6), z[13:])]
        for s in (1, -1):
            rows = []
            for k, lift in ((-.03, -.1), (.0, .55), (.5, .85), (.97, .55), (1.0, -.05)):
                p = self.reach(f, np.stack([0 * z + 30, s * (self.gap(z) + k * wide), z], 1), V3(-1, 0, 0))
                rows.append(p + unit_rows(gradient(f, p, .05)) * lift)
            v, t = sheet(rows)
            if vertex_normals(v, t)[:, 0].sum() < 0:
                t = t[:, ::-1]
            parts.append(self.part('shirt', v, t, (shade,) * 3))
        parts.append(self.seam(f, [(0, -.3, 112), (0, -.9, 98), (0, -2.2, self.b['top']['hem'] + .6)], (-1, 0, 0), width=.45, colour=(.25, .25, .25), material='shirt', lift=.14))
        parts[-1] = parts[-1]._replace(kind='top')
        for h in (110.5, 101):
            p = self.reach(f, [V3(30, 1.2, h)], V3(-1, 0, 0))[0]
            parts.append(self.button(p, unit_rows(gradient(f, p[None], .1))[0], .2, (.05, .045, .04), .95))
        return parts

    def harness(self, colour, bottle, cap):
        """Two bottles of poison on the back, and the straps that carry them."""
        f, parts = self.shirt, []
        a = np.radians(np.linspace(-46, 222, 34))
        way = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        for s in (1, -1):
            centre = np.stack([0 * a - 1.5, s * spline((-46, 20, 90, 150, 222), (10.5, 9.2, 8.3, 7.6, 6.0), np.degrees(a)), 0 * a + 126], 1)
            line = self.reach(f, centre + way * 34, -way, 40)
            parts.append(self.ribbon('detail', f, line, 3.6, .55, colour, across=V3(0, 1, 0)))
            buckle = line[9]
            n = unit_rows(gradient(f, buckle[None], .05))[0]
            v, t = lathe(buckle + n * .4, n, ((-.3, 2.2), (.45, 2.2), (.6, 2.0), (.6, 0)), 4)
            parts.append(self.part('detail', v, t, (.42, .42, .4), 'chest'))
        back = float(self.reach(f, [V3(-34, 0, 124)], V3(1, 0, 0))[0][0])
        for s in (1, -1):
            at = V3(back - 4.6, 5.3 * s, 104)
            v, t = lathe(at, (0, 0, 1), ((0, 0), (0, 3.9), (.6, 4.8), (1.4, 5.1), (6, 5.1), (6.05, 5.1), (25, 5.1), (29, 4.5), (31.2, 2.9), (32, 1.9), (33.2, 1.8)), 18)
            tint = np.tile(np.asarray(bottle, np.float32), (len(v), 1))
            tint[(v[:, 2] < 110.02)] = cap
            parts.append(self.part('detail', v, t, kind='chest')._replace(colour=tint))
            v, t = lathe(at, (0, 0, 1), ((12, 5.1), (12.05, 5.22), (19, 5.22), (19.05, 5.1)), 18)
            parts.append(self.part('detail', v, t, (.92, .88, .2), 'chest'))
            v, t = lathe(at, (0, 0, 1), ((32.6, 1.5), (32.8, 2.3), (34.6, 2.3), (34.9, 2.0), (34.9, 0)), 12)
            parts.append(self.part('detail', v, t, cap, 'chest'))
        pipe = lambda points, r, tint: parts.append(self.part('detail', *bar(points, r, 7), tint, 'chest'))
        pipe([V3(back - 4.6, -5.3, 138.2), V3(back - 5.2, -2.6, 140.6), V3(back - 5.2, 2.6, 140.6), V3(back - 4.6, 5.3, 138.2)], .8, (.35, .35, .34))
        plate = [V3(back - .2, 0, z) for z in (104, 105, 135, 136)]
        parts.append(self.part('detail', *bar(plate, (8, 9.4, 9.4, 8), 8, .12, V3(1, 0, 0)), colour, 'chest'))
        return parts

    def cuff(self, side, colour):
        """The end of a shirt sleeve that looks out of the jacket."""
        down = unit(self.arm[2] - self.arm[1])
        band = self.ring(self.hand, self.arm[2] - down * 1.4, down, -self.hand_axes[2], ((-2.4, .5), (-2.3, 1.05), (1.0, 1.0), (1.15, .2)), 18, 'detail', colour, 'arm', 8)
        return band if side > 0 else mirrored(band)

    def apron(self, colour, trim):
        """A bib and a skirt down to the knee, with a pocket, straps up to the collar and one round the waist."""
        def under(q):
            m = mirror(q)
            skirt = loft(m[:, 0], m[:, 1], m[:, 2], [(40, 1.6, 11.5, 9.5, 17.0, 2.2), (70, 1.2, 11.5, 10.5, 17.8, 2.2), (92, .4, 11.0, 11.0, 17.4, 2.2), (100, 0, 9, 9, 14, 2.2)])
            shirt = smin(self.trunk(q, self.b['torso'], self.b['top']['shoulders']), self.lower(m) - 1.5 + 9 * step(96, 114, q[:, 2]), 5)
            return smin(shirt, skirt, 3)

        def panel(z, half, columns, lift, tint, edge):
            a = np.r_[-1, -.95, np.linspace(-.945, .945, columns), .95, 1]   # the trim ends sharply
            rows, tone = [], []
            for h, w in zip(z, half):
                turn = np.radians(a * w)
                way = np.stack([np.cos(turn), np.sin(turn), 0 * turn], 1)
                fold = .45 * np.sin(turn * 8.5) * step(92, 62, h)
                rows.append(self.reach(under, V3(0, 0, h) + way * 32, -way) + way * (lift + fold)[:, None])
                tone.append(np.where(np.abs(a)[:, None] > .947, edge, tint))
            for i in (0, 1, -1):
                tone[i] = np.tile(edge, (len(a), 1))
            v, t = sheet(rows)
            if vertex_normals(v, t)[:, 0].sum() < 0:
                t = t[:, ::-1]
            front = self.part('detail', v, t, kind='apron')._replace(colour=np.concatenate(tone).astype(np.float32))
            back = self.part('detail', v - V3(.25, 0, 0), t[:, ::-1], kind='apron')
            return [front, back._replace(colour=front.colour * .8)]
        colour, trim = np.asarray(colour), np.asarray(trim)
        z = np.r_[129, 127.9, 127.85, np.linspace(125, 106, 6), 102, 98, np.linspace(93, 53, 10), 51.8]
        parts = panel(z, spline((51, 97, 104, 112, 129), (72, 74, 62, 46, 44), z), 27, 1.15, colour, trim)
        parts += panel(np.array([93, 91.9, 91.85, 88, 84, 80, 79]), np.full(7, 28), 15, 2.3, colour * .82, trim)[:1]
        parts.append(self.ring(under, V3(0, 0, 0), V3(0, 0, 1), V3(-1, 0, 0), ((99.2, .6), (99.3, 1.5), (102.2, 1.5), (102.3, .6)), 32, 'detail', trim, 'apron'))
        t, top = np.linspace(0, 1, 12), self.j['neck'][2]               # the straps come out from under the collar
        for side in (1, -1):
            points = np.stack([0 * t + 4, side * spline((0, .3, 1), (7.0, 7.5, 7.3), t), spline((0, 1), (top + 1.5, 126.5), t)], 1)
            way = unit_rows(np.stack([0 * t - 1, 0 * t, spline((0, .35, 1), (-1.2, -.3, 0), t)], 1))
            parts.append(self.ribbon('detail', self.shirt, self.reach(self.shirt, points - way * 20, way), 1.9, .6, trim))
        return parts

    def lanyard(self, colour):
        """Strap around the neck with a blank badge."""
        f, j = self.shirt, self.j
        base = j['neck'][2]
        t = np.linspace(-1, 1, 41)
        a = np.abs(t)
        y = np.sign(t) * spline((0, .22, .45, .8, 1), (0, 7.2, 7.4, 3.2, .7), a)
        z = base + spline((0, .22, .45, .8, 1), (4.5, 2.5, -6, -19, -25), a)
        way = np.stack([spline((0, .15, .28, 1), (1, .5, -1, -1), a), 0 * t, spline((0, .1, .25, .4, 1), (-.4, -1, -1, 0, 0), a)], 1)
        way = unit_rows(way)
        line = self.reach(f, np.stack([0 * t - 1, y, z], 1) - way * 25, way)
        strap = self.ribbon('detail', f, line, 1.5, .2, colour)
        end = self.reach(f, [V3(30, 0, base - 26)], V3(-1, 0, 0))[0]
        n = unit_rows(gradient(f, end[None], .1))[0]
        down = unit(V3(n[2], 0, -n[0]) + V3(.06, 0, 0))
        side = V3(0, 1, 0)
        n = np.cross(side, down) * -1
        n = n * np.sign(n[0])
        out = [strap]

        def card(c, w, h, d, tint):
            x = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
            r = lambda k, s: [c + side * i * w * k + down * l * h * k + n * s * d for i, l in x]
            v, t = sheet([r(.97, -1), r(1, -.6), r(1, .6), r(.97, 1)], True)
            t = np.concatenate([t, [(12, 13, 14), (12, 14, 15), (0, 2, 1), (0, 3, 2)]]).astype(np.int32)
            if np.cross(side, down) @ n < 0:
                t = t[:, ::-1]
            out.append(self.part('detail', v, t, tint))
        c = end + n * .55
        card(c + down * .3, .5, .9, .22, (.45, .46, .48))
        card(c + down * 6.2, 2.9, 4.5, .16, (.90, .91, .92))
        card(c + down * 3.0 + n * .17, 2.75, 1.0, .04, colour)
        card(c + down * 6.6 + n * .17, 1.1, 1.4, .04, (.62, .66, .70))
        for l, w in ((8.9, 1.9), (9.6, 1.3)):
            card(c + down * l + n * .17, w, .14, .03, (.45, .47, .5))
        return out

    # ---- skinning

    def weights(self, v, kind):
        """Blend weights from the place on the body alone, so that layers on top of each other move together."""
        q = (v / self.scale).astype(np.float32)
        m, j = mirror(q), self.j
        x, y, z = m.T
        left = q[:, 1] > 0
        w = {n: np.zeros(len(v), np.float32) for n in BONES}
        up = lambda joint, half: step(joint - half, joint + half, z)
        if kind == 'foot':
            foot = step(3.5, -2.5, z - j['footL'][2])
            for s, on in (('L', left), ('R', ~left)):
                w['foot' + s], w['shin' + s] = foot * on, (1 - foot) * on
            return w
        arm = np.zeros(len(v))
        if kind in ('top', 'arm'):
            d_arm, s = self.sleeve(q, self.b['top']['sleeve'])
            if kind == 'arm':
                arm = np.ones(len(v))
            else:
                trunk = np.minimum(self.trunk(q, self.b['torso'], self.b['top']['shoulders']), self.hips(m))
                side, sleeve, _ = self.halves(q)                    # below the armpit the sleeve is a separate thing
                apart, blend = step(9, 17, s), .3 + 2.9 * step(17, 9, s)
                arm = step(-1, 1, ((trunk - d_arm) * (1 - apart) + (side - sleeve) * apart) / blend) * step(-6, 2, s)
            fore, hand = step(self.elbow - 4.2, self.elbow + 4.2, s), step(self.wrist - 1.6, self.wrist + 1.4, s)
            for side, on in (('L', left), ('R', ~left)):
                w['upperArm' + side], w['foreArm' + side], w['hand' + side] = arm * (1 - fore) * on, arm * fore * (1 - hand) * on, arm * hand * on
        rest = 1 - arm
        spine, chest, neck = up(j['spine'][2], 7), up(j['chest'][2], 8), up(j['neck'][2] + 1.5, 4)
        h = (x - j['head'][0]) * .55 + (z - j['head'][2]) * .835
        head = step(-3.6, .2, h)
        neck = np.maximum(neck, head) * (.35 if kind == 'collar' else 1)
        collar = .8 * step(3, 13, y) * step(131, 142, z) * (1 - neck)
        w['head'] = rest * neck * head
        w['neck'] = rest * neck * (1 - head)
        w['chest'] = rest * (1 - neck) * chest * (1 - collar)
        for side, on in (('L', left), ('R', ~left)):
            w['shoulder' + side] = rest * (1 - neck) * chest * collar * on
        w['spine'] = rest * (1 - chest) * spine
        low = rest * (1 - spine)
        hip = j['thighL']
        u = hip[2] - 2 - z + .35 * (y - hip[1]) + .28 * np.minimum(x, 0)
        leg = step(-6.5, 6.5, u) * (1 - .65 * step(5.5, 0, y) * step(74, 84, z))
        blend = np.maximum(3.0 * step(74, 82, z), .05)
        one = step(-12, 12, q[:, 1]) if kind == 'apron' else step(-1, 1, q[:, 1] / blend)   # an apron hangs from one leg to the other
        shin = step(4.8, -4.8, z - j['shinL'][2])
        for side, on in (('L', one), ('R', 1 - one)):
            w['thigh' + side], w['shin' + side] = low * leg * (1 - shin) * on, low * leg * shin * on
        w['hips'] = low * (1 - leg)
        return w


def ball(n, m):
    """Unit sphere, poles on x."""
    a, b = np.linspace(0, 2 * np.pi, n, endpoint=False), np.linspace(0, np.pi, m + 1)[1:-1]
    v = [(1, 0, 0)] + [(np.cos(t), np.sin(t) * np.cos(s), np.sin(t) * np.sin(s)) for t in b for s in a] + [(-1, 0, 0)]
    f = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    for k in range(m - 2):
        for i in range(n):
            p, r = 1 + k * n + i, 1 + k * n + (i + 1) % n
            f += [(p, p + n, r + n), (p, r + n, r)]
    last, o = len(v) - 1, 1 + (m - 2) * n
    f += [(last, o + (i + 1) % n, o + i) for i in range(n)]
    return np.array(v, np.float32), np.array(f, np.int32)


def mirrored(p):
    flip = V3(1, -1, 1)
    return p._replace(v=p.v * flip, t=p.t[:, ::-1], n=p.n * flip)


# ------------------------------------------------------------------ shoes

SHOES = {
    # sole: outline (x, y, radius) from heel to toe; height: top line of the upper over x; mouth: edge of the opening over x
    'sneaker': dict(outline=((3.7, 0, 3.35), (11, .3, 3.2), (18.8, .35, 4.6), (23.9, -.3, 3.85)), height=((0, 9), (4, 9.5), (8, 9.8), (11, 9.5), (14, 7.9), (17, 6.5), (20, 5.5), (24, 4.75), (28, 4.3)),
                    mouth=((0, 7.5), (2, 7.2), (5.5, 6.0), (9, 6.9), (11, 8.6), (12.5, 12), (14, 30)), rim=.5, edge=.22),
    'derby': dict(outline=((3.6, 0, 3.1), (11, .25, 2.9), (18.8, .35, 4.35), (24.6, -.25, 3.25)), height=((0, 8.6), (4, 9), (8, 9.2), (11, 8.7), (14, 7.2), (17, 6.0), (20, 5.0), (24, 4.35), (28, 4.0)),
                  mouth=((0, 7.1), (2, 6.7), (5.5, 5.4), (9, 6.2), (11, 7.9), (12.5, 12), (14, 30)), rim=.35, edge=.38),
    'flat': dict(outline=((3.3, 0, 2.85), (11, .2, 2.6), (18.8, .3, 4.15), (24.2, -.25, 3.2)), height=((0, 5.0), (4, 5.8), (8, 7.4), (11, 7.5), (14, 6.3), (17, 5.1), (20, 4.2), (24, 3.5), (28, 3.0)),
                 mouth=((0, 5.3), (1.5, 4.7), (6, 3.0), (11, 2.6), (16, 2.7), (18.6, 3.3), (20, 4.4), (21, 7), (22, 30)), rim=.3, edge=.12),
}


class Shoe:
    """Left shoe in centimetres: x from the heel (0) to the toe (28), y outwards, z from the floor. Turned out a little."""

    def __init__(self, body):
        b = self.b = body.b
        self.body, self.kind, self.k = body, b['shoe']['kind'], b['shoe']['size']
        self.s = SHOES[self.kind]
        a = np.radians(5)
        self.axes = np.array([(np.cos(a), np.sin(a), 0), (-np.sin(a), np.cos(a), 0), (0, 0, 1)], np.float32)
        ankle = body.j['footL']
        self.heel = V3(ankle[0], ankle[1], 0) - self.axes[0] * 5.6 * self.k

    def local(self, q):
        return ((q - self.heel) @ self.axes.T) / self.k

    def body_cm(self, v):
        return (np.asarray(v, np.float32) * self.k) @ self.axes + self.heel

    def line(self, v, grow=0):
        """Distance from the centre line over the local width of the outline."""
        p = np.array([(x, y, 0) for x, y, _ in self.s['outline']], np.float32)
        at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        flat = v * V3(1, 1, 0)
        zero, s = limb(flat, list(p), at, np.zeros(len(p)))
        return zero, spline(at, [r + grow for *_, r in self.s['outline']], s)

    def last(self, v, grow=0):
        """The full foot shape without opening; grow < 0 for the foot inside."""
        d, w = self.line(v, grow)
        h = spline(*zip(*self.s['height']), v[:, 0]) + grow
        e = spline((2, 9, 20, 27), (3.2, 2.7, 2.35, 2.2), v[:, 0])
        h = h - 1.5
        X, Z = d / w + 1e-4, np.maximum(v[:, 2] - 1.5, 0) / h + 1e-4
        k0 = (X ** e + Z ** e) ** (1 / e)
        return (k0 - 1) / (np.hypot(X ** (e - 1) / w, Z ** (e - 1) / h) * k0 ** (1 - e))

    def upper(self, v):
        s, x = self.s, v[:, 0]
        d = self.last(v)
        ay = np.abs(v[:, 1] + .1)
        if self.kind != 'flat':
            throat = step(11.5, 12.5, x) * step(20.2, 19.4, x)
            panel = step(10, 11.5, x) * step(21.3, 20.7, x) * step(3.3, 2.95, ay)
            d = d - .16 * panel + .3 * throat * step(1.15, .75, ay)                                 # facing with the gap under the laces
            d = d - .14 * step(7.0, 6.6, x) * step(6.8, 6.4, v[:, 2])                               # heel counter
        if self.kind == 'sneaker':
            d = d - .14 * step(22.9, 23.2, x + .25 * v[:, 1] ** 2 / 4)                               # toe cap
        if self.kind == 'derby':
            d = d - .05 * step(22.0, 22.2, x)
        d = hollow(d, v[:, 2] - spline(*zip(*s['mouth']), x), s['rim'], 3.5)
        if self.kind != 'flat':
            tongue = (v - V3(12.7, -.1, 8.1)) @ np.array([(-.5, 0, .87), (0, 1, 0), (.87, 0, .5)], np.float32).T
            d = smin(d, ellipsoid(tongue, (0, 0, 0), (2.3, 1.9, .36)), .3)
        return np.maximum(d, self.sole_top(x) - .7 - v[:, 2])

    def floor_line(self, x):
        """Underside: the toe springs up, a heel leaves an arch."""
        toe = (1.0 if self.kind == 'sneaker' else .7) * step(20, 29.5, x) ** 1.3
        arch = {'sneaker': .0, 'derby': 1.7, 'flat': .75}[self.kind]
        return toe + arch * step(7.3, 7.5, x) * step(17, 9, x)

    def sole(self, v):
        d, w = self.line(v, self.s['edge'])
        x, z = v[:, 0], v[:, 2]
        d = d - w
        if self.kind == 'sneaker':
            d = d + .10 * np.exp(-((z - self.floor_line(x) - .95) / .16) ** 2) - .12 * (z - 1.2) / 1.2
            tread = np.maximum(np.cos(x * 2 * np.pi / 1.45), 0) ** 2 * step(.75, .5, z - self.floor_line(x))
            d = d + .22 * tread * step(-1.2, -.2, d)
        return smax(d, np.maximum(self.floor_line(x) - z, z - self.sole_top(x)), .22 if self.kind == 'sneaker' else .1)

    def sole_top(self, x):
        return {'sneaker': spline((0, 8, 16, 22, 26, 28), (2.8, 2.4, 2.1, 2.1, 2.5, 2.8), x), 'derby': spline((0, 7, 12, 20, 28), (2.7, 2.6, 2.2, .85, 1.45), x),
               'flat': spline((0, 7, 12, 20, 28), (1.5, 1.4, 1.1, .6, 1.0), x)}[self.kind]

    def foot(self, v):
        """Foot and ankle in the shoe (skin or sock)."""
        d = np.maximum(self.last(v, -.45), 1.6 - v[:, 2])
        if self.kind != 'flat':
            d = smax(d, v[:, 2] - spline(*zip(*self.s['mouth']), v[:, 0]) + 1.6, 1)
        ankle = loft(v[:, 0], v[:, 1] - .2, v[:, 2], [(2, 5.5, 4, 3.8, 2.2, 2), (5, 5.3, 4.2, 4.0, 2.3, 2), (8.5, 5.4, 4.0, 3.9, 2.55, 2), (12, 5.2, 3.4, 3.6, 2.55, 2), (17, 5.0, 3.5, 4.0, 3.0, 2), (30, 5.0, 4.5, 5.2, 4.3, 2)])
        d = smin(d, ankle, 1.2)
        d = smin(d, ellipsoid(v, (5.6, 2.4, 8.3), (1.0, .55, 1.1)), 1.0)
        return smin(d, ellipsoid(v, (6.4, -2.05, 9.1), (1.1, .55, 1.1)), 1.0)

    def build(self):
        b, c, body = self.b, self.b['shoe'], self.body
        world = lambda f: lambda p: f(self.local((p / body.scale).astype(np.float32))) * self.k * body.scale
        box = lambda *v: self.body_cm([v])[0] * body.scale
        lo, hi = box(-2, -7.5, -.6) - V3(.01, .01, 0), box(30, 7.5, 13) + V3(.01, .01, 0)
        one = lambda n: np.ones((n, 3), np.float32)
        accent = np.asarray(linear(c['accent']))
        parts = []

        near = lambda v: self.local(v / body.scale)
        fine = lambda v: step(6, 3.5, np.abs(near(v)[:, 0] - 16)) * .5 + .5 * step(5.2, 6.2, near(v)[:, 2])
        sole_in = world(lambda v: self.sole(v) + .25)
        v, t, n = solid(world(self.upper), lo, hi, .0011, c['tris'][0], fine=fine, hidden=sole_in,
                        loops=[lambda v: near(v)[:, 2] - self.sole_top(near(v)[:, 0]) - .45])
        q = near(v)
        colour = one(len(v))
        if self.kind == 'derby':
            colour = colour * (1 - .45 * step(19, 27, q[:, 0]) - .35 * step(5, 0, q[:, 0]))[:, None]
        if self.kind == 'sneaker':                                  # coloured heel tab
            v, t, inside = split(v, t, q[:, 0] - 2.6)
            n = unit_rows(sample(lambda p: gradient(world(self.upper), p), v))
            colour = one(len(v))
            parts.append(Part('shoes', *pick(v, t[inside], n, colour * accent), 'foot'))
            v, t, n, colour = pick(v, t[~inside], n, colour)
        parts.append(Part('shoes', v, t, n, colour, 'foot'))

        v, t, n = solid(world(self.sole), lo, hi, .0011, c['tris'][1])
        parts.append(Part('sole', v, t, n, one(len(v)), 'foot'))

        gone = world(lambda v: np.maximum(self.last(v) + .2, v[:, 2] - spline(*zip(*self.s['mouth']), v[:, 0]) + 1.3))
        top = body.b['trousers']['hem'] + 6.5
        skin = solid(world(lambda v: np.maximum(self.foot(v), v[:, 2] * self.k - top)), lo, hi + V3(0, 0, .10), .0016, c['tris'][2], hidden=gone)
        material, tint = ('detail', linear(c['sock'])) if c.get('sock') else ('skin', (1, 1, 1))
        parts.append(Part(material, *skin, np.tile(np.asarray(tint, np.float32), (len(skin[0]), 1)), 'foot'))

        lace = c.get('lace')
        add = lambda points, r, tint, sides=4, flat=.5, up=None: parts.append(self.small(*bar(points, r, sides, flat, up), tint))
        on = lambda x, y, lift: self.drop_on(np.atleast_1d(x), np.atleast_1d(y)) + V3(0, 0, lift)
        if lace:
            tint, r = linear(lace), c['lace_width']
            xs = np.linspace(14.4, 19.4, 5)
            for i, x in enumerate(xs):
                y = np.linspace(-1.9, 1.9, 7)
                add(on(np.full(7, x), y - .1, .12 + .1 * (self.kind == 'sneaker')), r, tint)
                if i < 4:
                    for s in (1, -1):
                        y = np.linspace(-1.7, 1.7, 5)
                        add(on(x + .1 + (y * s + 1.7) / 3.4 * 1.3, y - .1, .05 + .06 * (s > 0)), r, tint)
            knot = on(13.8, -.1, .5)[0]
            for s in (1, -1):
                for curve, n in (([(0, 0, 0), (.3, 1.3, .55), (.7, 2.6, .1), (1.5, 3.3, -1.0), (2.3, 2.9, -1.1), (1.6, 1.4, .1), (.1, .1, .05)], 13),
                                 ([(0, 0, 0), (1.1, .9, .2), (2.5, 1.9, -.35), (3.9, 2.5, -1.3)], 7)):
                    curve = np.array(curve) * V3(1, s, 1)
                    t = np.linspace(0, len(curve) - 1, n)
                    curve = np.stack([spline(np.arange(len(curve)), curve[:, i], t) for i in range(3)], 1)
                    add(knot + curve, r * .85, tint, 4, .8)
            v, t = ball(7, 4)
            parts.append(self.small(v * V3(.5, .55, .38) + knot, t, tint))
        if self.kind == 'flat':
            p = on(21.7, -.15, .12)[0]
            v, t = ball(8, 5)
            for s in (1, -1):
                parts.append(self.small(v * V3(.55, 1.0, .28) @ np.array([(1, 0, 0), (0, 1, .1 * s), (0, -.1 * s, 1)]) + p + V3(.05, s * .95, .08), t, (.06, .055, .06)))
            parts.append(self.small(v * V3(.36, .34, .34) + p + V3(0, 0, .12), t, (.06, .055, .06)))
        for side, x0, x1, z in c.get('stitch', ()):
            x = np.linspace(x0, x1, 12)
            q = np.stack([x, np.full(12, 9. * side), np.full(12, 1.) * z], 1)
            add(self.slide(q, V3(0, -side, 0)) + V3(0, side * .03, 0), .07, accent, 4, 1)
        if self.kind == 'derby':
            y = np.linspace(-3.9, 3.7, 15)
            add(on(22.0 - .05 * y ** 2, y, .03), .09, (.05, .03, .02), 4)
        return parts + [mirrored(p) for p in parts]

    def small(self, v, t, tint):
        p = self.body.part('detail', self.body_cm(v), t, tint, 'foot', True)
        return p

    def slide(self, p, way, steps=30):
        p = np.asarray(p, np.float32)
        for _ in range(steps):
            p = p + np.asarray(way, np.float32) * np.clip(self.upper(p), -1, 3)[:, None] * .8
        return p

    def drop_on(self, x, y):
        return self.slide(np.stack([x, y, np.full(len(x), 11.)], 1).astype(np.float32), V3(0, 0, -1))


# ------------------------------------------------------------------ people

def build(b, joints):
    body, head = Body(b, joints), Head(b, joints)
    k = body.scale
    shirt, pants, bust, hand = (body.field(f) for f in (body.shirt, body.pants, body.bust, body.hand))
    box = lambda *v: np.array(v) * k
    full = lambda v: np.ones((len(v), 3), np.float32)
    trousers, top = b['trousers'], b['top']
    ends = lambda v: np.maximum(.75 * step(trousers['hem'] + 12, trousers['hem'] + 3, v[:, 2] / k), .4 * step(12, 6, np.abs(v[:, 2] / k - 50)))
    cuffs = lambda v: np.maximum(.6 * np.maximum(step(5, 3.5, np.abs(v[:, 2] / k - top['neck'][0])), step(4, 2, np.abs(v[:, 2] / k - top['hem']))), .5 * step(3.5, 2, np.abs(body.sleeve(v / k, np.ones(9))[1] - top['length'] * body.wrist)))
    # Only what cannot be seen is left out: the shirt inside the trousers or the other way round, skin under cloth
    if top.get('tucked'):
        inside_out = dict(hidden=lambda p: pants(p) + .35 * k), {}
    else:
        inside_out = {}, dict(hidden=lambda p: (top['hem'] + 4) * k - p[:, 2])
    v, t, n = solid(shirt, box(-22, -62, 84), box(20, 62, 158), .0026, b['tris'][0], fine=cuffs, **inside_out[0],
                    loops=[lambda v: body.neckline(v / k) + 1.6, lambda v: v[:, 2] / k - (trousers['top'] + .9 if top.get('tucked') else top['hem'] + .8),
                           lambda v: np.where(np.abs(v[:, 1]) < 18 * k, -1, body.sleeve(v / k, np.ones(9))[1] - top['length'] * body.wrist + .7)])
    cloth, pieces = [Part('shirt', v, t, n, full(v), 'top')], []
    for value, tint in b.get('patches', ()):                        # parts of it in a colour of their own
        v, t, inside = split(v, t, value(body, v / k))
        n = unit_rows(sample(lambda p: gradient(shirt, p), v))
        pieces.append(Part('detail', *pick(v, t[inside], n, full(v) * linear(tint).astype(np.float32)), 'top'))
        v, t, n = pick(v, t[~inside], n)
    parts = [Part('shirt', v, t, n, full(v), 'top')]
    v, t, n = solid(pants, box(-22, -27, 1), box(18, 27, 112), .0024, b['tris'][1], fine=ends, **inside_out[1], loops=[lambda v: body.hem(v / k) + .8])
    parts.append(Part('pants', v, t, n, full(v), 'legs'))
    cloth.append(parts[-1])
    parts += pieces
    parts += head.skin_mesh(b['tris'][2], bust, lambda p: np.minimum(np.maximum(shirt(p) + .5 * k, body.neckline(p / k) + 2.5), (head.hair(head.local(p)) + .3) * head.scale),
                            lambda p: body.neckline(p / k))
    parts += head.hair_mesh(b['tris'][4])
    v, t, n = solid(hand, box(-12, 14, 60), box(24, 62, 140), .0015, b['tris'][3], hidden=lambda p: np.minimum(shirt(p) + .5 * k, body.sleeve(p / k, np.ones(9))[1] - top['length'] * body.wrist + 4.5), fine=lambda v: .7 * step(4, 2, np.abs(body.sleeve(v / k, np.ones(9))[1] - top['length'] * body.wrist)))
    bare = lambda p: p if not b.get('gloves') else p._replace(material='detail', colour=np.tile(linear(b['gloves']).astype(np.float32), (len(p.v), 1)))
    parts.append(bare(Part('skin', v, t, n, full(v), 'arm')))
    parts.append(mirrored(parts[-1]))
    for side in (1, -1):
        parts += [*head.eyeball(side), head.brow(side), head.lash(side), *map(bare, body.nails(side))]
    parts += Shoe(body).build()
    parts += [settle(p, body, cloth) for p in b['extras'](body, head)]
    return body, parts


def settle(p, body, cloth):
    """Lift what was laid on the exact field of a garment by as much as the thinned garment strays from it."""
    if not p.thin or p.kind not in ('top', 'legs'):
        return p
    garment, field = (cloth[0], body.shirt) if p.kind == 'top' else (cloth[1], body.pants)
    tree = BVHTree.FromPolygons(garment.v.tolist(), garment.t.tolist())
    wanted = field((p.v / body.scale).astype(np.float32)) * body.scale
    v = p.v.copy()
    for i, (x, lift) in enumerate(zip(p.v.tolist(), wanted.tolist())):
        at, n, *_ = tree.find_nearest(x)
        v[i] += np.array(n) * np.clip(lift - (Vector(x) - at).dot(n), -.004, .004)
    return p._replace(v=v, n=vertex_normals(v, p.t))


def extras_man_a(body, head):
    neck = lambda q: head.field(q * body.scale) / body.scale
    return head.glasses() + body.belt((.10, .055, .035)) + [body.collar(neck, body.shirt, 4.6, .2, 4)] + body.placket(144, 103, 3.2, np.linspace(141, 107, 6)) \
        + body.jeans_seams((.55, .55, .58), 'pants', False) + body.watch(1, (.06, .05, .05))


def extras_man_b(body, head):
    neck = lambda q: head.field(q * body.scale) / body.scale
    return [body.collar(neck, body.shirt, 4.3, .2, 0)] + body.placket(144, 131, 3, (141.5, 136.5), button=(.35, .37, .4)) \
        + body.jeans_seams((.36, .22, .10), 'detail') + body.lanyard((.05, .16, .34))


def extras_woman_a(body, head):
    return [body.neckband(1.15)] + body.jeans_seams((.55, .55, .58), 'pants', False)


def extras_woman_b(body, head):
    return [body.neckband(.8)] + body.belt((.16, .085, .05)) + body.jeans_seams((.36, .22, .10), 'detail') + body.watch(-1, (.30, .17, .11), (.95, .93, .9))


def extras_cleaner(body, head):
    return [body.neckband(1.3)] + body.apron((.86, .30, .36), (.98, .93, .86))


def extras_manager(body, head):
    neck = lambda q: head.field(q * body.scale) / body.scale
    return head.glasses((.42, .30, .12)) + body.belt((.045, .035, .03)) + [body.collar(neck, body.shirt, 4.8, .2, 2)] + body.tie((.42, .035, .05), 142.6, 104) \
        + body.jeans_seams((.55, .55, .58), 'pants', False) + body.watch(1, (.06, .05, .05))


def extras_expert(body, head):
    neck = lambda q: head.field(q * body.scale) / body.scale
    black, f = (.03, .03, .03), body.shirt
    z = np.linspace(145, 105.5, 24)
    zip_ = body.ribbon('detail', f, body.reach(f, np.stack([0 * z + 30, 0 * z, z], 1), V3(-1, 0, 0)), 1.3, .25, black, across=V3(0, 1, 0))
    at = body.reach(f, [V3(30, 3.8, 131)], V3(-1, 0, 0))[0]
    sign = [body.part('detail', v, t, tint, 'chest', True) for v, t, tint in emblem(at, unit_rows(gradient(f, at[None], .05))[0], (0, 0, 1), 2.6)]
    # Bands that shine: round the chest, the sleeves and the legs
    band = lambda field, centre, axis, kind, sides, far, lift=.3: body.ring(field, centre, axis, V3(1, 0, 0), ((-1.8, .02), (-1.7, lift), (1.7, lift), (1.8, .02)), sides, 'detail', (.74, .77, .74), kind, far)
    down = unit(body.arm[1] - body.arm[0])
    limbs = [band(lambda q: body.halves(q)[1], body.arm[0] + down * 18.5, down, 'arm', 20, 9), band(body.pants, body.j['shinL'] * V3(1, 1, 0) + V3(0, 0, 33), V3(0, 0, 1), 'legs', 22, 11)]
    bands = [band(lambda q: body.halves(q)[0], V3(0, 0, 119), V3(0, 0, 1), 'top', 40, 28)] + limbs + [mirrored(p) for p in limbs]
    return head.cap((.67, .34, .018), (.03, .032, .035)) + head.goggles((.07, .075, .08), (.10, .9, .35)) + head.respirator((.06, .065, .07), (.85, .09, .28)) \
        + [body.collar(neck, f, 4.4, -.2, 2, 168), zip_] + sign + body.belt((.03, .03, .03)) + body.harness((.03, .032, .035), (.08, .42, .07), (.03, .03, .03)) \
        + bands


MAN = [(96, 0, 10.5, 10.2, 15.3, 2.3), (102.5, 0, 10.3, 9.5, 14.9, 2.3), (106, .2, 11.2, 10.4, 15.6, 2.25), (113, 0, 11.3, 10.1, 15.5, 2.2), (123, -.6, 11.8, 10.8, 16.4, 2.25),
       (132, -1.2, 12.0, 11.6, 17.2, 2.3), (138, -1.8, 10.9, 11.7, 16.6, 2.2), (143.5, -2.4, 8.3, 10.0, 13.2, 2.1), (148, -2.5, 6.2, 7.2, 8.0, 2), (153, -1.8, 5.0, 5.2, 5.4, 2), (158, -.8, 3, 3, 3, 2)]
WOMAN = [(90, -.5, 9.6, 11.8, 17.6, 2.25), (96, 0, 10.0, 10.9, 16.6, 2.2), (102.5, 0, 9.6, 9.2, 14.2, 2.2), (107, 0, 9.4, 8.6, 13.2, 2.15), (113, 0, 9.4, 8.8, 13.3, 2.1), (121, -.6, 9.8, 9.6, 14.4, 2.1),
         (130, -1.2, 9.9, 10.4, 15.4, 2.15), (137, -1.8, 9.0, 10.4, 14.9, 2.1), (143, -2.3, 7.2, 8.6, 11.8, 2), (147.5, -2.5, 5.7, 6.5, 7.2, 2), (153, -1.8, 4.4, 4.6, 4.8, 2), (158, -.8, 3, 3, 3, 2)]
MAN_HIPS = [(78, 0, 4, 5, 9, 2), (84, -.3, 7.6, 10.4, 15.6, 2.2), (89, -.5, 9.2, 11.6, 16.9, 2.25), (94, -.2, 10.4, 11.4, 16.8, 2.3), (99, 0, 10.6, 10.5, 16.0, 2.3), (105, 0, 10.5, 9.9, 15.3, 2.3)]
MAN_LEGS = [(3, -.9, 6.5, 6.7, 5.9, 2), (9, -1.1, 6.3, 6.5, 5.8, 2), (20, -1.5, 5.7, 6.1, 5.7, 2), (34, -.8, 5.6, 6.9, 6.1, 2), (43, .2, 5.9, 6.7, 6.3, 2), (52, .9, 6.5, 6.4, 6.6, 2), (64, .7, 7.5, 7.7, 7.6, 2),
            (78, .4, 8.4, 8.8, 8.5, 2.05), (88, .1, 8.4, 9.0, 8.6, 2.1), (96, 0, 6, 6, 6, 2)]
WOMAN_HIPS = [(78, 0, 4, 5, 9, 2), (84, -.4, 7.6, 11.0, 16.6, 2.2), (89, -.6, 9.0, 12.0, 17.9, 2.2), (94, -.3, 9.8, 11.8, 17.5, 2.2), (99, 0, 10.0, 10.4, 15.9, 2.2), (105, 0, 9.6, 9.0, 14.1, 2.2), (109, 0, 9.5, 8.7, 13.5, 2.2)]
WOMAN_LEGS = [(3, -1.9, 4.3, 4.7, 4.4, 2), (13, -1.9, 4.3, 4.8, 4.4, 2), (20, -1.7, 4.4, 5.2, 4.7, 2), (34, -.8, 4.9, 6.3, 5.5, 2), (43, .2, 5.3, 6.0, 5.7, 2), (52, .8, 6.0, 5.9, 6.1, 2), (64, .6, 7.3, 7.5, 7.5, 2),
              (78, .4, 8.5, 9.0, 8.8, 2.05), (88, .1, 8.5, 9.2, 9.1, 2.1), (96, 0, 6, 6, 6, 2)]


def sleeves(body, q):
    """Below zero on the sleeves, from above the elbow down."""
    side, arm, s = body.halves(q)
    return np.maximum(body.elbow - 5 - s, arm - side).astype(np.float32)


BUST = [((6.0, 6.9, 127.5), (4.6, 5.4, 5.2), 3.2)]

PEOPLE = {
    # Light blue office shirt with long sleeves, chinos, leather shoes, glasses
    'man_a': dict(extras=extras_man_a, tris=(3700, 3300, 4700, 1400, 2200), shoe=dict(kind='derby', size=1.0, accent='#1c0f08', sock='#23262e', lace='#1a100a', lace_width=.17, tris=(1300, 500, 260)), sole='#1d1512',
                  height=1.74, shoulder=.168, hip=.092, seed=1, face=dict(size=1.03, hair='part', lips=.8, mouth=2.6, smile=.34, jaw=.98, blush=.35), hand=1.0, arm=1.0,
                  torso=MAN, top=dict(shoulders=(4.6, 5.3), sleeve=(5.5, 5.9, 5.6, 5.1, 4.9, 4.7, 4.2, 3.7, 3.7), length=.965, hem=97, tucked=True, neck=(149.0, .20), folds=1),
                  trousers=dict(hips=MAN_HIPS, legs=MAN_LEGS, hem=5.4, top=103, folds=1, stack=.55),
                  mouth='#b87866', skin='#e0b194', hair='#1d1613', shirt='#9db6cf', pants='#2c3444', shoes='#7a4526'),
    # Polo shirt, jeans, white trainers, a badge on a lanyard
    'man_b': dict(extras=extras_man_b, tris=(3800, 3500, 5000, 1700, 1900), shoe=dict(kind='sneaker', size=1.01, accent='#8d9299', sock='#d8d8d6', lace='#f3f2ee', lace_width=.26, tris=(1200, 700, 220)), sole='#efede8',
                  height=1.71, shoulder=.174, hip=.094, seed=2, face=dict(size=1.03, hair='crew', lips=.9, mouth=2.6, smile=.4, width=1.02, jaw=1.04, chin=1.1, nose_width=1.1, neck=5.6, brows=1.15, beard=.5, tilt=1, open=.9), hand=1.0, arm=1.08,
                  torso=[(z, x, f + 1.1, r + .5, w + (.3 if z > 118 else 1.6), e) for z, x, f, r, w, e in MAN], top=dict(shoulders=(4.9, 5.7), sleeve=(5.8, 6.4, 6.4, 6.2, 6.1, 6, 6, 6, 6), length=.44, hem=93.5, neck=(149.2, .20), folds=.9),
                  trousers=dict(hips=[(z, x, f + .5, r + .3, w + .4, e) for z, x, f, r, w, e in MAN_HIPS], legs=[(z, x, f + .2, r + .3, w + .25, e) for z, x, f, r, w, e in MAN_LEGS], hem=6.2, top=103, folds=1, stack=.55, slant=.8),
                  mouth='#a9695a', skin='#cf9c78', hair='#15110f', shirt='#4c5358', pants='#3c5270', shoes='#e6e3dc'),
    # Knitted jumper, cropped trousers, flats
    'woman_a': dict(extras=extras_woman_a, tris=(4300, 3200, 4800, 1400, 3200), shoe=dict(kind='flat', size=.88, accent='#1f1c1d', tris=(800, 400, 900)), sole='#2a211c',
                  height=1.61, shoulder=.141, hip=.090, seed=3, face=dict(size=.985, hair='bob', lips=.95, mouth=2.25, smile=.65, width=.94, jaw=1.04, chin=.8, chin_out=-.3, cheek=.9, brow_in=.3, brow=.72, nose=.75, nose_width=.84, neck=4.7, adam=0, brows=.95, brow_z=.1, eye=1.56, open=1.02, lashes=1, blush=.8, ears=.9), hand=.97, arm=.84, masses=BUST,
                    torso=[(z, x, f + .5, r + .5, w + (.5 if z > 118 else 1.5), e) for z, x, f, r, w, e in WOMAN], top=dict(shoulders=(4.2, 4.3), sleeve=(4.6, 5.4, 5.1, 4.8, 4.7, 4.7, 4.4, 3.7, 3.5), length=.97, hem=94, neck=(147.4, .42), folds=.8, rib=.55),
                    trousers=dict(hips=WOMAN_HIPS, legs=WOMAN_LEGS, hem=12.5, top=105, folds=.75, stack=.25, slant=.3),
                    mouth='#cb7a70', skin='#efc8ac', hair='#2a1c15', shirt='#e9e0d2', pants='#3a3a40', shoes='#1f1c1d'),
    # T-shirt tucked into jeans, trainers
    'woman_b': dict(extras=extras_woman_b, tris=(3300, 3400, 4800, 1700, 3000), shoe=dict(kind='sneaker', size=.89, accent='#b5766a', sock='#f2f0ec', lace='#ffffff', lace_width=.26, tris=(1200, 700, 220)), sole='#f4f2ee',
                  height=1.66, shoulder=.144, hip=.092, seed=4, face=dict(size=.985, hair='tail', lips=1.05, mouth=2.4, smile=.7, width=.95, jaw=.97, chin=.85, cheek=.95, brow_in=.3, chin_out=-.2, brow=.75, nose=.85, nose_width=.9, neck=4.8, adam=0, brows=1, brow_z=.1, eye=1.54, open=1.02, tilt=4, lashes=1, blush=.7, ears=.9), hand=.97, arm=.86, masses=BUST,
                    torso=WOMAN, top=dict(shoulders=(4.1, 4.1), sleeve=(4.4, 5.3, 5.5, 5.5, 5.4, 5, 5, 5, 5), length=.50, hem=99, tucked=True, neck=(146.0, .5), folds=.9),
                    trousers=dict(hips=WOMAN_HIPS, legs=[(z, x, f + (.5 if z < 40 else .1), r + (.5 if z < 40 else .1), w + (.5 if z < 40 else .1), e) for z, x, f, r, w, e in WOMAN_LEGS], hem=7.5, top=106, folds=.9),
                    mouth='#c27568', skin='#e6b898', hair='#3b241a', shirt='#b5766a', pants='#465a78', shoes='#ece9e4'),
    # The cleaner: permed hair, an apron, sleeve covers and rubber gloves
    'cleaner': dict(extras=extras_cleaner, tris=(3600, 3000, 4800, 1500, 4200), shoe=dict(kind='sneaker', size=.9, accent='#c9c4ba', sock='#f2f0ec', lace='#ffffff', lace_width=.26, tris=(1100, 600, 220)), sole='#efede8',
                    height=1.58, shoulder=.150, hip=.094, seed=5, face=dict(size=1.0, hair='perm', lips=1.15, mouth=2.3, smile=.1, width=1.0, jaw=1.06, chin=.8, chin_out=-.5, cheek=1.45, brow_in=.05, brow=.5, nose=.7, nose_width=1.0, neck=4.9, adam=0, brows=.62, brow_z=.35, eye=1.5, open=.9, tilt=0, fold=.13, lashes=.7, blush=1.3, ears=.95), hand=1.06, arm=1.02,
                    gloves='#f2b81e', patches=[(sleeves, '#4f86b8')], masses=BUST + [((3.0, 0, 106), (10.5, 14.5, 13), 5)],
                    torso=[(z, x, f + 1.6, r + 1.4, w + (1.0 if z > 118 else 2.4), e) for z, x, f, r, w, e in WOMAN], top=dict(shoulders=(4.5, 5.0), sleeve=(5.2, 6.0, 5.8, 5.6, 5.9, 6.1, 5.9, 5.0, 4.0), length=.95, hem=92, neck=(147.0, .32), folds=.9),
                    trousers=dict(hips=[(z, x, f + 1.0, r + .8, w + 1.0, e) for z, x, f, r, w, e in WOMAN_HIPS], legs=[(z, x, f + .5, r + .5, w + .6, e) for z, x, f, r, w, e in WOMAN_LEGS], hem=7, top=105, folds=1, stack=.5),
                    mouth='#c2483f', skin='#e0ae88', hair='#2b2523', shirt='#b59ccb', pants='#3a3f4c', shoes='#e9e6df'),
    # The manager: white shirt over a small belly, a tie, gold glasses, hair combed back
    'manager': dict(extras=extras_manager, tris=(3800, 3200, 4800, 1400, 2200), shoe=dict(kind='derby', size=1.0, accent='#0c0a09', sock='#16181d', lace='#0c0a09', lace_width=.17, tris=(1200, 500, 240)), sole='#141110',
                    height=1.75, shoulder=.170, hip=.094, seed=6, face=dict(size=1.04, hair='slick', lips=.7, mouth=2.6, smile=-.42, width=1.03, jaw=1.1, chin=1.1, cheek=1.05, brow=1.15, brow_in=-.45, nose=1.1, nose_width=1.1, neck=5.8, brows=1.2, open=.85, tilt=4, beard=.25, blush=.7), hand=1.02, arm=1.02,
                    masses=[((3.4, 0, 110), (10.6, 13.6, 10.5), 5)],
                    torso=[(z, x, f + .8, r + .6, w + .8, e) for z, x, f, r, w, e in MAN], top=dict(shoulders=(4.7, 5.5), sleeve=(5.6, 6.1, 5.8, 5.3, 5.1, 4.9, 4.4, 3.8, 3.8), length=.965, hem=97, tucked=True, neck=(149.0, .20), folds=.9),
                    trousers=dict(hips=[(z, x, f + .7, r + .5, w + .8, e) for z, x, f, r, w, e in MAN_HIPS], legs=[(z, x, f + .3, r + .3, w + .4, e) for z, x, f, r, w, e in MAN_LEGS], hem=5.4, top=103, folds=1, stack=.55),
                    mouth='#a9695a', skin='#dca583', hair='#1b1918', shirt='#eef0f2', pants='#262a33', shoes='#15110f'),
    # From the pest control company: a yellow overall, gloves, a mask, goggles that see through walls and two bottles on the back
    'expert': dict(extras=extras_expert, tris=(4200, 3200, 3000, 1500, 900), shoe=dict(kind='derby', size=1.06, accent='#0c0c0d', sock='#0c0c0d', lace='#0c0c0d', lace_width=.26, tris=(1200, 500, 240)), sole='#0e0e0f',
                   height=1.80, shoulder=.178, hip=.096, seed=8, face=dict(size=1.03, hair='capped', width=1.02, jaw=1.06, chin=1.05, neck=5.9, mouth=2.6), hand=1.06, arm=1.1,
                   gloves='#17191a', patches=[(lambda body, q: 138.5 - q[:, 2], '#1f2224')],
                   torso=[(z, x, f + 1.3, r + 1.1, w + 1.3, e) for z, x, f, r, w, e in MAN], top=dict(shoulders=(5.0, 6.0), sleeve=(6.1, 6.7, 6.4, 6.0, 5.8, 5.6, 5.2, 4.4, 4.1), length=.95, hem=97, tucked=True, neck=(149.4, .20), folds=1.1),
                   trousers=dict(hips=[(z, x, f + 1.2, r + .9, w + 1.2, e) for z, x, f, r, w, e in MAN_HIPS], legs=[(z, x, f + .7, r + .7, w + .8, e) for z, x, f, r, w, e in MAN_LEGS], hem=5.6, top=103, folds=1.1, stack=.7),
                   mouth='#a9604f', skin='#d9a27c', hair='#16120f', shirt='#d8a024', pants='#d8a024', shoes='#151617'),
}

COLOURS = {'eye': '#f4f1ec', 'iris': '#4a2c18', 'mouth': '#b5695c'}
ROUGHNESS = {'eye': .08, 'iris': .06, 'skin': .58, 'mouth': .42, 'hair': .5, 'shirt': .88, 'pants': .86, 'shoes': .5, 'sole': .75, 'detail': .5}


def colour_of(b, material):
    return b.get(material) or COLOURS.get(material, '#ffffff')


def shaded(parts, reach=.07, rays=40):
    """How open each vertex is to its surroundings, as a colour factor: shade turns a little warm."""
    solids = [p for p in parts if not p.thin]
    offset = np.cumsum([0] + [len(p.v) for p in solids])
    tree = BVHTree.FromPolygons(np.concatenate([p.v for p in solids]).tolist(), np.concatenate([p.t + o for p, o in zip(solids, offset)]).tolist())
    i = np.arange(rays) + .5
    z, a = np.sqrt(1 - i / rays), i * 2.39996
    fan = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)
    out = []
    for p in parts:
        side = unit_rows(np.cross(p.n, np.where(np.abs(p.n[:, 2:]) < .9, V3(0, 0, 1), V3(1, 0, 0))))
        frames = np.stack([side, np.cross(p.n, side), p.n], 1)
        start = (p.v + p.n * (2e-3 if p.thin else 6e-4)).tolist()
        open_ = np.empty(len(p.v), np.float32)
        for k, (o, rays_) in enumerate(zip(start, (fan @ frames).tolist())):
            shade = 0
            for d in rays_:
                hit = tree.ray_cast(o, d, reach)[3]
                if hit is not None:
                    shade += 1 - hit / reach
            open_[k] = 1 - shade / rays
        if not p.thin and p.material not in ('shoes', 'sole'):      # even out between neighbours
            total, count = open_ * 2, np.full(len(p.v), 2.0)
            for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
                np.add.at(total, p.t[:, a], open_[p.t[:, b]])
                np.add.at(count, p.t[:, a], 1)
            open_ = total / count
        out.append(np.clip(open_[:, None], .08, 1) ** np.array([.95, 1.1, 1.2]))
    return np.concatenate(out)


def skin_weights(body, p):
    if p.kind in PARENTS:
        return {p.kind: np.ones(len(p.v), np.float32)}
    return body.weights(p.v, p.kind)


def assemble(name, b, rig, body, parts):
    me = bpy.data.meshes.new(name + '_mesh')
    names = list(dict.fromkeys(p.material for p in parts))
    offset = np.cumsum([0] + [len(p.v) for p in parts])
    me.from_pydata(np.concatenate([p.v for p in parts]), [], np.concatenate([p.t + o for p, o in zip(parts, offset)]))
    for n in names:
        m = bpy.data.materials.new(n)
        m.use_backface_culling = True
        shader = m.node_tree.nodes['Principled BSDF']
        shader.inputs['Base Color'].default_value = (*linear(colour_of(b, n)), 1)
        shader.inputs['Roughness'].default_value = ROUGHNESS[n]
        me.materials.append(m)
    me.polygons.foreach_set('material_index', np.concatenate([np.full(len(p.t), names.index(p.material), np.int32) for p in parts]))
    me.shade_smooth()
    colour = np.concatenate([p.colour for p in parts]) * shaded(parts)
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[colour, np.ones(len(colour))].astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(np.concatenate([p.n for p in parts]))

    w = np.zeros((offset[-1], len(BONES)), np.float32)
    for p, o in zip(parts, offset):
        for bone, x in skin_weights(body, p).items():
            w[o:o + len(p.v), BONES.index(bone)] = x
    w[w < np.sort(w, 1)[:, -4:-3]] = 0                              # four bones per vertex
    w[w < .01] = 0
    w /= w.sum(1, keepdims=True)
    ob = bpy.data.objects.new(name + '_body', me)
    bpy.context.scene.collection.objects.link(ob)
    for i, bone in enumerate(BONES):
        group = ob.vertex_groups.new(name=bone)
        for k in np.flatnonzero(w[:, i]).tolist():
            group.add([k], float(w[k, i]), 'REPLACE')
    ob.parent = rig
    ob.modifiers.new('rig', 'ARMATURE').object = rig
    print(name, 'triangles', len(me.polygons), 'vertices', len(me.vertices), {n: sum(len(p.t) for p in parts if p.material == n) for n in names})


def repack(path):
    """Rewrite the file with bytes for colours and weights, and with the plain material names (Blender numbers repeated ones)."""
    data = open(path, 'rb').read()
    size = int.from_bytes(data[12:16], 'little')
    doc, binary = json.loads(data[20:20 + size]), data[28 + size:]
    for m in doc['materials']:
        m['name'] = re.sub(r'\.\d+$', '', m['name'])
    small = {p['attributes'][n]: n for m in doc['meshes'] for p in m['primitives'] for n in ('COLOR_0', 'WEIGHTS_0')}
    types, width = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}, {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    views, out = [], bytearray()
    for i, a in enumerate(doc['accessors']):
        view = doc['bufferViews'][a['bufferView']]
        x = np.frombuffer(binary, types[a['componentType']], a['count'] * width[a['type']], view.get('byteOffset', 0) + a.get('byteOffset', 0))
        if i in small:
            x = x.reshape(a['count'], -1) / (1 if x.dtype == np.float32 else np.iinfo(x.dtype).max)
            b = np.round(x * 255).astype(int)
            if small[i] == 'WEIGHTS_0':                             # must add up to one exactly
                b[np.arange(len(b)), b.argmax(1)] += 255 - b.sum(1)
            if b.shape[1] == 3:
                b = np.c_[b, np.full(len(b), 255)]
            x = np.clip(b, 0, 255).astype(np.uint8)
            a.update(componentType=5121, normalized=True, type='VEC4')
            a.pop('min', 0), a.pop('max', 0)
        a.pop('byteOffset', 0)
        a['bufferView'] = len(views)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': x.nbytes, **({'target': view['target']} if 'target' in view else {})})
        out += x.tobytes() + bytes(-x.nbytes % 4)
    doc['bufferViews'], doc['buffers'] = views, [{'byteLength': len(out)}]
    head = json.dumps(doc, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    chunk = lambda kind, body: len(body).to_bytes(4, 'little') + kind + body
    body = chunk(b'JSON', head) + chunk(b'BIN\0', bytes(out))
    open(path, 'wb').write(b'glTF' + (2).to_bytes(4, 'little') + (12 + len(body)).to_bytes(4, 'little') + body)


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    out, wanted = args[0], args[1:] or list(PEOPLE)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in wanted:
        b = PEOPLE[name]
        joints = skeleton(b)
        body, parts = build(b, joints)
        assemble(name, b, armature(name, joints), body, parts)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_animations=False, export_skins=True, export_vertex_color='ACTIVE')
    repack(out)


if __name__ == '__main__':
    main()
