"""STOMPED V7 : sapins enneigés (3 silhouettes, chacune en version proche et lointaine).

  blender --background --factory-startup --python build_trees.py -- [dossier_apercus]
Sortie : ../assets_v7/trees.glb
Tout est en géométrie + couleurs par sommet (aucune transparence).
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v7')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None

# couleurs linéaires
BARK = (0.052, 0.034, 0.024)
GREEN_IN = (0.012, 0.034, 0.024)
GREEN_MID = (0.030, 0.082, 0.047)
GREEN_TIP = (0.070, 0.150, 0.072)
SNOW = (0.83, 0.87, 0.94)
SNOW_SHADE = (0.52, 0.62, 0.80)

KINDS = {
    # hauteur, rayon bas, départ des branches, nombre d'étages, branches par étage, tombant, neige
    'sapin_elance': dict(h=11.6, r=2.15, start=1.35, tiers=23, per=7, droop=0.42, snow=0.80, seed=11),
    'sapin_large':  dict(h=10.0, r=3.05, start=1.20, tiers=18, per=8, droop=0.34, snow=0.72, seed=27),
    'sapin_charge': dict(h=8.4,  r=2.30, start=0.85, tiers=17, per=7, droop=0.56, snow=1.00, seed=43),
}


def lerp3(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


class Mesh:
    def __init__(self):
        self.v, self.c, self.f = [], [], []

    def vert(self, p, col):
        self.v.append(tuple(p))
        self.c.append(col)
        return len(self.v) - 1

    def tri(self, a, b, c):
        self.f.append((a, b, c))

    def quad(self, a, b, c, d):
        self.f.append((a, b, c, d))


def trunk(m, h, r0, sides, rnd):
    rings = []
    for k, (t, rad) in enumerate(((-0.05, r0 * 1.35), (0.04, r0), (0.45, r0 * 0.58), (0.80, r0 * 0.26), (0.965, 0.018))):
        z = h * t
        rings.append([m.vert((math.cos(2 * math.pi * i / sides) * rad, math.sin(2 * math.pi * i / sides) * rad, z),
                             lerp3(BARK, (0.09, 0.062, 0.043), rnd.random())) for i in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            m.quad(a[i], a[j], b[j], b[i])


def branch(m, rnd, z, az, length, width, droop, snow, detail):
    """Une branche en palme : arête centrale + bords dentelés, avec un paquet de neige posé dessus."""
    d = Vector((math.cos(az), math.sin(az), 0))
    s = Vector((-d.y, d.x, 0))
    segs = [0.0, 0.16, 0.30, 0.44, 0.58, 0.72, 0.86, 1.0] if detail else [0.0, 0.36, 0.70, 1.0]
    twist = rnd.uniform(-0.12, 0.12)

    def spine(t):
        sag = -droop * length * (t * 1.25 - 0.62 * t * t * t)       # tombe puis remonte au bout
        return d * (length * t) + Vector((0, 0, z + sag)) + s * (twist * length * t * t)

    centre, left, right = [], [], []
    for k, t in enumerate(segs):
        p = spine(t)
        shape = math.sin(math.pi * min(1.0, t * 0.84 + 0.12)) ** 0.85 * (1 - t ** 3)
        jag = (1.0 if k % 2 else 0.62) * rnd.uniform(0.86, 1.14)
        w = width * shape * jag
        col = lerp3(GREEN_IN, GREEN_MID, min(1.0, t * 1.5))
        tip = lerp3(GREEN_MID, GREEN_TIP, rnd.uniform(0.2, 1.0) * t)
        centre.append(m.vert(p + Vector((0, 0, 0.035 * length * (1 - t))), col))
        sweep = d * (0.07 * length * (1 if k % 2 else 0))
        drop = Vector((0, 0, -0.34 * w))
        left.append(m.vert(p + s * w + drop + sweep, tip))
        right.append(m.vert(p - s * w + drop + sweep, tip))
    for k in range(len(segs) - 1):
        m.quad(centre[k], centre[k + 1], left[k + 1], left[k])
        m.quad(right[k], right[k + 1], centre[k + 1], centre[k])
    if detail:                                                        # rameaux pendants sous la branche
        for t in (0.34, 0.62, 0.84):
            p = spine(t)
            for side in (1, -1):
                w = width * (1 - t * 0.7)
                a = m.vert(p, GREEN_IN)
                b = m.vert(p + d * 0.20 * length + s * side * w * 0.30, GREEN_MID)
                c = m.vert(p + d * 0.06 * length + s * side * w * 0.62 + Vector((0, 0, -0.26 * w - 0.06)), GREEN_MID)
                m.tri(a, b, c)
    # neige : dôme irrégulier qui recouvre la partie intérieure et moyenne
    if snow <= 0 or rnd.random() > snow + 0.08:
        return
    ts = [0.06, 0.28, 0.50, 0.72, 0.93] if detail else [0.10, 0.52, 0.92]
    cover = rnd.uniform(0.50, 0.74) * (0.72 + 0.34 * snow)
    top, sl, sr = [], [], []
    for k, t in enumerate(ts):
        p = spine(t)
        shape = math.sin(math.pi * min(1.0, t * 0.84 + 0.12)) ** 0.85 * (1 - t ** 3)
        w = width * shape * cover * rnd.uniform(0.72, 1.2)
        lift = 0.050 * length * (1 - t) + 0.025
        mound = (0.055 + 0.105 * snow) * math.sin(math.pi * (0.12 + 0.83 * t)) * rnd.uniform(0.75, 1.25)
        top.append(m.vert(p + Vector((0, 0, lift + mound)), SNOW))
        sl.append(m.vert(p + s * w + Vector((0, 0, lift - 0.30 * w)), SNOW_SHADE if k % 2 else SNOW))
        sr.append(m.vert(p - s * w + Vector((0, 0, lift - 0.30 * w)), SNOW if k % 2 else SNOW_SHADE))
    for k in range(len(ts) - 1):
        m.quad(top[k], top[k + 1], sl[k + 1], sl[k])
        m.quad(sr[k], sr[k + 1], top[k + 1], top[k])


def tree(spec, detail):
    rnd = random.Random(spec['seed'] + (0 if detail else 1000))
    m = Mesh()
    h = spec['h']
    trunk(m, h, 0.23 if spec['r'] > 2.5 else 0.19, 8 if detail else 5, rnd)
    tiers = spec['tiers'] if detail else 8
    per = spec['per'] if detail else 5
    az = 0.0
    for i in range(tiers):
        f = i / (tiers - 1)
        z = spec['start'] + (h - 0.75 - spec['start']) * f ** 0.94
        length = spec['r'] * (1 - f) ** 0.80 + 0.34
        az += 2.399
        n = per if f < 0.7 else max(4, per - 2)
        for b in range(n):
            a = az + 2 * math.pi * b / n + rnd.uniform(-0.2, 0.2)
            ll = length * rnd.uniform(0.80, 1.13)
            width = ll * (0.30 if detail else 0.46) + 0.07
            branch(m, rnd, z + rnd.uniform(-0.14, 0.14), a, ll, width, spec['droop'] * rnd.uniform(0.75, 1.25), spec['snow'], detail)
    # cime : fine flèche entourée de petites pousses retombantes
    n = 5 if detail else 3
    for tier, (zz, rad, ww) in enumerate(((h - 0.62, 0.34, 0.11), (h - 0.34, 0.22, 0.08), (h - 0.10, 0.13, 0.05))):
        for k in range(n):
            a = k * 2 * math.pi / n + tier * 1.1
            d = Vector((math.cos(a), math.sin(a), 0))
            side = Vector((-d.y, d.x, 0)) * ww
            p = m.vert((0, 0, zz + 0.24), SNOW)
            q = m.vert(d * rad + side + Vector((0, 0, zz - 0.05)), GREEN_MID)
            r = m.vert(d * rad - side + Vector((0, 0, zz - 0.05)), GREEN_TIP)
            m.tri(p, q, r)
    for k in range(3):
        a = k * 2 * math.pi / 3
        m.tri(m.vert((0, 0, h + 0.46), GREEN_TIP),
              m.vert((math.cos(a) * 0.05, math.sin(a) * 0.05, h + 0.06), GREEN_MID),
              m.vert((math.cos(a + 2.1) * 0.05, math.sin(a + 2.1) * 0.05, h + 0.06), GREEN_MID))
    return m


def to_object(name, m, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(m.v, [], m.f)
    me.materials.append(mat)
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(m.c):
        col.data[i].color = (c[0], c[1], c[2], 1.0)
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new('SapinMat')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    att = nt.nodes.new('ShaderNodeVertexColor')
    att.layer_name = 'Col'
    nt.links.new(att.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.93
    obs = []
    for name, spec in KINDS.items():
        for detail, suffix in ((True, '_pres'), (False, '_loin')):
            ob = to_object(name + suffix, tree(spec, detail), mat)
            ob.data.calc_loop_triangles()
            print('INFO %-20s triangles=%d' % (ob.name, len(ob.data.loop_triangles)))
            obs.append(ob)
    os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'trees.glb'), export_format='GLB', export_yup=True, export_materials='EXPORT')
    for i, ob in enumerate(obs):
        ob.location = ((i // 2) * 7.5, (i % 2) * 14.0, 0)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'trees.blend'))
    if PREVIEW:
        sc = bpy.context.scene
        sc.render.engine = 'BLENDER_WORKBENCH'
        sc.display.shading.light = 'STUDIO'
        sc.display.shading.color_type = 'VERTEX'
        sc.display.shading.show_cavity = True
        sc.display.shading.show_shadows = True
        sc.world = bpy.data.worlds.new('w')
        sc.world.color = (0.30, 0.42, 0.62)
        cam = bpy.data.cameras.new('c')
        cam.lens = 55
        co = bpy.data.objects.new('c', cam)
        sc.collection.objects.link(co)
        sc.camera = co
        sc.render.resolution_x, sc.render.resolution_y = 1100, 700
        for ob in obs:
            if ob.name.endswith('_loin'):
                ob.hide_render = True
        co.location = (7.5, -34, 11)
        co.rotation_euler = (Vector((7.5, 0, 5.4)) - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREVIEW, 'trees.png')
        bpy.ops.render.render(write_still=True)


main()
