"""The rival as the game shows it: thin parts, and the pictures that the fine ones are baked into. Run by build.mjs after
spider.py, with a Python that has bpy: game.py → body.json, body.bin and the pictures"""
import glob, os, sys, json
from pathlib import Path
import bpy
sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
HERE = ROOT / 'node_modules/.cache/rival'
sys.path.append(os.path.dirname(glob.glob(os.path.join(sys.prefix, 'lib/python3*/site-packages/bpy/5.1/python/lib/python3*/site-packages/openvdb*.so'))[0]))
for folder in ('scripts/chase', 'scripts/rider/rival', 'scripts/rider'): sys.path.insert(0, str(ROOT / folder))
ONLY = sys.argv[1:]; sys.argv = ['game.py', '--', str(HERE)]
import numpy as np
from mathutils.kdtree import KDTree
import people as K
import surface
import bake
import look

REST = json.loads((HERE / 'skeleton.json').read_text()); BONES, LEGS = REST['bones'], REST['legs']; AT = {n: (np.array(p), np.array(q)) for n, (p, q, *_) in REST['rest'].items()}
OLD = list(REST['parts'])                                                                                       # the bones that the weights of the fine parts go by
# part: triangles of one of a pair, is it one, how much finer than the rest on the picture
PARTS = dict(under=(900, 0, .6), plates=(1500, 0, 1.2), belly=(600, 0, 1), trousers=(1500, 0, .7), cord=(900, 0, .8), knot=(360, 0, .8), knee=(260, 1, .8), shin=(620, 1, .7), foot=(560, 1, .8), claws=(180, 1, .6),
             upper=(560, 1, .9), forearm=(420, 1, .8), bandage=(480, 1, .8), wrist=(260, 1, .7), fist=(620, 1, .9), palm=(800, 1, .9), nails=(150, 1, .5), head=(1800, 0, 1.7), jaws=(420, 1, 1.5), fang=(140, 1, 1), palp=(180, 1, 1),
             pauldron=(800, 0, 1.1), straps=(460, 0, .8), scarf=(1300, 0, 1.1), sac=(800, 0, 1))
HAIR = dict(whiskers=(190, 1.5), headhair=(120, 1.5), upperhair=(130, 1.5), forearmhair=(50, 1.5), sachair=(60, 1.5))        # how many strands are left, and how much thicker
HIGH, LOW = [], []


def thin(v, t, target):
    me = bpy.data.meshes.new('thin'); me.from_pydata(v.tolist(), [], t.tolist()); ob = bpy.data.objects.new('thin', me); bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, target / len(t)); m.use_collapse_triangulate = True
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); out = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', out); f = np.array([p.vertices[:] for p in e.polygons], np.int32)
    bpy.data.objects.remove(ob); return out.reshape(-1, 3), f


def keep(name, material, v, t, n, w, uv=None, twin=False):
    """w: weights by the bones of the game"""
    swap = [BONES.index(b[:-1] + {'L': 'R', 'R': 'L'}[b[-1]] if b[-1] in 'LR' else b[:4] + {'L': 'R', 'R': 'L'}[b[4]] + b[5:] if b.startswith('leg') else b) for b in BONES]
    for side in (0, 1) if twin else (0,):
        LOW.append(dict(name=name, material=material, side=side, uv=uv, v=(v * [-1, 1, 1] if side else v).astype(np.float32), n=(n * [-1, 1, 1] if side else n).astype(np.float32), t=(t[:, ::-1] if side else t).astype(np.int32), w=(w[:, swap] if side else w).astype(np.float32)))


def renamed(w):
    """Weights of the fine parts → by the bones of the game"""
    out = np.zeros((len(w), len(BONES)), np.float32)
    for i, b in enumerate(OLD):
        if w[:, i].any(): out[:, BONES.index(b)] += w[:, i]
    return out


for name, (target, pair, _) in PARTS.items():
    d = np.load(HERE / 'parts' / f'{name}.npz'); v, t, c, w = d['v'], d['t'], d['c'], d['w']
    if pair: half = len(v) // 2; v, c, w, t = v[:half], c[:half], w[:half], t[(t < half).all(1)]
    HIGH.append(dict(name=name, material=str(d['material']), v=v, t=t, c=c)); lv, lt = thin(v, t, target)
    tree = KDTree(len(v)); [tree.insert(p, i) for i, p in enumerate(v)]; tree.balance(); near = [tree.find(p)[1] for p in lv]
    keep(name, str(d['material']), lv, lt, K.vertex_normals(lv, lt), renamed(w[near]), twin=bool(pair))


def spikes(roots, mids, tips, radius, tone, w, pair=False):
    """Hair: three sides, and a bend if there is a middle"""
    V, T, N, U, W = [], [], [], [], []; n = 0
    for i, (a, b) in enumerate(zip(roots, tips)):
        way = K.unit(b - a); x = K.unit(np.cross(way, [.3, .1, 1])); y = np.cross(x, way); rings = [(a, 1, 0)] + ([(mids[i], .8, .5)] if mids is not None else [])
        for p, k, u in rings:
            for g in (0, 2.094, 4.189): o = x * np.cos(g) + y * np.sin(g); V.append(p + o * radius[i] * k); N.append(o); U.append((u, tone[i]))
        V.append(b); N.append(way); U.append((1, tone[i])); W += [w[i]] * (3 * len(rings) + 1)
        for r in range(len(rings) - 1):
            for j in range(3): q, s = r * 3 + j, r * 3 + (j + 1) % 3; T += [(n + q, n + s, n + s + 3), (n + q, n + s + 3, n + q + 3)]
        e = (len(rings) - 1) * 3
        for j in range(3): T.append((n + e + j, n + e + (j + 1) % 3, n + e + 3))
        n += 3 * len(rings) + 1
    V, T = np.array(V, np.float32), np.array(T); out = np.einsum('ij,ij->i', np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), np.array(N)[T].sum(1)) < 0; T[out] = T[out][:, ::-1]
    keep('hair', 'fur', V, T, np.array(N, np.float32), np.array(W), np.array(U, np.float32), pair)


rng = np.random.RandomState(4); tone = lambda c: np.clip((c.mean(1) / .62) ** .5, .05, .95)
for name, (many, fat) in HAIR.items():
    d = np.load(HERE / 'parts' / f'{name}.npz'); v, c, w = d['v'].reshape(-1, 3, 4, 3).mean(2), d['c'][::12], d['w'][::12]; r = np.linalg.norm(d['v'].reshape(-1, 3, 4, 3)[:, 0] - v[:, :1], axis=2).mean(1)
    i = np.sort(rng.choice(len(v), min(many, len(v)), replace=False)); spikes(v[i, 0], v[i, 1] if name == 'whiskers' else None, v[i, 2], r[i] * fat, tone(c[i]), renamed(w[i]))

d = np.load(HERE / 'parts/eyes.npz'); v, c, w = d['v'].reshape(-1, 25, 49, 3)[:, ::3, ::4], d['c'].reshape(-1, 25, 49, 3)[:, ::3, ::4, 0], d['w']; rows, cols = v.shape[1:3]
for ball, glow in zip(v, c):
    i, j = (a.ravel() for a in np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing='ij')); a = i * cols + j; t = np.concatenate([np.stack([a, a + cols + 1, a + cols], 1), np.stack([a, a + 1, a + cols + 1], 1)]); p = ball.reshape(-1, 3); m = (p.max(0) + p.min(0)) / 2; n = K.unit_rows(p - m).astype(np.float32)
    f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); t = t[np.linalg.norm(f, axis=1) > 1e-10]; f = np.einsum('ij,ij->i', np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), n[t[:, 0]]) < 0; t[f] = t[f][:, ::-1]
    keep('eyes', 'eye', p, t, n, renamed(np.repeat(w[:1], len(p), 0)), np.stack([glow.ravel(), np.full(len(p), .5)], 1).astype(np.float32))

# The legs on its back: the front one and the hind one of the left side, and their twins
p0, q0 = AT['chest']; x, y, z, w_ = q0; R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w_), 2 * (x * z + y * w_)], [2 * (x * y + z * w_), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w_)], [2 * (x * z - y * w_), 2 * (y * z + x * w_), 1 - 2 * (x * x + y * y)]])
for name, points in zip(('legAL', 'legBL'), (LEGS[0], LEGS[2])):
    a = np.array(points); a = np.concatenate([a[:4], a[3:4] + (a[4:5] - a[3:4]) * .72, a[4:5]]); c, r, u = look.leg_line(a); place = lambda v: (v @ R.T + p0).astype(np.float32)
    v, t = K.bar(c, r, 20); HIGH.append(dict(name=name, material='hide', v=place(v), t=t, c=look.leg_colour(v, np.repeat(u, 20))))
    s = np.searchsorted(u, [0, .07, .17, .28, .345, .41, .48, .56, .65, .71, .76, .83, .91, .97, 1]); s[-1] = len(u) - 1; lv, lt = K.bar(c[s], r[s] * 1.02, 7); joints = [0, .36, .47, .735, 1]

    def weights(k):
        W = np.zeros((len(k), len(BONES)), np.float32); m = (np.array(joints[1:]) + np.array(joints[:-1])) / 2
        for i, a in enumerate(k):                                                                               # each link by itself, and a soft bend round the joints
            j = min(3, max(0, np.searchsorted(joints, a, 'right') - 1)); W[i, BONES.index(f'{name}{j}')] = 1
            for e, soft in ((j, -1), (j + 1, 1)):
                if 0 < e < 4 and abs(a - joints[e]) < .035: g = .5 + .5 * abs(a - joints[e]) / .035; W[i] = 0; W[i, BONES.index(f'{name}{j}')] = g; W[i, BONES.index(f'{name}{e - 1 if soft < 0 else e}')] = 1 - g
        return W
    lv = place(lv); keep(name, 'hide', lv, lt, K.vertex_normals(lv, lt), weights(np.repeat(u[s], 7)), twin=True)
    roots, mids, tips, rad, ks = [], [], [], [], []
    for _ in range(22):
        k = rng.uniform(.06, .9); i = int(k * 219); way = K.unit(c[min(i + 2, 219)] - c[max(i - 2, 0)]); x = K.unit(np.cross(way, [0, 0, 1.])); y = np.cross(x, way); g = rng.uniform(0, 6.283); out = x * np.cos(g) + y * np.sin(g); l = rng.uniform(.020, .038) * (1 - .45 * k)
        roots.append(c[i] + out * r[i] * .85); mids.append(roots[-1] + (out * .75 + way * .55) * l * .5); tips.append(roots[-1] + (out * .8 + way * .95) * l); rad.append(.0026); ks.append(k)
    spikes(place(np.array(roots)), place(np.array(mids)), place(np.array(tips)), rad, np.full(len(ks), .08), weights(ks), True)

print('to bake', sum(len(p['t']) for p in HIGH), 'in the game', sum(len(p['t']) for p in LOW), 'triangles', flush=True)
np.savez(HERE / 'model.npz', high=np.array(HIGH, dtype=object), low=np.array(LOW, dtype=object), bones=np.array(BONES))
bake.SIZE, bake.MARGIN, bake.FINER = int(os.environ.get('SIZE', 1024)), 6, {n: f for n, (_, _, f) in PARTS.items()} | dict(legAL=.7, legBL=.7)
made = surface.make_materials
def materials(): made(); look.extra()
bake.make_materials = materials


def cape(s=512):
    """Its half cloak, torn where the picture is clear"""
    x, y = np.meshgrid((np.arange(s) + .5) / s, (np.arange(s) + .5) / s); c, out = look.cape_look(x.ravel(), y.ravel()); rgb = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
    i = bpy.data.images.new('cape', s, s, alpha=True); i.colorspace_settings.name = 'Non-Color'; i.alpha_mode = 'CHANNEL_PACKED'; i.pixels.foreach_set(np.concatenate([rgb, 1. - out[:, None]], 1).reshape(s, s, 4)[::-1].astype(np.float32).ravel()); i.update(); bake.save(i, 90)


if 'cape' not in ONLY: bake.body()
cape()
