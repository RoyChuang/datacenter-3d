"""What spider.py, shot.py and bake.py share: its materials, its colours, and the four legs on its back"""
import numpy as np
import people as K
from people import linear, noise, step
from surface import MATERIALS, Nodes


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


def leg_line(points, side=1):
    """The curve through its joints, how thick it is there, and how far along that is, 0..1."""
    pts = np.array(points, float) * [side, 1, 1]; seg = np.linalg.norm(np.diff(pts, axis=0), axis=1); s = np.concatenate([[0], np.cumsum(seg)]) / seg.sum(); knots = [0, .36, .47, .735, .93, 1]
    u = np.linspace(0, 1, 220); uu = np.interp(u, knots, s); c = np.stack([np.interp(uu, s, pts[:, i]) for i in range(3)], 1)
    for _ in range(5): c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4                                          # no hard corners at the joints
    return c, K.spline([a for a, _ in RADII], [b for _, b in RADII], u), u


def leg_colour(v, k):
    dark = np.max([np.exp(-((k - a) / w) ** 2) for a, w in ((.12, .022), (.24, .022), (.40, .018), (.475, .012), (.57, .020), (.67, .020), (.745, .014), (.84, .03))], 0)
    return hide(v.astype(np.float32), .58 - .46 * dark - .35 * step(.86, 1, k), 20)


def leg(points, side):
    c, r, u = leg_line(points, side); v, t = K.bar(c, r, 20); k = np.repeat(u, 20)[:len(v)]; col = leg_colour(v, k)
    V, T, C, n = [v], [t], [col], len(v); rng = np.random.RandomState(5)
    for j in range(420):                                                                                      # and fine hair all over
        a = rng.uniform(.02, .93); i = int(a * 219); way = K.unit(c[min(i + 2, 219)] - c[max(i - 2, 0)]); x = K.unit(np.cross(way, [0, 0, 1.])); y = np.cross(x, way); g = rng.uniform(0, 6.283); out = x * np.cos(g) + y * np.sin(g)
        root = c[i] + out * r[i] * .95; l = rng.uniform(.006, .013); q, f = K.bar(np.stack([root, root + (out * .7 + way * .7) * l]), [.0007, .0001], 4); V.append(q); T.append(f + n); C.append(np.tile(linear('#120d0b' if rng.uniform() < .6 else '#b39d79'), (len(q), 1))); n += len(q)
    for j in range(64):                                                                                       # spines stand in rows along it
        a = rng.uniform(.06, .90); i = int(a * 219); way = K.unit(c[min(i + 2, 219)] - c[max(i - 2, 0)]); x = K.unit(np.cross(way, [0, 0, 1.])); y = np.cross(x, way); g = rng.uniform(0, 6.283); out = x * np.cos(g) + y * np.sin(g)
        root = c[i] + out * r[i] * .9; l = rng.uniform(.016, .034) * (1 - .45 * a); q, f = K.bar(np.stack([root, root + (out * .75 + way * .55) * l * .5, root + (out * .8 + way * .95) * l]), [.0019, .0013, .0002], 5); V.append(q); T.append(f + n); C.append(np.tile(linear('#0f0b09'), (len(q), 1))); n += len(q)
    return np.concatenate(V), np.concatenate(T), np.concatenate(C)


def cape_look(U, KK):
    """The cloth of its half cloak at u (front to back) and k (collar to hem): colours, and where it is torn away"""
    saw = .86 + .10 * np.sin(U * 41) * np.sin(U * 17 + 1) + .05 * np.sin(U * 97 + 2) + .025 * np.sin(U * 230)
    slit = (np.abs(((U * 7.3 + .2) % 1) - .5) < .022 * step(.62, .9, KK)) & (KK > .62); out = (KK > saw) | slit
    for (cu, ck, cr) in ((.33, .66, .022), (.72, .55, .016), (.55, .78, .030)): out |= np.hypot((U - cu) * 2.2, KK - ck) < cr * (1 + .4 * np.sin(np.arctan2(KK - ck, U - cu) * 5))
    # a web sewn on it: spokes, and threads that sag between them
    spokes = 9; f_ = (U * spokes) % 1; near = np.minimum(f_, 1 - f_) / spokes * (.078 + KK * .45) * 3.0; sag = KK + .030 * np.sin(np.pi * f_) * (1 + KK); g_ = sag * 7.5; ring_ = np.abs(g_ - np.round(g_)) / 7.5 * .47
    line = np.maximum(step(.0021, .0011, near), step(.0021, .0011, ring_) * (KK > .05) ) * (KK < .97)
    w = np.stack([np.sin(U * 2.9) * .3, KK * .47, np.cos(U * 2.9) * .3], 1).astype(np.float32); cloth_ = np.clip(.38 + .5 * noise(w, .09, 21) + .2 * noise(w, .02, 22), 0, 1)[:, None]
    col = linear('#1e1a30') + (linear('#40385a') - linear('#1e1a30')) * cloth_; col = col * (1 - .35 * step(.6, 1, KK))[:, None]; col = col + (linear('#b7ad9a') - col) * (.62 * line * (.55 + .45 * np.clip(.6 + noise(w, .05, 23), 0, 1)))[:, None]
    return col.astype(np.float32), out
