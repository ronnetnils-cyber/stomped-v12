"""STOMPED V8 : habille le personnage de « pers 01.fbx » avec une tenue modulaire freestyle baggy.

  blender --background --factory-startup --python build_rider.py -- [dossier_apercus]

Le squelette, la tête, les cheveux et le casque audio viennent du FBX d'origine.
Veste ample, pantalon baggy, moufles et chaussures de ski sont modélisés ici et
accrochés aux mêmes os (poids calculés le long de chaque membre).
Sortie : ../assets_v10/rider_v10.glb et ../assets_v10/blend/rider_v10.blend
Pièces séparées (visibles ou non en jeu) : Head, HairPuffs, HairPhones, RoundGlasses, Jacket, Pants, Gloves, Boots,
Helmet, Beanie, BeaniePom, GogglesOn, GogglesUp. Les zones de couleur sont des matériaux : le jeu les recolore.
"""
import bpy, bmesh, math, os, sys, mathutils
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
FBX = os.path.join(HERE, '..', '..', 'pers 01.fbx')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
B = 'mixamorig:'

COLOURS = {  # sRGB, remplacées en jeu par la tenue choisie
    'Jacket': '#f05228', 'JacketAccent': '#1b2233', 'Pants': '#222c44', 'PantsAccent': '#f2a51a',
    'Gloves': '#15181f', 'BootShell': '#23262e', 'BootAccent': '#f05228',
    'JacketPanel': '#c8321e', 'JacketSleeve': '#f05228', 'JacketHemB': '#ffffff', 'PantsLower': '#1b2233', 'PantsLowerB': '#ffffff', 'GlovesCuff': '#f05228',
    'HelmetShell': '#f2f4f8', 'HelmetAccent': '#1b2233', 'HelmetPad': '#15181f',
    'BeanieA': '#f05228', 'BeanieB': '#ffffff', 'BeanieCuff': '#1b2233',
    'GoggleFrame': '#15181f', 'GoggleLens': '#ffb300', 'GoggleStrap': '#1b2233',
}


def lin(hexa):
    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c(int(hexa[1:3], 16)), c(int(hexa[3:5], 16)), c(int(hexa[5:7], 16)), 1.0)


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def ramp(x, a, b):
    return smooth((x - a) / (b - a))


def prof(table, t):
    """Interpolation d'un profil [(t, v1, v2, ...)] trié par t croissant."""
    if t <= table[0][0]:
        return table[0][1:]
    for p, q in zip(table, table[1:]):
        if t <= q[0]:
            k = (t - p[0]) / (q[0] - p[0])
            return tuple(a + (b - a) * k for a, b in zip(p[1:], q[1:]))
    return table[-1][1:]


# ---------------------------------------------------------------- import
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.path.abspath(FBX))
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH')
arm.animation_data_clear()
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
bpy.context.view_layer.update()

# ---------------------------------------------------------------- on retire le corps caché sous les vêtements
group_names = {g.index: g.name.replace(B, '') for g in body.vertex_groups}
KEEP = ('Neck', 'Head', 'HeadTop_End')


def dominant(v):
    best = max(v.groups, key=lambda g: g.weight, default=None)
    return group_names.get(best.group, '') if best else ''


covered = [dominant(v) not in KEEP and dominant(v) != '' for v in body.data.vertices]
bm = bmesh.new()
bm.from_mesh(body.data)
bm.verts.ensure_lookup_table()
doomed = [f for f in bm.faces if all(covered[v.index] for v in f.verts)]
bmesh.ops.delete(bm, geom=doomed, context='FACES')
bm.to_mesh(body.data)
bm.free()
print('INFO corps : %d faces cachées retirées, %d gardées (tête, cheveux, cou)' % (len(doomed), len(body.data.polygons)))

# ---------------------------------------------------------------- V13 : squelette haute articulation (2x) + os secondaires tissu léger
def add_v13_bones():
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    def add_b(name, parent_name, head, tail):
        par = eb.get(B + parent_name)
        if not par or (B + name) in eb:
            return
        b = eb.new(B + name)
        b.parent = par
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.use_deform = True
    # Colonne & bassin étendus
    if (B + 'Spine2') in eb and (B + 'Neck') in eb:
        s2, nk = eb[B + 'Spine2'], eb[B + 'Neck']
        add_b('Chest', 'Spine2', s2.head.lerp(nk.head, 0.52), nk.head)
    if (B + 'Hips') in eb:
        hp = eb[B + 'Hips']
        add_b('PelvisFlex', 'Hips', hp.head, hp.head + Vector((0, 0, -0.09)))
    # Membres supérieurs & inférieurs articulés (twist, poignets, genoux, chevilles, pointes)
    for side in ('Left', 'Right'):
        if (B + side + 'Arm') in eb and (B + side + 'ForeArm') in eb:
            a, fa = eb[B + side + 'Arm'], eb[B + side + 'ForeArm']
            add_b(side + 'ArmTwist', side + 'Arm', a.head.lerp(fa.head, 0.5), fa.head)
        if (B + side + 'ForeArm') in eb and (B + side + 'Hand') in eb:
            fa, hd = eb[B + side + 'ForeArm'], eb[B + side + 'Hand']
            add_b(side + 'ForeArmTwist', side + 'ForeArm', fa.head.lerp(hd.head, 0.5), hd.head)
            add_b(side + 'Wrist', side + 'ForeArm', hd.head, hd.tail)
        if (B + side + 'Leg') in eb and (B + side + 'Foot') in eb:
            lg, ft = eb[B + side + 'Leg'], eb[B + side + 'Foot']
            add_b(side + 'KneeFlex', side + 'Leg', lg.head, lg.head.lerp(ft.head, 0.35))
            add_b(side + 'Ankle', side + 'Foot', ft.head, ft.head + Vector((0, -0.06, -0.04)))
            add_b(side + 'ToeTip', side + 'Foot', ft.tail, ft.tail + Vector((0, -0.08, 0.0)))
    # Os secondaires tissu ultra-léger (spring/jiggle : ourlet veste, capuche, bas de pantalon baggy)
    inv_m = arm.matrix_world.inverted()
    w2a = lambda p: inv_m @ Vector(p)
    add_b('HemBack',  'Hips', w2a((0.0,  0.14, 0.88)), w2a((0.0,  0.18, 0.74)))
    add_b('HemFront', 'Hips', w2a((0.0, -0.14, 0.88)), w2a((0.0, -0.18, 0.74)))
    add_b('HemLeft',  'Hips', w2a((0.18, 0.0,  0.88)), w2a((0.22, 0.0,  0.74)))
    add_b('HemRight', 'Hips', w2a((-0.18, 0.0, 0.88)), w2a((-0.22, 0.0, 0.74)))
    add_b('HoodJiggle', 'Spine2', w2a((0.0, 0.09, 1.29)), w2a((0.0, 0.16, 1.20)))
    add_b('PantCuffL', 'LeftLeg',  w2a((0.11, 0.0, 0.24)), w2a((0.11, 0.0, 0.08)))
    add_b('PantCuffR', 'RightLeg', w2a((-0.11, 0.0, 0.24)), w2a((-0.11, 0.0, 0.08)))
    n_tot = len(eb)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('INFO squelette V13 : %d os actifs (dont 21 nouvelles articulations + spring bones tissu)' % n_tot)

add_v13_bones()

# ---------------------------------------------------------------- outils de couture
materials = {}


def material(name):
    if name not in materials:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        att = nt.nodes.new('ShaderNodeVertexColor')
        att.layer_name = 'Col'
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        mix.inputs[7].default_value = lin(COLOURS[name])
        nt.links.new(att.outputs['Color'], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = 0.42 if name.startswith(('Boot', 'Helmet', 'Goggle')) else 0.82
        m.diffuse_color = lin(COLOURS[name])
        m.use_backface_culling = False
        materials[name] = m
    return materials[name]


class Cloth:
    """Un vêtement : sommets, faces, poids par os, ombrage des plis."""

    def __init__(self):
        self.v, self.w, self.shade, self.f, self.uv = [], [], [], [], []

    def vert(self, co, weights, shade=1.0, uv=(0.0, 0.0)):
        total = sum(weights.values())
        self.uv.append(uv)
        self.v.append(Vector(co))
        self.w.append({k: v / total for k, v in weights.items() if v / total > 0.004})
        self.shade.append(shade)
        return len(self.v) - 1

    def face(self, ids, mat):
        self.f.append((ids, mat))

    def loft(self, rings, mat_of, closed=True, cap_start=False, cap_end=False):
        """rings : liste de listes d'indices de sommets (même longueur)."""
        n = len(rings[0])
        for r in range(len(rings) - 1):
            for i in range(n if closed else n - 1):
                j = (i + 1) % n
                ids = (rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i])
                c = sum((self.v[k] for k in ids), Vector()) / 4
                self.face(ids, mat_of(c))
        for flag, ring, rev in ((cap_start, rings[0], True), (cap_end, rings[-1], False)):
            if flag:
                ids = tuple(reversed(ring)) if rev else tuple(ring)
                c = sum((self.v[k] for k in ids), Vector()) / len(ids)
                self.face(ids, mat_of(c))

    def build(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.v], [], [f[0] for f in self.f])
        names = []
        for _, m in self.f:
            if m not in names:
                names.append(m)
                me.materials.append(material(m))
        for poly, (_, m) in zip(me.polygons, self.f):
            poly.material_index = names.index(m)
            poly.use_smooth = True
        layer = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            us = [self.uv[me.loops[li].vertex_index][0] for li in poly.loop_indices]
            wrap = max(us) - min(us) > 0.5                           # couture du tour : on prolonge u au-delà de 1
            for li in poly.loop_indices:
                u, v = self.uv[me.loops[li].vertex_index]
                if wrap and u < 0.5:
                    u += 1.0
                layer.data[li].uv = (u, v)
        col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, s in enumerate(self.shade):
            col.data[i].color = (s, s, s, 1.0)
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        groups = {}
        for i, w in enumerate(self.w):
            for bone, val in w.items():
                g = groups.get(bone) or ob.vertex_groups.new(name=B + bone)
                groups[bone] = g
                g.add([i], val, 'REPLACE')
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob.parent = arm
        ob.matrix_parent_inverse = arm.matrix_world.inverted()
        mod = ob.modifiers.new('Armature', 'ARMATURE')
        mod.object = arm
        return ob


def wrinkle(co, amount, freq=26.0):
    return noise.noise(Vector(co) * freq) * amount


# ---------------------------------------------------------------- veste ample
def torso_weights(x, y, z):
    w = {'Hips': 1 - ramp(z, 0.93, 1.04),
         'Spine': ramp(z, 0.93, 1.04) * (1 - ramp(z, 1.05, 1.12)),
         'Spine1': ramp(z, 1.05, 1.12) * (1 - ramp(z, 1.13, 1.21)),
         'Spine2': ramp(z, 1.13, 1.21) * (1 - ramp(z, 1.24, 1.32)),
         'Chest': ramp(z, 1.24, 1.32)}
    side = 'Left' if x > 0 else 'Right'
    low = (1 - ramp(z, 0.80, 0.96)) * ramp(abs(x), 0.025, 0.09)
    if low > 0:
        for k in list(w):
            w[k] *= 1 - 0.40 * low
        w[side + 'UpLeg'] = 0.40 * low
    # Poids spring-bones sur le bas flottant de la veste ultra-baggy
    hem = 1 - ramp(z, 0.74, 0.90)
    if hem > 0.01:
        hb = hem * 0.55
        for k in list(w):
            w[k] *= 1 - hb
        w['HemBack' if y >= 0 else 'HemFront'] = hb * (0.35 + 0.65 * abs(y) / max(0.01, abs(x) + abs(y)))
        w['HemLeft' if x >= 0 else 'HemRight'] = hb * (0.35 + 0.65 * abs(x) / max(0.01, abs(x) + abs(y)))
    sh = ramp(abs(x), 0.07, 0.17) * ramp(z, 1.17, 1.27)             # épaules
    if sh > 0:
        for k in list(w):
            w[k] *= 1 - 0.75 * sh
        w[side + 'Shoulder'] = 0.45 * sh
        w[side + 'Arm'] = 0.30 * sh
    return w


def jacket():
    c = Cloth()
    # z, demi-largeur, demi-profondeur, décalage y (coupe ultra-baggy V13)
    P = [(0.740, 0.220, 0.174, 0.014), (0.785, 0.230, 0.182, 0.014), (0.86, 0.212, 0.168, 0.012),
         (0.95, 0.188, 0.152, 0.010), (1.04, 0.180, 0.146, 0.008), (1.12, 0.186, 0.152, 0.006),
         (1.20, 0.196, 0.158, 0.006), (1.26, 0.192, 0.144, 0.008), (1.298, 0.154, 0.118, 0.010),
         (1.324, 0.098, 0.092, 0.010), (1.340, 0.070, 0.074, 0.010), (1.370, 0.066, 0.072, 0.006)]
    N, zs = 52, []
    for a, b in zip(P, P[1:]):
        steps = max(1, int((b[0] - a[0]) / 0.011 + 0.5))
        zs += [a[0] + (b[0] - a[0]) * i / steps for i in range(steps)]
    zs.append(P[-1][0])
    rings = []
    for z in zs:
        a, b, cy = prof(P, z)
        ring = []
        for i in range(N):
            t = 2 * math.pi * i / N
            ct, st = math.cos(t), math.sin(t)
            x = a * math.copysign(abs(ct) ** 0.88, ct)
            y = cy + b * math.copysign(abs(st) ** 0.90, st)
            fold = (math.sin(z * 85 + 3.4 * math.sin(t * 3 + z * 7)) * 0.0044 * (1 - ramp(z, 1.16, 1.26))
                    + math.sin(t * 6 + z * 16) * 0.0068 * (1 - ramp(z, 0.82, 1.02))
                    + wrinkle((x, y, z), 0.012, 15.0)) * (1 - ramp(z, 1.30, 1.33))
            d = Vector((ct, st, 0))
            co = Vector((x, y, z)) + d * fold
            ring.append(c.vert(co, torso_weights(co.x, co.y, co.z), 1.0 + min(0.0, fold) * 26, (i / N, (z - 0.74) / 0.61)))
        rings.append(ring)

    def mat(p):
        if p.z > 1.325:
            return 'JacketAccent'
        return 'JacketPanel'
    c.loft(rings, mat)

    # manches très amples + twist avant-bras
    S = [(0.060, 0.104, 0.120), (0.11, 0.110, 0.116), (0.17, 0.098, 0.102), (0.25, 0.090, 0.094),
         (0.32, 0.086, 0.090), (0.345, 0.094, 0.098), (0.40, 0.084, 0.088), (0.46, 0.088, 0.094),
         (0.505, 0.090, 0.096), (0.528, 0.056, 0.056), (0.548, 0.046, 0.046)]
    for sgn, side in ((1, 'Left'), (-1, 'Right')):
        rings = []
        K = 52
        for k in range(K + 1):
            u = 0.060 + (0.548 - 0.060) * k / K
            ry, rz = prof(S, u)
            droop = 0.025 * math.exp(-((u - 0.42) / 0.13) ** 2) + 0.014 * math.exp(-((u - 0.2) / 0.10) ** 2)
            ring = []
            for i in range(30):
                t = 2 * math.pi * i / 30
                fold = (math.sin(u * 155 + 2.6 * math.sin(t * 2 + 1)) * 0.0085 * math.exp(-((u - 0.345) / 0.055) ** 2)
                        + math.sin(u * 185 + t * 2) * 0.0072 * math.exp(-((u - 0.49) / 0.045) ** 2)
                        + wrinkle((u * sgn, math.cos(t) * 0.08, math.sin(t) * 0.08), 0.0085))
                if u > 0.52:
                    fold *= 0.2
                co = (sgn * u, 0.006 + (ry + fold) * math.cos(t), 1.268 - droop * (0.6 - 0.4 * math.sin(t)) + (rz + fold) * math.sin(t))
                w = {'Spine2': 0.55 * (1 - ramp(u, 0.065, 0.12)),
                     side + 'Shoulder': 0.45 * (1 - ramp(u, 0.065, 0.12)),
                     side + 'Arm': ramp(u, 0.065, 0.135) * (1 - ramp(u, 0.30, 0.39)),
                     side + 'ForeArm': ramp(u, 0.30, 0.39) * (1 - ramp(u, 0.44, 0.52)),
                     side + 'ForeArmTwist': ramp(u, 0.44, 0.52)}
                ring.append(c.vert(co, w, 1.0 + min(0.0, fold) * 24, (i / 30, 1.0 - k / K)))
            rings.append(ring)
        c.loft(rings, lambda p: 'JacketSleeve')

    # capuche repliée dans le dos (reliée à HoodJiggle)
    rings = []
    for k in range(9):
        phi = -0.5 + 1.9 * k / 8
        ring = []
        for i in range(24):
            t = math.pi * i / 23
            r = 1.0 + wrinkle((math.cos(t), phi, math.sin(t)), 0.10, 3.0)
            x = 0.132 * math.cos(t) * math.cos(phi * 0.55) * r
            y = 0.078 + 0.092 * math.sin(t) * math.cos(phi * 0.45) * r
            z = 1.265 + 0.088 * math.sin(phi) - 0.025 * math.sin(t) * (1 - phi)
            ring.append(c.vert((x, y, z), {'Spine2': 0.45, 'HoodJiggle': 0.55}, 0.86 + 0.14 * math.sin(t)))
        rings.append(ring)
    c.loft(rings, lambda p: 'Jacket' if p.z < 1.325 else 'JacketAccent', closed=False)
    return c.build('Jacket')


# ---------------------------------------------------------------- pantalon baggy
def pants():
    c = Cloth()
    P = [(0.800, 0.136, 0.126, 0.014), (0.86, 0.158, 0.146, 0.014), (0.93, 0.162, 0.140, 0.012),
         (0.99, 0.148, 0.124, 0.010), (1.025, 0.128, 0.106, 0.008)]
    rings = []
    for k in range(17):
        z = 0.800 + (1.025 - 0.800) * k / 16
        a, b, cy = prof(P, z)
        ring = []
        for i in range(36):
            t = 2 * math.pi * i / 36
            fold = wrinkle((math.cos(t) * 0.13, math.sin(t) * 0.12, z), 0.006)
            co = Vector((math.cos(t) * (a + fold), cy + math.sin(t) * (b + fold), z))
            side = 'Left' if co.x > 0 else 'Right'
            leg = (1 - ramp(z, 0.84, 0.96)) * ramp(abs(co.x), 0.0, 0.07)
            ring.append(c.vert(co, {'Hips': (1 - leg) * (1 - 0.5 * ramp(z, 0.98, 1.03)), 'Spine': (1 - leg) * 0.5 * ramp(z, 0.98, 1.03), side + 'UpLeg': leg}, 1.0 + min(0.0, fold) * 22, (i / 36, (z - 0.128) / 0.8)))
        rings.append(ring)
    c.loft(rings, lambda p: 'PantsAccent' if p.z > 1.005 else 'Pants', cap_start=True)

    # jambes : z, rayon, centre x, centre y (extra baggy V13 + spring bones PantCuffL/R)
    L = [(0.082, 0.152, 0.108, -0.006), (0.125, 0.188, 0.108, -0.008), (0.20, 0.198, 0.107, -0.006),
         (0.28, 0.186, 0.105, -0.002), (0.40, 0.174, 0.102, 0.002), (0.52, 0.162, 0.098, 0.004),
         (0.60, 0.156, 0.094, 0.002), (0.70, 0.158, 0.088, 0.008), (0.80, 0.160, 0.080, 0.012),
         (0.88, 0.146, 0.070, 0.012), (0.93, 0.116, 0.064, 0.012)]
    for sgn, side in ((1, 'Left'), (-1, 'Right')):
        cuff_bone = 'PantCuffL' if sgn > 0 else 'PantCuffR'
        rings = []
        K = 72
        for k in range(K + 1):
            z = 0.082 + (0.93 - 0.082) * k / K
            r, cx, cy = prof(L, z)
            ring = []
            for i in range(36):
                t = 2 * math.pi * i / 36
                stack = math.sin(z * 106 + 2.9 * math.sin(t * 2 + sgn)) * 0.015 * (1 - ramp(z, 0.24, 0.39)) * ramp(z, 0.095, 0.140)
                knee = math.sin(z * 108 + 3.0 * math.cos(t + sgn)) * 0.0095 * math.exp(-((z - 0.575) / 0.080) ** 2)
                fold = stack + knee + wrinkle((sgn * cx + math.cos(t) * r, math.sin(t) * r, z), 0.011)
                co = (sgn * cx + (r + fold) * math.cos(t), cy + (r * 1.07 + fold) * math.sin(t), z)
                cuff_w = (1 - ramp(z, 0.085, 0.28)) * 0.52
                w = {side + 'Leg': (1 - ramp(z, 0.525, 0.64)) * (1 - cuff_w),
                     cuff_bone: cuff_w,
                     side + 'UpLeg': ramp(z, 0.525, 0.64) * (1 - 0.4 * ramp(z, 0.85, 0.93)),
                     'Hips': 0.4 * ramp(z, 0.85, 0.93)}
                ring.append(c.vert(co, w, 1.0 + min(0.0, fold) * 21, ((t % (2 * math.pi)) / (2 * math.pi), (z - 0.082) / 0.848)))
            rings.append(ring)

        def mat(p, sgn=sgn):
            return 'Pants'                                            # V9 : jambes entièrement peintes dans la texture du pantalon
        c.loft(rings, mat, cap_end=True)
        # poche cargo
        rings = []
        for k in range(8):
            z = 0.655 + 0.115 * k / 7
            r, cx, cy = prof(L, z)
            ring = []
            for i in range(9):
                t = -0.75 + 1.5 * i / 8
                if sgn < 0:
                    t = math.pi - t
                bulge = 0.020 * math.sin(math.pi * i / 8) ** 0.4 * math.sin(math.pi * (k + 0.35) / 7.7) ** 0.4
                rr = r + 0.003 + bulge
                w = {side + 'Leg': 1 - ramp(z, 0.525, 0.64), side + 'UpLeg': ramp(z, 0.525, 0.64)}
                ring.append(c.vert((sgn * cx + rr * math.cos(t), cy + rr * math.sin(t), z), w, 0.9))
            rings.append(ring)
        c.loft(rings, lambda p: 'PantsAccent', closed=False)
    return c.build('Pants')


# ---------------------------------------------------------------- moufles
def mitts():
    c = Cloth()
    for sgn, side in ((1, 'Left'), (-1, 'Right')):
        H = [(0.522, 0.047, 0.043, 0.002, 0.0), (0.548, 0.050, 0.046, 0.002, 0.0), (0.562, 0.041, 0.034, 0.0, 0.0),
             (0.588, 0.052, 0.036, -0.002, -0.002), (0.625, 0.058, 0.035, -0.004, -0.004), (0.662, 0.050, 0.030, -0.004, -0.008),
             (0.690, 0.030, 0.019, -0.004, -0.012)]
        rings = []
        for u, ry, rz, cy, cz in H:
            ring = []
            for i in range(18):
                t = 2 * math.pi * i / 18
                co = (sgn * u, cy + ry * math.cos(t), 1.268 + cz + rz * math.sin(t))
                hand = ramp(u, 0.545, 0.565)
                ring.append(c.vert(co, {side + 'ForeArm': 1 - hand, side + 'Hand': hand + 0.001}, 1.0))
            rings.append(ring)
        c.loft(rings, lambda p: 'GlovesCuff' if abs(p.x) < 0.553 else 'Gloves', cap_end=True)
        rings = []
        for k, rad in enumerate((0.024, 0.023, 0.020, 0.012)):
            base = Vector((sgn * (0.588 + 0.017 * k), -0.040 - 0.014 * k, 1.258 - 0.004 * k))
            ring = [c.vert(base + Vector((math.cos(a) * rad * 0.75 * sgn, math.cos(a) * rad * 0.6, math.sin(a) * rad)), {side + 'Hand': 1.0}) for a in (2 * math.pi * i / 10 for i in range(10))]
            rings.append(ring)
        c.loft(rings, lambda p: 'Gloves', cap_end=True)
    return c.build('Gloves')


# ---------------------------------------------------------------- chaussures de ski
def boots():
    c = Cloth()
    for sgn, side in ((1, 'Left'), (-1, 'Right')):
        cx = sgn * 0.104
        # coque : y (arrière +, avant -), demi-largeur, hauteur
        P = [(-0.178, 0.030, 0.040), (-0.165, 0.050, 0.062), (-0.12, 0.060, 0.078), (-0.065, 0.062, 0.098),
             (-0.02, 0.061, 0.135), (0.03, 0.060, 0.150), (0.068, 0.054, 0.135), (0.085, 0.034, 0.085)]
        rings = []
        for k in range(25):
            y = -0.178 + 0.263 * k / 24
            hw, h = prof(P, y)
            ring = []
            for i in range(20):
                t = 2 * math.pi * i / 20
                ct, st = math.cos(t), math.sin(t)
                x = cx + hw * math.copysign(abs(ct) ** 0.65, ct)
                z = h * 0.5 + h * 0.5 * math.copysign(abs(st) ** 0.65, st)
                ring.append(c.vert((x, y, z), {side + 'Foot': 1.0}))
            rings.append(ring)
        c.loft(rings, lambda p: 'BootAccent' if p.z < 0.022 else 'BootShell', cap_start=True, cap_end=True)
        # tige
        rings = []
        for k in range(10):
            z = 0.095 + 0.150 * k / 9
            r = 0.064 - 0.004 * k / 9
            ring = []
            for i in range(20):
                t = 2 * math.pi * i / 20
                up = ramp(z, 0.17, 0.24)
                ring.append(c.vert((cx + r * math.cos(t), 0.004 + r * 1.08 * math.sin(t), z), {side + 'Foot': 1 - 0.65 * up, side + 'Leg': 0.65 * up}))
            rings.append(ring)
        c.loft(rings, lambda p: 'BootAccent' if (0.15 < p.z < 0.166 or p.z > 0.232) else 'BootShell')
    return c.build('Boots')


# ---------------------------------------------------------------- tête : pièces séparées
def split_head():
    """Sépare la tête d'origine en pièces que le jeu affiche ou cache (cheveux, casque audio, lunettes rondes)."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    label, seen = {}, set()
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, comp = [v], []
        seen.add(v.index)
        while stack:
            a = stack.pop()
            comp.append(a)
            for e in a.link_edges:
                o = e.other_vert(a)
                if o.index not in seen:
                    seen.add(o.index)
                    stack.append(o)
        xs, ys = [q.co.x for q in comp], [q.co.y for q in comp]
        n, xmax = len(comp), max(abs(x) for x in xs)
        if n > 1500 and xmax > 0.20:
            cls = 'HairPuffs'
        elif n > 2000 and xmax > 0.10 and xmax < 0.16:
            cls = 'HairPhones'
        elif (n <= 300 and min(ys) < -0.098) or (n <= 20 and xmax > 0.07):
            cls = 'RoundGlasses'
        else:
            cls = 'Head'
        for q in comp:
            label[q.index] = cls
        print('INFO île %-12s sommets=%4d x±%.3f y %.3f..%.3f' % (cls, n, xmax, min(ys), max(ys)))
    bm.free()
    parts = {}
    for cls in ('Head', 'HairPuffs', 'HairPhones', 'RoundGlasses'):
        ob = body.copy()
        ob.data = body.data.copy()
        bpy.context.collection.objects.link(ob)
        bmx = bmesh.new()
        bmx.from_mesh(ob.data)
        bmx.verts.ensure_lookup_table()
        bmesh.ops.delete(bmx, geom=[f for f in bmx.faces if any(label[v.index] != cls for v in f.verts)], context='FACES')
        bmesh.ops.delete(bmx, geom=[v for v in bmx.verts if not v.link_faces], context='VERTS')
        bmx.to_mesh(ob.data)
        bmx.free()
        ob.name = cls
        ob.data.name = cls
        parts[cls] = ob
    bpy.data.objects.remove(body, do_unlink=True)
    return parts


head_parts = split_head()
hv = [v.co.copy() for v in head_parts['Head'].data.vertices]
# Le masque de visage d'origine est ouvert derrière : casque, bonnet et masque suivent un crâne ellipsoïdal ajusté dessus.
YC, ZC, CZ = -0.025, 1.470, 0.105
HEAD_TOP = ZC + CZ
print('INFO crâne modélisé : centre y=%.3f z=%.3f sommet z=%.3f (visage original : sommet z=%.3f)' % (YC, ZC, HEAD_TOP, max(v.z for v in hv)))


def skull_r(z, t, m=0.0):
    """Rayon du crâne (agrandi de m) à la hauteur z, dans la direction t (0 = +x, -π/2 = avant)."""
    f = 1.0 - ((z - ZC) / (CZ + m)) ** 2
    if f <= 0.0:
        return 0.0
    c, s = math.cos(t), math.sin(t)
    A, b = 0.087 + m, (0.072 if s < 0 else 0.095) + m
    return math.sqrt(f) / math.sqrt((c / A) ** 2 + (s / b) ** 2)


def headgear_ring(c, z, t, r, shade=1.0, uv=(0.0, 0.0)):
    return c.vert((r * math.cos(t), YC + r * math.sin(t), z), {'Head': 1.0}, shade, uv)


def dome(c, name_mat, zbot_fn, margin, N=48, K=16, ribs=0, rib_amp=0.0, cuff=0.0):
    """Coque de casque ou de bonnet qui épouse le crâne ; zbot_fn(t) = bord inférieur selon la direction."""
    ztop = HEAD_TOP + margin
    rings = []
    for k in range(K + 1):
        ring = []
        for i in range(N):
            t = -math.pi + 2 * math.pi * i / N
            zb = zbot_fn(t)
            u = k / K
            z = zb + (ztop - zb) * u
            r = skull_r(min(z, ztop - 1e-4), t, margin)
            if cuff and z < zb + cuff:
                r += 0.0055 * (1 - (z - zb) / cuff) ** 0.5 + 0.0035
            if ribs and r > 0:
                r += rib_amp * math.sin(t * ribs) * (1 - 0.6 * u)
            ring.append(c.vert((r * math.cos(t), YC + r * math.sin(t), z), {'Head': 1.0}, 1.0,
                               (((t % (2 * math.pi)) / (2 * math.pi)), u)))
        rings.append(ring)
    c.loft(rings, name_mat)
    return ztop


def helmet():
    c = Cloth()
    def zbot(t):
        f = max(0.0, math.cos(t + math.pi / 2))           # 1 = face, 0 = côtés, <0 = dos
        return 1.398 + 0.116 * smooth(f * 1.15)

    def mat(p):
        a = math.atan2(p.y - YC, p.x)
        rel = (p.z - zbot(a)) / (HEAD_TOP + 0.016 - zbot(a))
        if rel < 0.10:
            return 'HelmetAccent'                                # liseré du bord
        if abs(p.x) < 0.007 and p.z > 1.50 and rel > 0.35:
            return 'HelmetAccent'                                # bande centrale
        return 'HelmetShell'
    dome(c, mat, zbot, 0.017, N=56, K=18)
    # protège-oreilles
    for sgn in (1, -1):
        rings = []
        for k in range(7):
            u = k / 6
            ring = []
            for i in range(14):
                t = 2 * math.pi * i / 14
                rr = 0.034 * (1 - 0.35 * u) * (1.0 if k < 6 else 0.4)
                ring.append(c.vert((sgn * (skull_r(1.45, 0.0, 0.017) - 0.004 + 0.012 * u), YC + 0.006 + rr * math.cos(t), 1.452 + rr * 1.15 * math.sin(t)), {'Head': 1.0}))
            rings.append(ring)
        c.loft(rings, lambda p: 'HelmetPad', cap_end=True)
    return c.build('Helmet')


def beanie():
    c = Cloth()
    def zbot(t):
        f = max(0.0, math.cos(t + math.pi / 2))
        return 1.415 + 0.098 * smooth(f)                      # couvre les oreilles et la nuque, remonte devant les sourcils

    N = 48

    def mat(p):
        a = math.atan2(p.y - YC, p.x)
        seg = int(((a % (2 * math.pi)) / (2 * math.pi)) * N * 0.5)
        zb = zbot(a)
        if p.z < zb + 0.036:
            return 'BeanieCuff'
        row = int((p.z - zb) / 0.024)
        return 'BeanieA' if (seg + row) % 2 == 0 else 'BeanieB'
    ztop = dome(c, mat, zbot, 0.0125, N=N, K=14, ribs=64, rib_amp=0.0016, cuff=0.036)
    b = c.build('Beanie')
    c2 = Cloth()
    rings = []
    for k in range(7):
        phi = math.pi * k / 6
        ring = []
        for i in range(14):
            t = 2 * math.pi * i / 14
            rr = 0.036 * math.sin(phi) if 0 < k < 6 else 0.0
            ring.append(c2.vert((rr * math.cos(t), YC + rr * math.sin(t), ztop + 0.020 - 0.032 * math.cos(phi) + 0.012), {'Head': 1.0}))
        rings.append(ring)
    c2.loft(rings, lambda p: 'BeanieB')
    return b, c2.build('BeaniePom')


def goggles(up):
    """Masque de ski : cadre, écran miroir et élastique. up=True : relevé sur le front, par-dessus le casque ou le bonnet."""
    c = Cloth()
    zc = 1.462 + (0.083 if up else 0.0)
    mh = 0.022 if up else 0.015                                # marge au-dessus du crâne (le casque/bonnet passe dessous quand relevé)
    rinf = lambda t: skull_r(zc, t, mh)
    half_h, depth = 0.026, 0.021
    sweep = math.radians(54)
    # cadre : profil rectangulaire arrondi, balayé sur un arc devant le visage
    prof_rz = [(0.0, -half_h * 0.92), (0.0, half_h * 0.92), (0.004, half_h), (depth - 0.006, half_h), (depth, half_h * 0.9),
               (depth, -half_h * 0.9), (depth - 0.006, -half_h), (0.004, -half_h)]
    NS = 36
    rings = []
    for k in range(NS + 1):
        t = -math.pi / 2 - sweep + 2 * sweep * k / NS
        end = 1 - smooth(min(k, NS - k) / 3.0)
        ring = []
        for (dr, dz) in prof_rz:
            rr = rinf(t) + dr * (1 - 0.5 * end)
            ring.append(c.vert((rr * math.cos(t), YC + rr * math.sin(t), zc + dz * (1 - 0.35 * end)), {'Head': 1.0}))
        rings.append(ring)
    c.loft(rings, lambda p: 'GoggleFrame', cap_start=True, cap_end=True)
    # écran miroir un peu en avant du cadre
    lens_rings = []
    for k in range(NS + 1):
        t = -math.pi / 2 - sweep * 0.86 + 2 * sweep * 0.86 * k / NS
        ring = []
        for j in range(5):
            dz = (-0.5 + j / 4) * 2 * (half_h - 0.0105)
            bulge = 0.0036 * (1 - ((j - 2) / 2) ** 2)
            rr = rinf(t) + depth + 0.0014 + bulge
            ring.append(c.vert((rr * math.cos(t), YC + rr * math.sin(t), zc + dz), {'Head': 1.0}))
        lens_rings.append(ring)
    c.loft(lens_rings, lambda p: 'GoggleLens', closed=False)
    # élastique autour de la tête
    rings = []
    rsf = lambda t, z: skull_r(z, t, mh + 0.003)
    zs = [zc - 0.011, zc + 0.011]
    first = -math.pi / 2 + sweep * 0.97
    last = -math.pi / 2 - sweep * 0.97 + 2 * math.pi
    NSTR = 52
    for k in range(NSTR + 1):
        t = first + (last - first) * k / NSTR
        ring = [c.vert((rsf(t, z) * math.cos(t), YC + rsf(t, z) * math.sin(t), z), {'Head': 1.0}) for z in zs]
        rings.append(ring)
    c.loft(rings, lambda p: 'GoggleStrap', closed=False)
    return c.build('GogglesUp' if up else 'GogglesOn')


headgear = [helmet()] + list(beanie()) + [goggles(False), goggles(True)]
garments = [jacket(), pants(), mitts(), boots()]
for g in garments + headgear:
    bpy.ops.object.select_all(action='DESELECT')
    g.select_set(True)
    bpy.context.view_layer.objects.active = g
    sub = g.modifiers.new('Subsurf', 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.modifier_apply(modifier=sub.name)
    for p in g.data.polygons:
        p.use_smooth = True
    print('INFO %-8s sommets=%d faces=%d' % (g.name, len(g.data.vertices), len(g.data.polygons)))

# ---------------------------------------------------------------- export
os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
for o in [arm] + list(head_parts.values()) + garments + headgear:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'rider_v10.glb'), export_format='GLB', use_selection=True,
                          export_yup=True, export_skins=True, export_animations=False, export_materials='EXPORT',
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'rider_v10.blend'))

# ---------------------------------------------------------------- aperçus (combinaisons de tête + corps entier + position fléchie)
if PREVIEW:
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.world = bpy.data.worlds.new('w')
    sc.world.color = (0.30, 0.36, 0.46)
    cam = bpy.data.cameras.new('c')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = 520, 640

    def shot(pos, name, target=(0, 0, 0.85), scale=1.95):
        cam.ortho_scale = scale
        co.location = pos
        d = Vector(target) - Vector(pos)
        co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREVIEW, name)
        bpy.ops.render.render(write_still=True)

    allobj = {o.name: o for o in head_parts.values()}
    allobj.update({o.name: o for o in headgear})

    def show(names):
        for n, o in allobj.items():
            o.hide_render = n not in names
            o.hide_viewport = n not in names

    combos = {
        'casque': ['Head', 'Helmet', 'GogglesOn'],
        'bonnet': ['Head', 'Beanie', 'BeaniePom', 'GogglesUp'],
        'nu': ['Head', 'HairPuffs', 'HairPhones', 'RoundGlasses'],
        'casque_haut': ['Head', 'Helmet', 'GogglesUp'],
    }
    sc.render.resolution_x, sc.render.resolution_y = 520, 520
    for cname, names in combos.items():
        show(names)
        shot((0, -3, 1.5), 'v8_tete_%s_face.png' % cname, (0, 0, 1.5), 0.55)
        shot((3, 0, 1.5), 'v8_tete_%s_profil.png' % cname, (0, 0, 1.5), 0.55)
    show(combos['casque'])
    sc.render.resolution_x, sc.render.resolution_y = 520, 640
    shot((0, -4, 0.85), 'v8_front.png')
    shot((2.8, 2.8, 1.2), 'v8_back34.png')
    show(combos['bonnet'])

    def turn(bone, axis, deg):
        pb = arm.pose.bones[B + bone]
        bpy.context.view_layer.update()
        head = pb.matrix.to_translation()
        rot = mathutils.Matrix.Translation(head) @ mathutils.Matrix.Rotation(math.radians(deg), 4, axis) @ mathutils.Matrix.Translation(-head)
        pb.matrix = rot @ pb.matrix

    for s_, k in (('Left', 1), ('Right', -1)):
        turn(s_ + 'UpLeg', 'X', -72)
        turn(s_ + 'Leg', 'X', 105)
        turn(s_ + 'Foot', 'X', -33)
        turn(s_ + 'Arm', 'Y', 62 * k)
        turn(s_ + 'ForeArm', 'X', -45)
    turn('Spine', 'X', 28)
    shot((3.4, -1.4, 1.0), 'v8_crouch.png')
    shot((1.8, 3.2, 1.2), 'v8_crouch_back.png')
