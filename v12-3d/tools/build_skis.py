"""STOMPED V8 : 4 formes de skis freestyle avec fixations (park, slim, free, jib).

  blender --background --factory-startup --python build_skis.py
Sorties : ../assets_v10/ski_park.glb, ski_slim.glb, ski_free.glb, ski_jib.glb   (axe long : Y dans Blender = -Z dans le jeu, spatule vers l'avant)
Les noms de matériaux sont ceux que le jeu recolore selon la paire choisie.
"""
import bpy, bmesh, math, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
# forme : bouts (m), demi-largeurs patin / spatule / talon, relevés spatule / talon, dessin du dessus
SHAPES = {
    'park':  dict(tail=-0.89, tip=0.91, w0=0.059, wt=0.075, wl=0.072, rt=0.092, rl=0.084, graphic='chevron', label='PARK TWIN 118 mm'),
    'slim':  dict(tail=-0.80, tip=0.82, w0=0.047, wt=0.060, wl=0.057, rt=0.072, rl=0.064, graphic='stripes', label='JIB SLIM 94 mm'),
    'free':  dict(tail=-0.92, tip=0.99, w0=0.064, wt=0.084, wl=0.066, rt=0.105, rl=0.042, graphic='diagonal', label='FREERIDE 128 mm'),
    'jib':   dict(tail=-0.75, tip=0.77, w0=0.052, wt=0.068, wl=0.066, rt=0.084, rl=0.080, graphic='checker', label='MINI JIB 104 mm'),
    'board': dict(tail=-0.78, tip=0.80, w0=0.126, wt=0.148, wl=0.148, rt=0.078, rl=0.078, graphic='chevron', label='SNOWBOARD 158'),
}
S = SHAPES['park']
TAIL, TIP = S['tail'], S['tip']


def set_shape(name):
    global S, TAIL, TIP
    S = SHAPES[name]
    TAIL, TIP = S['tail'], S['tip']


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def mat(name, rgb, rough=0.35, metal=0.1):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*rgb, 1)
    return m


def half_width(y):
    """Largeur : spatule 148 mm, patin 118 mm, talon 138 mm, bouts arrondis."""
    if y >= 0:
        w = S['w0'] + (S['wt'] - S['w0']) * smooth(y / 0.66)
        end = (y - 0.70) / (TIP - 0.70)
    else:
        w = S['w0'] + (S['wl'] - S['w0']) * smooth(-y / 0.66)
        end = (-y - 0.70) / (-TAIL - 0.70)
    if end > 0:
        w *= math.sqrt(max(0.0, 1 - min(1.0, end) ** 2.2)) * 0.97 + 0.03
    return w


def base_z(y):
    z = 0.010 * max(0.0, 1 - (y / 0.50) ** 2)                 # cambre (V9 : un peu plus marqué)
    if y > 0.40:
        z += ((y - 0.40) / (TIP - 0.40)) ** 2.5 * S['rt']        # V9 : rocker régulier, spatule peu relevée
    if y < -0.44:
        z += ((-y - 0.44) / (-TAIL - 0.44)) ** 2.5 * S['rl']     # talon relevé (twin-tip)
    return z


def thick(y):
    return 0.0075 + 0.0075 * max(0.0, 1 - (y / 0.62) ** 2)


def graphic(x, y, hw):
    """True = couleur d'accent."""
    u = x / max(hw, 1e-4)
    g = S['graphic']
    if g == 'stripes':                                           # deux bandes longues + spatule/talon pleins
        if y > 0.62 or y < -0.58:
            return True
        return 0.22 < abs(u) < 0.46
    if g == 'diagonal':                                          # grandes diagonales
        return ((y * 3.2 + u * 0.9) % 1.0) < 0.34 or y > 0.86
    if g == 'checker':                                           # damier
        return (int((y + 2) / 0.095) + int((u + 2) / 0.42)) % 2 == 0 and (y > 0.30 or y < -0.30)
    if y > 0.50:
        return (y - u * 0.10) % 0.19 > 0.085 or y > 0.80
    if y < -0.56:
        return (y + u * 0.09) % 0.17 > 0.09
    if 0.24 < y < 0.50:
        return abs(u - (y - 0.37) * 5.0) < 0.20
    return abs(u) < 0.07 and -0.50 < y < -0.24


def new_object(name, verts, faces, mats, smooth_faces=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], [f for f, _ in faces])
    order = []
    for _, m in faces:
        if m not in order:
            order.append(m)
            me.materials.append(mats[m])
    for p, (_, m) in zip(me.polygons, faces):
        p.material_index = order.index(m)
        p.use_smooth = smooth_faces
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(38):
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def ski_body(M):
    NY, NX = 120, 10
    verts, faces = [], []
    rows = []
    for j in range(NY + 1):
        y = TAIL + (TIP - TAIL) * j / NY
        hw, z, t = half_width(y), base_z(y), thick(y)
        top = [(-hw * 0.93 + 1.86 * hw * i / NX * 1.0, y, z + t + 0.0028 * (1 - (2 * i / NX - 1) ** 2)) for i in range(NX + 1)]
        base = [(-hw, y, z), (hw, y, z)]
        edge = [(-hw * 1.008, y, z + 0.0032), (hw * 1.008, y, z + 0.0032)]
        ids = {}
        for key, pts in (('top', top), ('base', base), ('edge', edge)):
            ids[key] = list(range(len(verts), len(verts) + len(pts)))
            verts += pts
        rows.append(ids)
    for j in range(NY):
        a, b = rows[j], rows[j + 1]
        y = TAIL + (TIP - TAIL) * (j + 0.5) / NY
        faces.append(((a['base'][0], b['base'][0], b['base'][1], a['base'][1]), 'SkiBase'))
        for s, ti in ((0, 0), (1, -1)):
            faces.append(((a['base'][s], a['edge'][s], b['edge'][s], b['base'][s]), 'SkiEdge'))
            faces.append(((a['edge'][s], a['top'][ti], b['top'][ti], b['edge'][s]), 'SkiTopsheet'))
        hw = half_width(y)
        for i in range(NX):
            x = -hw * 0.93 + 1.86 * hw * (i + 0.5) / NX
            faces.append(((a['top'][i], a['top'][i + 1], b['top'][i + 1], b['top'][i]), 'SkiAccent' if graphic(x, y, hw) else 'SkiTopsheet'))
    for r in (rows[0], rows[-1]):
        ring = [r['base'][0], r['base'][1], r['edge'][1]] + r['top'][::-1] + [r['edge'][0]]
        faces.append((tuple(ring), 'SkiEdge'))
    return new_object('SkiBody', verts, faces, M)


def block(name, M, m, x, y, z, sx, sy, sz, taper=0.82, bevel=0.007, tilt=0.0):
    """Pavé chanfreiné (dessus légèrement plus étroit), incliné autour de X."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.z > 0 else 1.0
        v.co.x *= sx * k
        v.co.y *= sy * (k if v.co.z > 0 else 1)
        v.co.z *= sz
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, sz * 0.4, sx * 0.4, sy * 0.4), segments=2, affect='EDGES', profile=0.6)
    c, s = math.cos(tilt), math.sin(tilt)
    for v in bm.verts:
        yy, zz = v.co.y * c - v.co.z * s, v.co.y * s + v.co.z * c
        v.co = Vector((v.co.x + x, yy + y, zz + z))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M[m])
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def bindings(M):
    top = base_z(0) + thick(0)                                    # dessus du ski au patin (≈ 21 mm)
    block('ToePlate', M, 'BindDark', 0, 0.195, top + 0.004, 0.078, 0.125, 0.014)
    block('ToeBody', M, 'BindDark', 0, 0.213, top + 0.030, 0.070, 0.058, 0.046, 0.70, 0.012)
    block('ToeCup', M, 'SkiAccent', 0, 0.181, top + 0.047, 0.060, 0.022, 0.024, 0.75, 0.007)
    for s in (-1, 1):
        block('ToeWing%d' % s, M, 'BindMetal', s * 0.039, 0.168, top + 0.036, 0.013, 0.034, 0.022, 0.8, 0.004)
        block('BrakeArm%d' % s, M, 'BindMetal', s * 0.066, -0.060, top + 0.020, 0.008, 0.150, 0.007, 1.0, 0.002, -0.17)
        block('BrakePad%d' % s, M, 'BindDark', s * 0.066, -0.135, top + 0.034, 0.016, 0.040, 0.013, 0.8, 0.004, -0.17)
    block('AFD', M, 'BindMetal', 0, 0.138, top + 0.004, 0.058, 0.040, 0.009)
    block('HeelPlate', M, 'BindDark', 0, -0.135, top + 0.005, 0.082, 0.175, 0.015)
    block('HeelBody', M, 'BindDark', 0, -0.168, top + 0.040, 0.072, 0.072, 0.062, 0.66, 0.014)
    block('HeelCup', M, 'SkiAccent', 0, -0.132, top + 0.060, 0.056, 0.022, 0.032, 0.8, 0.007)
    block('HeelLever', M, 'BindMetal', 0, -0.222, top + 0.052, 0.044, 0.062, 0.016, 0.85, 0.005, 0.50)


def board_bindings(M):
    top = base_z(0) + thick(0)
    for y_pos in (0.27, -0.27):
        block('Base_%+.2f' % y_pos, M, 'BindDark', 0, y_pos, top + 0.008, 0.20, 0.14, 0.016, 0.7, 0.006)
        block('Highback_%+.2f' % y_pos, M, 'SkiAccent', -0.095, y_pos, top + 0.085, 0.022, 0.125, 0.145, 0.75, 0.008)
        block('Strap_%+.2f' % y_pos, M, 'BindDark', 0.01, y_pos, top + 0.058, 0.17, 0.048, 0.024, 0.7, 0.006)
        block('Buckle_%+.2f' % y_pos, M, 'BindMetal', 0.085, y_pos, top + 0.058, 0.026, 0.034, 0.016, 0.8, 0.004)


def build(name):
    set_shape(name)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M = {
        'SkiTopsheet': mat('SkiTopsheet', (0.010, 0.015, 0.030), 0.22, 0.15),
        'SkiAccent': mat('SkiAccent', (1.0, 0.10, 0.035), 0.25, 0.15),
        'SkiBase': mat('SkiBase', (0.003, 0.004, 0.006), 0.25, 0.05),
        'SkiEdge': mat('SkiEdge', (0.70, 0.76, 0.85), 0.16, 0.95),
        'BindDark': mat('BindDark', (0.007, 0.009, 0.014), 0.42, 0.35),
        'BindMetal': mat('BindMetal', (0.52, 0.60, 0.70), 0.22, 0.9),
    }
    ski_body(M)
    board_bindings(M) if name == 'board' else bindings(M)
    os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'ski_%s.glb' % name), export_format='GLB', export_yup=True,
                              export_materials='EXPORT', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'ski_%s.blend' % name))
    print('INFO ski %-5s %s : patin %.0f mm, spatule %.0f mm, talon %.0f mm, longueur %.2f m'
          % (name, S['label'], half_width(0) * 2000, max(half_width(i / 100) for i in range(40, 80)) * 2000, max(half_width(-i / 100) for i in range(40, 80)) * 2000, TIP - TAIL))


def main():
    for name in SHAPES:
        build(name)


main()
