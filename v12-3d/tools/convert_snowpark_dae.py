"""STOMPED V12 · étape 2 : conversion de snowpark/model.dae (SketchUp, Collada) -> .glb binaire Draco, puis extraction des MODULES (rails + kickers).

  blender --background --factory-startup --python convert_snowpark_dae.py [-- dossier_apercus]

Blender 5.3 n'a plus d'import Collada : ce script lit le .dae lui-même (géométries, matériaux, textures, instances de nœuds, matrices en pouces)
et reconstruit la scène dans Blender (Z haut, mètres), puis exporte :
  ../assets_v10/snowpark_full.glb          scène complète (terrain, arbres, décor, modules) en Draco
  ../assets_v10/snowpark_modules.glb       uniquement les modules (rails/boxes, kickers), recentrés, axe Y = sens de la descente, Z haut, sol à z = 0
  ../assets_v10/snowpark_modules_meta.json dimensions de chaque module (largeur x, longueur y, hauteur z)
"""
import bpy, json, math, os, sys
import xml.etree.ElementTree as ET
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import blh

OUT = os.path.join(HERE, '..', 'assets_v10')
DAE = os.path.abspath(os.path.join(HERE, '..', '..', 'snowpark', 'model.dae'))
DAE_DIR = os.path.dirname(DAE)
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
S = 0.0254                                       # pouces -> mètres
NS = '{http://www.collada.org/2005/11/COLLADASchema}'
q = lambda t: NS + t

root = ET.parse(DAE).getroot()
images = {im.get('id'): im.find(q('init_from')).text for im in root.iter(q('image'))}


def parse_effect(ef):
    prof = ef.find(q('profile_COMMON'))
    surf, samp = {}, {}
    for npm in prof.findall(q('newparam')):
        s = npm.find(q('surface'))
        if s is not None:
            surf[npm.get('sid')] = s.find(q('init_from')).text
        sm = npm.find(q('sampler2D'))
        if sm is not None:
            samp[npm.get('sid')] = sm.find(q('source')).text
    d = None
    tech = prof.find(q('technique'))
    for shader in list(tech):
        d = shader.find(q('diffuse'))
        if d is not None:
            break
    if d is None:
        return ('color', (0.8, 0.8, 0.8, 1.0))
    c = d.find(q('color'))
    if c is not None:
        v = [float(x) for x in c.text.split()]
        return ('color', tuple(v[:3] + [1.0]))
    t = d.find(q('texture'))
    if t is not None:
        img = surf.get(samp.get(t.get('texture'), ''), None)
        if img in images:
            return ('tex', images[img])
    return ('color', (0.8, 0.8, 0.8, 1.0))


effects = {ef.get('id'): parse_effect(ef) for ef in root.iter(q('effect'))}
dae_mats = {}
for m in root.iter(q('material')):
    ie = m.find(q('instance_effect'))
    dae_mats[m.get('id')] = (m.get('name') or m.get('id'), effects.get(ie.get('url')[1:], ('color', (0.8, 0.8, 0.8, 1.0))))

_bmat = {}


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def get_material(mid):
    if mid in _bmat:
        return _bmat[mid]
    name, (kind, val) = dae_mats.get(mid, ('default', ('color', (0.8, 0.8, 0.8, 1.0))))
    m = bpy.data.materials.new('dae_' + name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.62
    if kind == 'tex':
        path = os.path.join(DAE_DIR, val.replace('/', os.sep))
        if os.path.exists(path):
            img = bpy.data.images.load(path)
            tn = m.node_tree.nodes.new('ShaderNodeTexImage')
            tn.image = img
            m.node_tree.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
        else:
            bsdf.inputs['Base Color'].default_value = (0.8, 0.8, 0.9, 1.0)
    else:
        bsdf.inputs['Base Color'].default_value = (lin(val[0]), lin(val[1]), lin(val[2]), 1.0)
    m.diffuse_color = (0.8, 0.8, 0.8, 1.0)
    _bmat[mid] = m
    return m


geoms = {g.get('id'): g for g in root.iter(q('geometry'))}
_mesh_cache = {}


def build_mesh(gid, symmap):
    key = (gid, tuple(sorted(symmap.items())))
    if key in _mesh_cache:
        return _mesh_cache[key]
    mesh = geoms[gid].find(q('mesh'))
    if mesh is None:
        _mesh_cache[key] = None
        return None
    sources = {}
    for s in mesh.findall(q('source')):
        fa = s.find(q('float_array'))
        if fa is not None and fa.text:
            sources[s.get('id')] = [float(x) for x in fa.text.split()]
    vtx = mesh.find(q('vertices'))
    pos_id = [i.get('source')[1:] for i in vtx.findall(q('input')) if i.get('semantic') == 'POSITION'][0]
    pos = sources[pos_id]
    verts = [(pos[i] * S, pos[i + 1] * S, pos[i + 2] * S) for i in range(0, len(pos), 3)]
    faces, uvs, midx, slots = [], [], [], []
    for tri in mesh.findall(q('triangles')):
        count = int(tri.get('count', 0))
        if count == 0:
            continue
        ins = tri.findall(q('input'))
        stride = max(int(i.get('offset')) for i in ins) + 1
        voff = [int(i.get('offset')) for i in ins if i.get('semantic') == 'VERTEX'][0]
        tin = [i for i in ins if i.get('semantic') == 'TEXCOORD']
        toff = int(tin[0].get('offset')) if tin else None
        tsrc = sources.get(tin[0].get('source')[1:]) if tin else None
        p = [int(x) for x in tri.find(q('p')).text.split()]
        mid = symmap.get(tri.get('material'), None)
        if mid not in slots:
            slots.append(mid)
        si = slots.index(mid)
        for t in range(count):
            c = [p[(t * 3 + k) * stride + voff] for k in range(3)]
            if len({c[0], c[1], c[2]}) < 3:
                continue
            faces.append(c)
            midx.append(si)
            for k in range(3):
                if tsrc is not None:
                    ti = p[(t * 3 + k) * stride + toff]
                    uvs.extend((tsrc[ti * 2] * S if False else tsrc[ti * 2], tsrc[ti * 2 + 1]))
                else:
                    uvs.extend((0.0, 0.0))
    if not faces:
        _mesh_cache[key] = None
        return None
    me = bpy.data.meshes.new('m_' + gid)
    me.from_pydata(verts, [], faces)
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    uvl.data.foreach_set('uv', uvs)
    me.polygons.foreach_set('material_index', midx)
    for mid in slots:
        me.materials.append(get_material(mid) if mid else get_material('__none__'))
    _mesh_cache[key] = me
    return me


def local_matrix(node):
    m = node.find(q('matrix'))
    if m is None:
        return Matrix.Identity(4)
    v = [float(x) for x in m.text.split()]
    M = Matrix([v[0:4], v[4:8], v[8:12], v[12:16]])
    M[0][3] *= S
    M[1][3] *= S
    M[2][3] *= S
    return M


lib_nodes = {n.get('id'): n for n in root.iter(q('node')) if n.get('id')}
scene_root = root.find('.//' + q('visual_scene')).find(q('node'))   # nœud « SketchUp »
TOP = []     # objets directs sous le nœud racine (modules possibles)
N_OBJ = [0]


def add_geom(ig, M, top):
    gid = ig.get('url')[1:]
    sym = {}
    for im in ig.iter(q('instance_material')):
        sym[im.get('symbol')] = im.get('target')[1:]
    me = build_mesh(gid, sym)
    if me is None:
        return
    ob = bpy.data.objects.new('dae_%s_%d' % (gid, N_OBJ[0]), me)
    N_OBJ[0] += 1
    bpy.context.collection.objects.link(ob)
    ob.matrix_world = M
    if top:
        TOP.append(ob)


TREES = []   # sapins SketchUp (~1 000 instances de 2 prototypes) : exportés en transformations, pas en maillages dupliqués
import time
T0 = time.time()


def log(*a):
    print('[%6.1fs]' % (time.time() - T0), *a, flush=True)


def walk(node, parentM, top):
    M = parentM @ local_matrix(node)
    for ig in node.findall(q('instance_geometry')):
        add_geom(ig, M, top)
    for inode in node.findall(q('instance_node')):
        ln = lib_nodes.get(inode.get('url')[1:])
        if ln is not None:
            if (ln.get('name') or '').startswith('Evergreen_tree'):
                t = M.translation
                TREES.append([round(t.x, 3), round(t.y, 3), round(t.z, 3), round(M.to_scale().x, 3), round(M.to_euler('XYZ').z, 4)])
                continue
            walk(ln, M, False)
    for ch in node.findall(q('node')):
        walk(ch, M, False)


def tri_count(objs):
    return sum(len(o.data.polygons) for o in objs)


def export_draco(path, objs=None):
    bpy.ops.object.select_all(action='DESELECT')
    if objs is not None:
        for o in objs:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=objs is not None, export_yup=True, export_apply=False,
        export_materials='EXPORT', export_image_format='AUTO',
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)


def wbox(ob):
    pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    return (Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
            Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))))


def cluster(objs, tol):
    n = len(objs)
    bb = [wbox(o) for o in objs]
    par = list(range(n))

    def find(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x
    for i in range(n):
        for j in range(i + 1, n):
            if all(bb[i][0][k] - tol <= bb[j][1][k] and bb[i][1][k] + tol >= bb[j][0][k] for k in range(3)):
                par[find(i)] = find(j)
    out = {}
    for i in range(n):
        out.setdefault(find(i), []).append(objs[i])
    return list(out.values())


def mats_of(ob):
    return {m.name[4:] for m in ob.data.materials if m}


def main():
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    walk(scene_root, Matrix.Identity(4), True)
    all_objs = list(bpy.data.objects)
    log('scène reconstruite, %d sapins mis de côté' % len(TREES))
    print('DAE : %d objets, %d maillages uniques, %d triangles (instances comprises)' % (len(all_objs), len(bpy.data.meshes), tri_count(all_objs)))

    # 1) conversion complète
    full = os.path.join(OUT, 'snowpark_full.glb')
    export_draco(full)
    log('snowpark_full.glb : %d Ko' % (os.path.getsize(full) // 1024))
    with open(os.path.join(OUT, 'snowpark_trees.json'), 'w', encoding='utf-8') as f:
        json.dump(TREES, f)

    # 2) modules : parties directes sous le nœud racine, hors terrain / sol
    parts = []
    for ob in TOP:
        lo, hi = wbox(ob)
        sz = hi - lo
        if max(sz.x, sz.y) > 40 or (sz.x < 0.12 and sz.y < 3.0) or len(ob.data.polygons) == 0:
            continue
        parts.append(ob)
    blue_metal = {'_0135_DarkGray', 'Color_000', 'material_5_0'}
    jib_parts = [o for o in parts if mats_of(o) & blue_metal and max(wbox(o)[1].x - wbox(o)[0].x, wbox(o)[1].y - wbox(o)[0].y) < 25]
    kick_parts = [o for o in parts if 'material_7' in mats_of(o)]

    modules = []     # (kind, [objs])
    for grp in cluster(jib_parts, 0.20):
        lo = Vector((min(wbox(o)[0].x for o in grp), min(wbox(o)[0].y for o in grp), min(wbox(o)[0].z for o in grp)))
        hi = Vector((max(wbox(o)[1].x for o in grp), max(wbox(o)[1].y for o in grp), max(wbox(o)[1].z for o in grp)))
        sz = hi - lo
        L, Wd = max(sz.x, sz.y), min(sz.x, sz.y)
        if 2.4 <= L <= 12.0 and Wd >= 0.12 and sz.z <= 1.8 and any('_0135_DarkGray' in mats_of(o) for o in grp):
            modules.append(('rail', grp))
    for grp in cluster(kick_parts, 1.5):
        lo = Vector((min(wbox(o)[0].x for o in grp), min(wbox(o)[0].y for o in grp), min(wbox(o)[0].z for o in grp)))
        hi = Vector((max(wbox(o)[1].x for o in grp), max(wbox(o)[1].y for o in grp), max(wbox(o)[1].z for o in grp)))
        sz = hi - lo
        L, Wd = max(sz.x, sz.y), min(sz.x, sz.y)
        if 4.0 <= L <= 32.0 and Wd >= 3.0 and 1.0 <= sz.z <= 6.6:
            modules.append(('kick', grp))
    modules.sort(key=lambda m: (m[0], -wbox(m[1][0])[0].x))
    print('Modules retenus : %d rails/boxes, %d kickers' % (sum(1 for m in modules if m[0] == 'rail'), sum(1 for m in modules if m[0] == 'kick')))

    # 3) recentrage / orientation : axe Y = sens de la descente, sol à z = 0
    keep = set()
    meta = []
    counters = {'rail': 0, 'kick': 0}
    for kind, grp in modules:
        lo = Vector((min(wbox(o)[0].x for o in grp), min(wbox(o)[0].y for o in grp), min(wbox(o)[0].z for o in grp)))
        hi = Vector((max(wbox(o)[1].x for o in grp), max(wbox(o)[1].y for o in grp), max(wbox(o)[1].z for o in grp)))
        sz = hi - lo
        pts = [o.matrix_world @ v.co for o in grp for v in o.data.vertices]
        along_x = sz.x >= sz.y
        # sens : le plus haut en premier pour un rail (départ haut) ; le point culminant dans la 1re moitié pour un kicker
        def t_of(p):
            return ((p.x - lo.x) / max(sz.x, 1e-6)) if along_x else ((p.y - lo.y) / max(sz.y, 1e-6))
        if kind == 'rail':
            a = [p.z for p in pts if t_of(p) < 0.5]
            b = [p.z for p in pts if t_of(p) >= 0.5]
            fwd = (sum(a) / max(1, len(a))) >= (sum(b) / max(1, len(b)))
        else:
            zmax = max(p.z for p in pts)
            top = [t_of(p) for p in pts if p.z >= zmax - 0.08 * sz.z]
            fwd = (sum(top) / len(top)) <= 0.5
        theta = (math.pi / 2 if along_x else 0.0) + (0.0 if fwd else math.pi)
        c = (lo + hi) * 0.5
        M = Matrix.Rotation(theta, 4, 'Z') @ Matrix.Translation(Vector((-c.x, -c.y, -lo.z)))
        name = 'mod_%s_%02d' % (kind, counters[kind])
        counters[kind] += 1
        emp = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(emp)
        for o in grp:
            o.matrix_world = M @ o.matrix_world
            o.parent = emp
            keep.add(o)
        keep.add(emp)
        if along_x:
            w_, l_ = sz.y, sz.x
        else:
            w_, l_ = sz.x, sz.y
        meta.append(dict(id=name, kind=kind, width=round(w_, 3), length=round(l_, 3), height=round(sz.z, 3), tris=tri_count(grp)))

    # 4) on ne garde que les modules, puis export Draco
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    mods_path = os.path.join(OUT, 'snowpark_modules.glb')
    export_draco(mods_path, [o for o in bpy.data.objects])
    with open(os.path.join(OUT, 'snowpark_modules_meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print('snowpark_modules.glb : %d Ko, %d modules' % (os.path.getsize(mods_path) // 1024, len(meta)))
    for m in meta:
        print('  %s  %5.2f x %5.2f x %5.2f m  %d tris' % (m['id'], m['width'], m['length'], m['height'], m['tris']))

    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        for kind in ('rail', 'kick'):
            x = 0.0
            for m in meta:
                if m['kind'] != kind:
                    continue
                e = bpy.data.objects[m['id']]
                e.location = (x + m['width'] / 2, 0.0, 0.0)
                x += m['width'] + 1.5
            tx = x * 0.5
            blh.preview(os.path.join(PREVIEW, 'modules_%s.png' % kind), (tx, 3.0, 1.0), (tx, -(x * 0.55 + 8), x * 0.35 + 5),
                        size=(1500, 800), lens=34, ground=True, color='MATERIAL')


main()
