"""shot.py out.png pose view width height samples [hero]: the rival in a pose, with the hero beside it in the same light"""
import glob, os, sys, json, time
from pathlib import Path
import bpy
sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
HERE = ROOT / 'node_modules/.cache/rival'
OUT, POSE, VIEW, W, HH, SAMPLES = sys.argv[1], sys.argv[2], sys.argv[3], *map(int, sys.argv[4:7]); HERO = 'hero' in sys.argv[7:]; ALONE = 'only' in sys.argv[7:]
sys.path.append(os.path.dirname(glob.glob(os.path.join(sys.prefix, 'lib/python3*/site-packages/bpy/5.1/python/lib/python3*/site-packages/openvdb*.so'))[0]))
sys.path.insert(0, str(ROOT / 'scripts/rider')); sys.path.insert(0, str(ROOT / 'scripts/chase'))
import numpy as np
import people as K
from people import V3, linear, noise, step
from surface import MATERIALS, Nodes, make_materials
from mathutils import Vector
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
scene = bpy.context.scene
REST, POSES = json.loads((HERE / 'skeleton.json').read_text())['rest'], json.loads((HERE / 'poses.json').read_text())
BONES = list(REST)


def rot(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


pose = POSES[POSE]
move = []
for b in BONES:
    p0, q0 = REST[b][:2]; p1, q1, s = pose.get(b, REST[b])[:3]
    R = rot(q1) @ rot(q0).T; move.append((R * 1.0, np.array(p1) - R @ np.array(p0), np.array(p0), s))
at = lambda bone, p: np.asarray(p) @ rot(pose[bone][1]).T + np.array(pose[bone][0])


def skin(v, w):
    out = np.zeros_like(v, np.float64)
    for i, (R, t, p0, s) in enumerate(move):
        k = w[:, i]
        if k.max() > 0: out += k[:, None] * (v @ R.T + t)
    return out


def mesh(name, v, t, material, colour=None, rest=None, uv=None, shift=(0, 0, 0), turn=0.):
    c, s = np.cos(turn), np.sin(turn); v = np.asarray(v, np.float64); v = np.stack([c * v[:, 0] + s * v[:, 2], v[:, 1], -s * v[:, 0] + c * v[:, 2]], 1) + np.array(shift)
    me = bpy.data.meshes.new(name); me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], np.asarray(t).tolist()); me.shade_smooth()
    if colour is not None:
        a = me.attributes.new('tint', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([colour, np.ones((len(v), 1))], 1).astype(np.float32).ravel())
        a = me.attributes.new('rest', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', np.asarray(v if rest is None else rest, np.float32).ravel())
    if uv is not None:
        layer = me.uv_layers.new(name='uv'); layer.data.foreach_set('uv', np.asarray(uv, np.float32).reshape(-1, 2)[np.asarray(t).ravel()].ravel())
    me.materials.append(material); ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); return ob


# ------------------------------------------------------------------ materials
make_materials()


def extra():
    def base(name, occlusion=.5, reach=.03):
        n = Nodes(name); tint = n.attribute('tint', 'Color'); ao = n.add('ShaderNodeAmbientOcclusion', samples=8, Distance=reach)
        shade = n.math('ADD', n.math('MULTIPLY', ao.outputs['AO'], occlusion), 1 - occlusion); c = n.add('ShaderNodeVectorMath', operation='SCALE'); n.link(tint, c.inputs[0]); n.link(shade, c.inputs['Scale']); MATERIALS[name] = n.m; return n, c.outputs[0]
    n, c = base('hide', .55); n.set(Base_Color=c, Roughness=n.math('ADD', n.math('MULTIPLY', n.noise(160, 4), .25), .46), Sheen_Weight=.20, Sheen_Roughness=.35, Specular_IOR_Level=.35, Coat_Weight=.04, Coat_Roughness=.3, Normal=n.bump(n.noise(520, 3, .7), .0010, .55, n.bump(n.noise(95, 3), .0012, .35)))
    n, c = base('shell', .6); edge = n.add('ShaderNodeNewGeometry').outputs['Pointiness']; r = n.add('ShaderNodeMapRange', clamp=True); n.link(edge, r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value = .51, .57
    n.set(Base_Color=n.mix(c, linear('#cdbd9c'), n.math('MULTIPLY', r.outputs[0], .55)), Roughness=n.math('ADD', n.math('MULTIPLY', n.noise(140, 4), .30), .20), Coat_Weight=.55, Coat_Roughness=.16, Normal=n.bump(n.noise(420, 2), .0004, .5, n.bump(n.noise(80, 4), .0014, .4)))
    n, c = base('silk', .65, .02); n.set(Base_Color=c, Roughness=.62, Sheen_Weight=.5, Sheen_Roughness=.3, Specular_IOR_Level=.35, Subsurface_Weight=.06, Subsurface_Scale=.01, Normal=n.bump(n.noise(700, 2, .7), .0008, .7, n.bump(n.noise(160, 3), .0012, .4)))
    n, c = base('fur', .7, .02); n.set(Base_Color=c, Roughness=.75, Sheen_Weight=.6, Specular_IOR_Level=.25)
    n, c = base('suit', .5); n.set(Base_Color=c, Roughness=.5, Specular_IOR_Level=.4, Sheen_Weight=.15, Normal=n.bump(n.noise(600, 2), .0004, .5))
    n = Nodes('eye'); f = n.add('ShaderNodeSeparateColor'); n.link(n.attribute('tint', 'Color'), f.inputs[0]); r = n.add('ShaderNodeMapRange', clamp=True, interpolation_type='SMOOTHSTEP'); n.link(f.outputs[0], r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value = .62, 1.0
    n.set(Base_Color=(.004, .006, .008, 1), Roughness=.05, Coat_Weight=1., Coat_Roughness=.02, Emission_Color=n.mix(linear('#06525e'), linear('#8ff5e6'), r.outputs[0]), Emission_Strength=n.math('ADD', n.math('MULTIPLY', r.outputs[0], 1.5), .06)); MATERIALS['eye'] = n.m
    n = Nodes('thread'); n.set(Base_Color=(*linear('#e9e4d6'), 1), Roughness=.35, Sheen_Weight=.3, Transmission_Weight=.0, Specular_IOR_Level=.7); MATERIALS['thread'] = n.m


extra()
HIDE = np.stack([linear(c) for c in ('#120e0c', '#3b2e25', '#84705a', '#d2c3a3')])


def hide(p, light, seed=0):
    t = np.clip(light + .12 * noise(p, .030, 190 + seed) + .09 * noise(p, .010, 191 + seed), 0, 1) * 3; i = np.clip(t.astype(int), 0, 2)
    return (HIDE[i] + (HIDE[i + 1] - HIDE[i]) * (t - i)[:, None]).astype(np.float32)


# ------------------------------------------------------------------ the four legs on its back, in the frame of the chest: root, knee, second knee, heel, tip
LEGS = {
  'stance': {'L': [[(.045, .035, -.105), (.20, .27, -.20), (.30, .335, -.19), (.50, .09, -.08), (.565, -.10, .06), (.575, -.18, .12)], [(.050, -.055, -.115), (.25, .07, -.23), (.335, .085, -.215), (.455, -.22, -.14), (.475, -.40, -.06), (.47, -.47, -.01)]],
             'R': [[(.045, .035, -.105), (.17, .30, -.17), (.255, .385, -.14), (.47, .24, .03), (.56, .09, .17), (.575, .015, .22)], [(.050, -.055, -.115), (.26, .06, -.20), (.345, .085, -.175), (.50, -.16, -.06), (.535, -.33, .05), (.53, -.40, .11)]]},
  'stand': {'L': [[(.045, .035, -.105), (.17, .28, -.20), (.255, .36, -.19), (.44, .16, -.10), (.50, -.03, .0), (.505, -.11, .04)], [(.050, -.055, -.115), (.23, .05, -.22), (.315, .065, -.215), (.42, -.24, -.16), (.43, -.42, -.10), (.42, -.49, -.07)]]},
  'kick': {'L': [[(.045, .035, -.105), (.22, .24, -.24), (.32, .28, -.25), (.52, .06, -.30), (.58, -.10, -.28), (.59, -.17, -.25)], [(.050, -.055, -.115), (.22, .0, -.26), (.31, .0, -.28), (.43, -.26, -.34), (.45, -.42, -.34), (.44, -.49, -.32)]]},
}
LEGS['stab'] = {'L': [[(.045, .035, -.105), (.19, .24, -.03), (.215, .255, .06), (.16, .17, .40), (.11, .08, .59), (.09, .04, .67)], [(.050, -.055, -.115), (.27, .04, -.18), (.34, .05, -.14), (.44, -.18, .0), (.46, -.34, .10), (.455, -.41, .14)]],
                'R': [[(.045, .035, -.105), (.16, .33, -.13), (.20, .41, -.07), (.24, .40, .27), (.22, .31, .46), (.21, .26, .54)], [(.050, -.055, -.115), (.27, .0, -.22), (.35, .0, -.20), (.47, -.22, -.12), (.49, -.39, -.04), (.48, -.46, .0)]]}
LEGS['crawl'] = {'L': [[(.045, .035, -.105), (.20, .22, -.19), (.28, .30, -.17), (.42, .44, .02), (.50, .52, .075), (.55, .56, .085)], [(.050, -.055, -.115), (.26, -.06, -.20), (.35, -.07, -.17), (.52, -.14, .02), (.60, -.18, .075), (.65, -.20, .085)]],
                 'R': [[(.045, .035, -.105), (.22, .16, -.19), (.31, .21, -.17), (.48, .28, .02), (.57, .32, .075), (.62, .34, .085)], [(.050, -.055, -.115), (.24, -.16, -.20), (.32, -.22, -.17), (.46, -.36, .02), (.53, -.44, .075), (.57, -.48, .085)]]}
LEGS['rest'] = LEGS['run'] = LEGS['stand']; LEGS['swing'] = LEGS['kick']
RADII = [(0, .0190), (.05, .0240), (.30, .0220), (.40, .0195), (.44, .0225), (.50, .0190), (.53, .0185), (.64, .0160), (.72, .0120), (.745, .0135), (.78, .0100), (.90, .0068), (.97, .0050), (1, .0012)]


def leg(points, side):
    pts = np.array(points, float) * [side, 1, 1]; seg = np.linalg.norm(np.diff(pts, axis=0), axis=1); s = np.concatenate([[0], np.cumsum(seg)]) / seg.sum(); knots = [0, .36, .47, .735, .93, 1]
    u = np.linspace(0, 1, 220); uu = np.interp(u, knots, s); c = np.stack([np.interp(uu, s, pts[:, i]) for i in range(3)], 1)
    for _ in range(5): c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4                                          # no hard corners at the joints
    r = K.spline([a for a, _ in RADII], [b for _, b in RADII], u); v, t = K.bar(c, r, 20); k = np.repeat(u, 20)[:len(v)]
    dark = np.max([np.exp(-((k - a) / w) ** 2) for a, w in ((.12, .022), (.24, .022), (.40, .018), (.475, .012), (.57, .020), (.67, .020), (.745, .014), (.84, .03))], 0)
    col = hide(v.astype(np.float32), .58 - .46 * dark - .35 * step(.86, 1, k), 20)
    V, T, C, n = [v], [t], [col], len(v); rng = np.random.RandomState(5)
    for j in range(420):                                                                                      # and fine hair all over
        a = rng.uniform(.02, .93); i = int(a * 219); way = K.unit(c[min(i + 2, 219)] - c[max(i - 2, 0)]); x = K.unit(np.cross(way, [0, 0, 1.])); y = np.cross(x, way); g = rng.uniform(0, 6.283); out = x * np.cos(g) + y * np.sin(g)
        root = c[i] + out * r[i] * .95; l = rng.uniform(.006, .013); q, f = K.bar(np.stack([root, root + (out * .7 + way * .7) * l]), [.0007, .0001], 4); V.append(q); T.append(f + n); C.append(np.tile(linear('#120d0b' if rng.uniform() < .6 else '#b39d79'), (len(q), 1))); n += len(q)
    for j in range(64):                                                                                       # spines stand in rows along it
        a = rng.uniform(.06, .90); i = int(a * 219); way = K.unit(c[min(i + 2, 219)] - c[max(i - 2, 0)]); x = K.unit(np.cross(way, [0, 0, 1.])); y = np.cross(x, way); g = rng.uniform(0, 6.283); out = x * np.cos(g) + y * np.sin(g)
        root = c[i] + out * r[i] * .9; l = rng.uniform(.016, .034) * (1 - .45 * a); q, f = K.bar(np.stack([root, root + (out * .75 + way * .55) * l * .5, root + (out * .8 + way * .95) * l]), [.0019, .0013, .0002], 5); V.append(q); T.append(f + n); C.append(np.tile(linear('#0f0b09'), (len(q), 1))); n += len(q)
    return np.concatenate(V), np.concatenate(T), np.concatenate(C)


def cape():
    """Half a cloak over its right shoulder: a piece of a flat ring that falls until it lies on the body. → vertices, triangles, colours, rest"""
    f = HERE / f'cape_{POSE}.npz'
    if f.exists(): d = np.load(f); return d['v'], d['t'], d['c'], d['r']
    P_ = lambda bone, x=0, y=0, z=0: at(bone, (x, y, z))
    sh, el, ha = P_('upperR', 0, .012, 0), P_('foreR'), P_('handR')
    SOLID = [(sh, sh + (el - sh) * .35, .072, .060), (sh, el, .058, .050), (el, ha, .050, .042), (ha, P_('handR', 0, .05, 0), .042, .042), (P_('chest', -.055, .03, .005), P_('chest', .055, .03, .005), .099, .099), (P_('chest', -.04, -.05, .0), P_('chest', .04, -.05, .0), .084, .084),
             (P_('chest', 0, .115, -.008), P_('chest', -.10, .088, -.006), .050, .046), (P_('chest'), P_('hip'), .092, .100), (P_('thighR'), P_('shinR'), .078, .062), (P_('thighL'), P_('shinL'), .078, .062), (P_('chest', 0, .04, -.118), P_('chest', 0, -.10, -.128), .066, .070)]
    NU, NV = 64, 56; u, k = np.meshgrid(np.linspace(0, 1, NU), np.linspace(0, 1, NV), indexing='ij'); long = .43 * (1 - .22 * np.cos(u * np.pi * 2) * 0) * (.72 + .28 * step(.10, .75, u))
    ang = -np.deg2rad(44 + 104 * u); r = .080 + k * long; flat_ = np.stack([np.sin(ang) * r, .138 + .09 * np.minimum(1, k * 4) + .012 * np.sin(u * 30) * k, np.cos(ang) * r * .95 - .004], -1)   # frame of the chest: from the breast round the right side to the back
    ang2 = ang[:, :1]; P = at('chest', flat_.reshape(-1, 3)).reshape(NU, NV, 3); start = P.copy(); old = P.copy(); rest_u = np.linalg.norm(P[1:] - P[:-1], axis=2) * .92; rest_v = np.linalg.norm(P[:, 1:] - P[:, :-1], axis=2); rest_u = np.maximum(rest_u, .0042)
    steps = 150
    for s in range(steps):
        move_ = (P - old) * .93; old = P.copy(); P = P + move_ + np.array(dict(kick=(0, -.00080, -.0005), stab=(0, -.0008, -.0003)).get(POSE, (0, -.00085, 0))); P[:, 0] = start[:, 0]
        for _ in range(7):
            for A, B, L in ((np.s_[:-1:2, :], np.s_[1::2, :], rest_u[::2]), (np.s_[1:-1:2, :], np.s_[2::2, :], rest_u[1::2]), (np.s_[:, :-1:2], np.s_[:, 1::2], rest_v[:, ::2]), (np.s_[:, 1:-1:2], np.s_[:, 2::2], rest_v[:, 1::2])):
                a, b = P[A], P[B]; m = min(a.shape[0], b.shape[0]), min(a.shape[1], b.shape[1]); d = b[:m[0], :m[1]] - a[:m[0], :m[1]]; l = np.linalg.norm(d, axis=2, keepdims=True); LL = L[:m[0], :m[1], None]; e = d * (1 - LL / np.maximum(l, 1e-6)) * .5
                a[:m[0], :m[1]] += e; b[:m[0], :m[1]] -= e
            bend = (P[2:] + P[:-2]) / 2 - P[1:-1]; P[1:-1] += .06 * bend; bend = (P[:, 2:] + P[:, :-2]) / 2 - P[:, 1:-1]; P[:, 1:-1] += .10 * bend
            P[:, 0] = start[:, 0]
            for p0, p1, r0, r1 in SOLID:
                ab = p1 - p0; h = np.clip((P - p0) @ ab / max(ab @ ab, 1e-9), 0, 1); o = P - p0 - h[..., None] * ab; l = np.linalg.norm(o, axis=2); R = r0 + (r1 - r0) * h + .008; hit = l < R
                if hit.any(): q = p0 + h[hit][:, None] * ab + o[hit] / np.maximum(l[hit], 1e-6)[:, None] * R[hit][:, None]; P[hit] = q; old[hit] += (q - old[hit]) * .92
            P[:, 0] = start[:, 0]
    idx = np.arange(NU * NV).reshape(NU, NV); a, b, c, d = idx[:-1, :-1].ravel(), idx[1:, :-1].ravel(), idx[1:, 1:].ravel(), idx[:-1, 1:].ravel(); t = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    # finer, then torn at the lower edge
    me = bpy.data.meshes.new('c'); me.from_pydata(P.reshape(-1, 3).tolist(), [], np.stack([a, b, c, d], 1).tolist()); lay = me.attributes.new('uk', 'FLOAT_VECTOR', 'POINT'); lay.data.foreach_set('vector', np.stack([u.ravel(), k.ravel(), 0 * u.ravel()], 1).astype(np.float32).ravel())
    ob = bpy.data.objects.new('c', me); scene.collection.objects.link(ob); m = ob.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 3; g = bpy.context.evaluated_depsgraph_get(); e = ob.evaluated_get(g).to_mesh()
    v = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', v); v = v.reshape(-1, 3); uk = np.empty(len(e.vertices) * 3, np.float32); e.attributes['uk'].data.foreach_get('vector', uk); uk = uk.reshape(-1, 3); q = np.array([p.vertices[:] for p in e.polygons]); bpy.data.objects.remove(ob)
    U, KK = uk[:, 0], uk[:, 1]; saw = .86 + .10 * np.sin(U * 41) * np.sin(U * 17 + 1) + .05 * np.sin(U * 97 + 2) + .025 * np.sin(U * 230)
    slit = (np.abs(((U * 7.3 + .2) % 1) - .5) < .022 * step(.62, .9, KK)) & (KK > .62); out = (KK > saw) | slit
    for (cu, ck, cr) in ((.33, .66, .022), (.72, .55, .016), (.55, .78, .030)): out |= np.hypot((U - cu) * 2.2, KK - ck) < cr * (1 + .4 * np.sin(np.arctan2(KK - ck, U - cu) * 5))
    q = q[~out[q].any(1)]; t = np.concatenate([q[:, :3], q[:, [0, 2, 3]]])
    # a web sewn on it: spokes, and threads that sag between them
    spokes = 9; f_ = (U * spokes) % 1; near = np.minimum(f_, 1 - f_) / spokes * (.078 + KK * .45) * 3.0; sag = KK + .030 * np.sin(np.pi * f_) * (1 + KK); g_ = sag * 7.5; ring_ = np.abs(g_ - np.round(g_)) / 7.5 * .47
    line = np.maximum(step(.0021, .0011, near), step(.0021, .0011, ring_) * (KK > .05) ) * (KK < .97)
    w = np.stack([np.sin(U * 2.9) * .3, KK * .47, np.cos(U * 2.9) * .3], 1).astype(np.float32); cloth_ = np.clip(.38 + .5 * noise(w, .09, 21) + .2 * noise(w, .02, 22), 0, 1)[:, None]
    col = linear('#1e1a30') + (linear('#40385a') - linear('#1e1a30')) * cloth_; col = col * (1 - .35 * step(.6, 1, KK))[:, None]; col = col + (linear('#b7ad9a') - col) * (.62 * line * (.55 + .45 * np.clip(.6 + noise(w, .05, 23), 0, 1)))[:, None]
    np.savez(f, v=v, t=t, c=col.astype(np.float32), r=w); return v, t, col.astype(np.float32), w


def rival(shift=(0, 0, 0), turn=0.):
    for f in sorted((HERE / 'parts').glob('*.npz')):
        d = np.load(f); v, w, t = d['v'].astype(np.float64), d['w'].astype(np.float64), d['t']
        gone = np.array([m[3] for m in move]) < .5; hidden = (w * gone).sum(1) > .5
        if hidden.any(): t = t[~hidden[t].any(1)]
        mesh(f.stem, skin(v, w), t, MATERIALS[str(d['material'])], d['c'], v, shift=shift, turn=turn)
    legs = LEGS[POSE]
    for side, name in ((1, 'L'), (-1, 'R')):
        for pts in legs.get(name, legs['L']):
            v, t, c = leg(pts, side); mesh('leg', at('chest', v), t, MATERIALS['hide'], c, v, shift=shift, turn=turn)
    v, t, c, r = cape(); ob = mesh('cape', v, t, MATERIALS['wool'], c, r, shift=shift, turn=turn); m = ob.modifiers.new('thick', 'SOLIDIFY'); m.thickness = .0030


def hero(shift, turn):
    A = ROOT / 'src/rider/assets'; d = json.loads((HERE / 'hero.json').read_text())
    def material(name, colour, relief, surface=None, wear=None):
        n = Nodes(name); uv = n.add('ShaderNodeUVMap', uv_map='uv').outputs[0]
        def pic(f, data=True): i = n.add('ShaderNodeTexImage'); i.image = bpy.data.images.load(str(A / f)); i.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; n.link(uv, i.inputs[0]); return i.outputs[0]
        m = n.add('ShaderNodeNormalMap', uv_map='uv'); n.link(pic(relief), m.inputs['Color']); n.set(Base_Color=pic(colour, False), Normal=m.outputs[0])
        if surface: q = n.add('ShaderNodeSeparateColor'); n.link(pic(surface), q.inputs[0]); n.set(Roughness=q.outputs[1], Metallic=q.outputs[2])
        else: n.set(Roughness=.92)
        if wear: q = n.add('ShaderNodeSeparateColor'); n.link(pic(wear), q.inputs[0]); n.set(Alpha=n.math('GREATER_THAN', q.outputs[0], .5))
        return n.m
    red = Nodes('red'); red.set(Base_Color=(*linear('#8c1607'), 1), Roughness=.14, Coat_Weight=1., Emission_Color=(*linear('#ff3a12'), 1), Emission_Strength=.5)
    mats = dict(body=material('hbody', 'colour.webp', 'relief.webp', 'surface.webp'), cloak=material('hcloak', 'cloak-colour.webp', 'cloak-relief.webp', None, 'cloak-wear.webp'), eye=red.m)
    for m in d['out']: mesh(m['name'], np.array(m['p']).reshape(-1, 3), np.array(m['t']).reshape(-1, 3), mats[m['material']], uv=m['uv'], shift=shift, turn=turn)


# ------------------------------------------------------------------ the picture
#          where the camera stands, what it looks at, lens (mm)
VIEWS = dict(front=((-.85, .78, 3.3), (-.02, .56, 0), 70), back=((1.5, 1.05, -3.0), (0, .58, 0), 70), face=((-.34, .86, 1.25), (.02, .80, .1), 70), side=((3.2, .8, .9), (0, .56, 0), 70), duo=((.0, .72, 4.1), (0, .55, 0), 62), straight=((0, .75, 3.4), (0, .56, 0), 70), stab=((3.0, .80, 1.25), (.0, .55, .24), 66), crawl=((-.75, 3.0, -1.35), (.02, .05, .12), 70), kick=((-2.9, .55, 1.7), (.0, .52, -.04), 66))
if HERO: rival((.46, 0, 0), -.35); hero((-.46, 0, 0), .45)
else: rival()
eye, to, lens = VIEWS[VIEW]; fix = lambda p: Vector((p[0], -p[2], p[1]))
if VIEW == 'face': h = at('head', (0, 0, 0)); to = tuple(h + [0, .0, .02]); eye = tuple(h + np.array([-.42, .05, 1.05]))
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); cam.location = fix(eye); cam.rotation_euler = (fix(to) - fix(eye)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; cam.data.clip_start = .01; scene.camera = cam
if W == HH: cam.data.sensor_width = 36 * (.95 if VIEW == 'crawl' else .74)
if W < HH: cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 36 * (.78 if VIEW != 'face' else .80)


def lamp(at_, size, power, colour):
    d = bpy.data.lights.new('l', 'AREA'); d.size = size; d.energy = power; d.color = colour; o = bpy.data.objects.new('l', d); scene.collection.objects.link(o); o.location = fix(at_); o.rotation_euler = (fix((0, .6, 0)) - fix(at_)).to_track_quat('-Z', 'Y').to_euler()


back_ = VIEW == 'back'; z = -1 if back_ else 1
lamp((-1.8, 2.6, 2.2 * z), 1.4, 95, (1, .95, .88)); lamp((2.6, 1.3, 1.6 * z), 2.0, 26, (.80, .90, 1)); lamp((1.4, 2.2, -2.4 * z), 1.0, 90, (.85, .94, 1)); lamp((-2.2, 1.2, -2.0 * z), 1.2, 45, (1, .9, .8))
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True; world.node_tree.nodes['Background'].inputs[0].default_value = (.80, .80, .82, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .42
me = bpy.data.meshes.new('floor'); me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)]); ob = bpy.data.objects.new('floor', me); scene.collection.objects.link(ob); ob.is_shadow_catcher = True
if POSE in ('kick', 'swing'): ob.location.z = -.25
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = True; scene.cycles.denoiser = 'OPENIMAGEDENOISE'; scene.cycles.max_bounces = 5; scene.render.film_transparent = True; scene.cycles.use_adaptive_sampling = True
scene.render.threads_mode = 'FIXED'; scene.render.threads = int(os.environ.get('THREADS', 4))
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = W, HH, 100; scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'; scene.render.filepath = str(HERE / OUT)
t0 = time.time(); bpy.ops.render.render(write_still=True); print('rendered', OUT, f'{time.time() - t0:.0f} s')
