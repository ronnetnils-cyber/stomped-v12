"""STOMPED V9 : rochers, troncs couchés et souches du Freeride (Blender 5.3, couleurs de sommets, neige sur le dessus).

  blender --background --factory-startup --python build_nature.py [-- dossier_apercus]

Sortie (../assets_v10) : nature_pack.glb (un objet par modèle : rock_a..e, log_a..c, stump_a..b ; origine au sol, long axe = Y).
"""
import bpy, bmesh, json, math, os, random, sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
PI = math.pi


def n3(v, seed):
    return noise.noise(Vector((v.x, v.y, v.z)) + Vector((seed * 11.7, seed * 5.3, seed * 3.1)))


def fbm3(v, seed, octaves=4, f0=1.0):
    a, s, norm, f = 1.0, 0.0, 0.0, f0
    for i in range(octaves):
        s += a * n3(v * f, seed + i * 2.3)
        norm += a
        a *= 0.5
        f *= 2.05
    return s / norm


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


SNOW = (0.93, 0.96, 1.0)


def shade(bm, base, seed, snow_k=0.62, banded=True, moss=False):
    """Couleurs de sommets : matière + neige sur les faces tournées vers le haut."""
    layer = bm.verts.layers.float_color.get('Col') or bm.verts.layers.float_color.new('Col')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for v in bm.verts:
        nz = v.normal.z
        g = fbm3(v.co * 1.7, seed + 9, 3)
        k = 0.5 + 0.5 * math.sin(v.co.z * 3.1 + 2.0 * g) if banded else 0.5
        f = 0.82 + 0.28 * k + 0.12 * g
        c = (base[0] * f, base[1] * f, base[2] * f)
        if moss and g > 0.18:
            c = (c[0] * 0.8, c[1] * 1.05, c[2] * 0.7)
        s = smooth((nz - snow_k) / 0.3) * (0.9 + 0.1 * g)
        s = min(1.0, max(0.0, s))
        v[layer] = (c[0] * (1 - s) + SNOW[0] * s, c[1] * (1 - s) + SNOW[1] * s, c[2] * (1 - s) + SNOW[2] * s, 1.0)


def finish(bm, name, mat, angle=42.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.edges.ensure_lookup_table()
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle):
            e.smooth = False
    me = bpy.data.meshes.new(name + '_Mesh')
    bm.to_mesh(me)
    bm.free()
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def material():
    m = bpy.data.materials.new('NatureVC')
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    att = m.node_tree.nodes.new('ShaderNodeVertexColor')
    att.layer_name = 'Col'
    m.node_tree.links.new(att.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.9
    return m


def rock(name, seed, sx, sy, sz, tilt=0.0, facet=0.45):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    rnd = random.Random(seed)
    for v in bm.verts:
        p = v.co.copy()
        big = fbm3(p * 0.9, seed, 3)
        ridge = 1.0 - abs(n3(p * 2.3, seed + 4))
        d = 1.0 + 0.30 * big + facet * 0.18 * ridge
        v.co = Vector((p.x * sx * d, p.y * sy * d, p.z * sz * d))
        if v.co.z < -0.25 * sz:                                    # le dessous est plat (enterré)
            v.co.z = -0.25 * sz + (v.co.z + 0.25 * sz) * 0.15
    # facettes : on durcit les arêtes en rapprochant les sommets d'une grille
    if tilt:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(tilt, 3, 'X'), verts=bm.verts)
    shade(bm, (0.30, 0.28, 0.26), seed, snow_k=0.62)
    return finish(bm, name, MAT, angle=35.0)


def tube_mesh(bm, length, r0, r1, seed, segs=16, rings=22, rough=0.10, jag_end=0.0, rootball=False):
    """Tronc allongé selon Y, centré, dessus à z = 2 r (enterré d'un tiers)."""
    rows = []
    for j in range(rings + 1):
        t = j / rings
        y = (t - 0.5) * length
        r = r0 + (r1 - r0) * t
        row = []
        for i in range(segs):
            a = i * 2 * PI / segs
            bark = 0.5 * math.sin(a * 5 + 2.0 * n3(Vector((a, y * 0.2, 0)), seed)) * rough + rough * 0.6 * fbm3(Vector((math.cos(a) * 2, math.sin(a) * 2, y * 0.8)), seed, 3)
            rr = r * (1.0 + bark)
            if jag_end and t > 0.82:
                rr *= 1.0 - jag_end * smooth((t - 0.82) / 0.18) * (0.35 + 0.65 * abs(n3(Vector((a * 1.7, 0, 0)), seed + 2)))
            row.append(bm.verts.new((math.cos(a) * rr, y, r * 0.55 + math.sin(a) * rr)))
        rows.append(row)
    for j in range(rings):
        for i in range(segs):
            i2 = (i + 1) % segs
            try:
                bm.faces.new((rows[j][i], rows[j][i2], rows[j + 1][i2], rows[j + 1][i]))
            except ValueError:
                pass
    for row, flip in ((rows[0], False), (rows[-1], True)):
        c = bm.verts.new((0, row[0].co.y, r0 * 0.55 if row is rows[0] else r1 * 0.55))
        for i in range(segs):
            i2 = (i + 1) % segs
            try:
                bm.faces.new((c, row[i2], row[i]) if not flip else (c, row[i], row[i2]))
            except ValueError:
                pass
    return rows


def branch(bm, base, direction, length, r, seed, segs=7):
    d = Vector(direction).normalized()
    side = d.cross(Vector((0, 0, 1)))
    if side.length < 1e-3:
        side = Vector((1, 0, 0))
    side.normalize()
    up = d.cross(side).normalized()
    prev = None
    for j in range(4):
        t = j / 3
        c = Vector(base) + d * length * t
        rr = r * (1 - 0.7 * t)
        ring = [bm.verts.new(c + side * math.cos(i * 2 * PI / segs) * rr + up * math.sin(i * 2 * PI / segs) * rr) for i in range(segs)]
        if prev:
            for i in range(segs):
                try:
                    bm.faces.new((prev[i], prev[(i + 1) % segs], ring[(i + 1) % segs], ring[i]))
                except ValueError:
                    pass
        prev = ring
    try:
        bm.faces.new(prev)
    except ValueError:
        pass


def log(name, seed, length, r0, r1, branches=3, jag=0.0, root=False):
    bm = bmesh.new()
    tube_mesh(bm, length, r0, r1, seed, jag_end=jag)
    rnd = random.Random(seed)
    for _ in range(branches):
        y = rnd.uniform(-0.4, 0.35) * length
        a = rnd.uniform(0.3, 2.8)
        rr = r0 + (r1 - r0) * (y / length + 0.5)
        base = Vector((math.cos(a) * rr * 0.9, y, rr * 0.55 + math.sin(a) * rr * 0.9))
        branch(bm, base, (math.cos(a) * 0.8, rnd.uniform(-0.3, 0.5), math.sin(a) * 0.8 + 0.25), rnd.uniform(0.5, 1.1), 0.07, seed + y)
    if root:                                                          # motte de racines arrachée
        cy = -length * 0.5 - r0 * 0.4
        for v in list(bm.verts):
            pass
        ball = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in ball['verts']:
            p = v.co.copy()
            d = 1.0 + 0.35 * fbm3(p * 1.4, seed + 7, 3)
            v.co = Vector((p.x * r0 * 2.0 * d, cy + p.y * r0 * 1.2 * d, r0 * 1.0 + p.z * r0 * 1.6 * d))
        for k in range(9):
            a = k * 2 * PI / 9 + rnd.random()
            branch(bm, (math.cos(a) * r0 * 0.9, cy, r0 + math.sin(a) * r0 * 1.0), (math.cos(a), -rnd.uniform(0.5, 1.3), math.sin(a) * 0.9 + 0.5), rnd.uniform(0.9, 1.7), 0.09, seed + k)
    shade(bm, (0.28, 0.20, 0.15), seed, snow_k=0.48, banded=False)
    return finish(bm, name, MAT, angle=50.0)


def stump(name, seed, r, h):
    bm = bmesh.new()
    segs, rings = 14, 6
    rows = []
    for j in range(rings + 1):
        t = j / rings
        row = []
        for i in range(segs):
            a = i * 2 * PI / segs
            flare = 1.0 + 0.5 * (1 - t) ** 3 * (0.4 + 0.6 * abs(math.sin(a * 3 + seed)))      # empattement
            jag = 1.0 - (0.45 * abs(n3(Vector((a * 1.4, 0, 0)), seed)) * smooth((t - 0.8) / 0.2))
            rr = r * flare * (1.0 + 0.08 * n3(Vector((a * 3, t, 0)), seed))
            z = h * t * (1.0 if t < 0.8 else 1.0 + 0.5 * abs(n3(Vector((a * 1.3, 0, 0)), seed + 1)) * (t - 0.8) / 0.2)
            row.append(bm.verts.new((math.cos(a) * rr * jag, math.sin(a) * rr * jag, z - 0.05)))
        rows.append(row)
    for j in range(rings):
        for i in range(segs):
            bm.faces.new((rows[j][i], rows[j][(i + 1) % segs], rows[j + 1][(i + 1) % segs], rows[j + 1][i]))
    top = bm.verts.new((0, 0, h * 1.02))
    for i in range(segs):
        bm.faces.new((top, rows[-1][(i + 1) % segs], rows[-1][i]))
    shade(bm, (0.30, 0.22, 0.16), seed, snow_k=0.55, banded=False)
    return finish(bm, name, MAT, angle=45.0)


MAT = None


def main():
    global MAT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MAT = material()
    objs = [
        rock('rock_a', 1, 1.00, 0.90, 0.80),
        rock('rock_b', 2, 1.30, 0.85, 0.70),
        rock('rock_c', 3, 0.90, 1.00, 1.10),
        rock('rock_d', 4, 1.15, 1.15, 0.95, facet=0.9),
        rock('rock_e', 5, 1.50, 0.80, 0.62, facet=0.7),
        log('log_a', 11, 5.6, 0.34, 0.30, branches=3),
        log('log_b', 12, 4.2, 0.30, 0.26, branches=2, jag=0.8),
        log('log_c', 13, 6.8, 0.40, 0.28, branches=4, root=True),
        stump('stump_a', 21, 0.40, 0.75),
        stump('stump_b', 22, 0.30, 0.45),
    ]
    x = 0.0
    for ob in objs:
        ob.location.x = x
        x += 4.5
    # export : les positions restent celles du modèle (on les remet à zéro avant l'export)
    saved = [(ob, ob.location.copy()) for ob in objs]
    for ob in objs:
        ob.location = (0, 0, 0)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'nature_pack.glb'), export_format='GLB', export_yup=True,
                              export_normals=True, export_materials='EXPORT')
    for ob, loc in saved:
        ob.location = loc
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'nature_pack.blend'))
    print('NATURE OK', len(objs), 'objets', sum(len(o.data.polygons) for o in objs), 'faces')
    if PREVIEW:
        blh.preview(os.path.join(PREVIEW, 'nature.png'), (20, 0, 0.8), (20, -17, 8), size=(1700, 700), lens=40, ground=True, color='VERTEX')


main()
