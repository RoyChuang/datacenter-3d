"""Blender materials of the rider, which bake.py turns into pictures. Colour comes from the attribute `tint`; patterns are laid
out in the rest pose, attribute `rest`."""
import bpy
import numpy as np
from people import linear


class Nodes:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        self.out = self.add('ShaderNodeOutputMaterial')
        self.bsdf = self.add('ShaderNodeBsdfPrincipled'); self.link(self.bsdf.outputs[0], self.out.inputs['Surface'])

    def add(self, kind, **o):
        n = self.t.nodes.new(kind)
        for k, v in o.items():
            if hasattr(n, k): setattr(n, k, v)
            else: n.inputs[k.replace('_', ' ')].default_value = v
        return n

    def link(self, a, b): self.t.links.new(a, b)

    def math(self, op, a, b=0., clamp=False):
        n = self.add('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: self.link(v, n.inputs[i])
        return n.outputs[0]

    def mix(self, a, b, f):
        n = self.add('ShaderNodeMix', data_type='RGBA')
        for s, v in ((n.inputs['Factor'], f), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float)): s.default_value = v
            elif isinstance(v, (tuple, list, np.ndarray)): s.default_value = (*v[:3], 1)
            else: self.link(v, s)
        return n.outputs[2]

    def attribute(self, name, out): return self.add('ShaderNodeAttribute', attribute_name=name).outputs[out]

    def noise(self, scale, detail=3, rough=.55, at=None):
        n = self.add('ShaderNodeTexNoise', Scale=scale, Detail=detail, Roughness=rough); self.link(at or self.attribute('rest', 'Vector'), n.inputs['Vector']); return n.outputs['Fac']

    def bump(self, height, distance, strength=1., after=None):
        n = self.add('ShaderNodeBump', Strength=strength, Distance=distance); self.link(height, n.inputs['Height'])
        if after: self.link(after, n.inputs['Normal'])
        return n.outputs['Normal']

    def set(self, **o):
        for k, v in o.items():
            s = self.bsdf.inputs[k.replace('_', ' ')]
            if isinstance(v, bpy.types.NodeSocket): self.link(v, s)
            else: s.default_value = v


MATERIALS = {}


def make_materials():
    def base(name, occlusion=.55, reach=.03):
        n = Nodes(name)
        tint = n.attribute('tint', 'Color')
        ao = n.add('ShaderNodeAmbientOcclusion', samples=8, Distance=reach)
        shade = n.math('ADD', n.math('MULTIPLY', ao.outputs['AO'], occlusion), 1 - occlusion)
        c = n.add('ShaderNodeVectorMath', operation='SCALE'); n.link(tint, c.inputs[0]); n.link(shade, c.inputs['Scale'])
        MATERIALS[name] = n.m
        return n, c.outputs[0]

    def edges(n, lo=.505, hi=.56):
        g = n.add('ShaderNodeNewGeometry').outputs['Pointiness']
        r = n.add('ShaderNodeMapRange', clamp=True); n.link(g, r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value = lo, hi
        return r.outputs[0]

    n, c = base('chitin', .5)
    bump = n.bump(n.noise(420, 2), .0004, .5, n.bump(n.noise(90, 3), .0010, .35))
    n.set(Base_Color=c, Roughness=n.math('ADD', n.math('MULTIPLY', n.noise(150, 4), .28), .16), Coat_Weight=.7, Coat_Roughness=.14, Normal=bump, Specular_IOR_Level=.5, Subsurface_Weight=.08, Subsurface_Scale=.01)
    n.bsdf.inputs['Subsurface Radius'].default_value = (1, .3, .1)

    n, c = base('leather', .6)
    grain = n.add('ShaderNodeTexVoronoi', Scale=330.); n.link(n.attribute('rest', 'Vector'), grain.inputs['Vector'])
    worn = n.math('MULTIPLY', edges(n, .51, .58), n.noise(60, 4), True)
    n.set(Base_Color=n.mix(c, linear('#a07650'), n.math('MULTIPLY', worn, .9)), Roughness=n.math('ADD', n.math('MULTIPLY', n.noise(70, 4), .35), .36), Normal=n.bump(grain.outputs['Distance'], .0006, .45, n.bump(n.noise(45, 4), .0025, .4)), Specular_IOR_Level=.45)

    def cloth(name, pitch, depth, sheen, rough, occlusion=.5):
        n, c = base(name, occlusion, .04)
        at = n.attribute('rest', 'Vector')
        w = [n.add('ShaderNodeTexWave', Scale=pitch, bands_direction=d, Distortion=1.2, Detail=1.0) for d in ('X', 'DIAGONAL')]
        for a in w: n.link(at, a.inputs['Vector'])
        weave = n.math('ADD', w[0].outputs['Fac'], w[1].outputs['Fac'])
        n.set(Base_Color=c, Roughness=rough, Sheen_Weight=sheen, Sheen_Roughness=.45, Specular_IOR_Level=.2, Normal=n.bump(weave, depth, .5, n.bump(n.noise(260, 3), depth * 2, .5)))
    cloth('canvas', 190, .0005, .25, .88)
    cloth('linen', 170, .0006, .25, .86)
    cloth('wool', 150, .0008, .5, .92)

    for name, rough, dirt in (('steel', .26, .55), ('gun', .38, .5), ('brass', .3, .6), ('wire', .3, .6)):
        n, c = base(name, .7, .02)
        grime = n.math('MULTIPLY', n.noise(75, 5, .65), dirt)
        n.set(Base_Color=n.mix(n.mix(c, linear('#2a2119'), grime), linear('#d5d8da') if name != 'brass' else linear('#e0bd78'), n.math('MULTIPLY', edges(n), .6)), Metallic=1. if name != 'gun' else .75, Roughness=n.math('ADD', n.math('MULTIPLY', n.noise(110, 4), .35), rough - .08), Normal=n.bump(n.noise(160, 4), .0005, .35))
    n, c = base('horn', .6, .01); n.set(Base_Color=c, Roughness=.32, Coat_Weight=.4, Subsurface_Weight=.15, Subsurface_Scale=.006)
    n, c = base('rubber', .5); n.set(Base_Color=c, Roughness=.62)
