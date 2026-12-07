"""STOMPED V9 : petite boîte à outils Blender (modélisation par primitives, un maillage par matériau).

Repère de tous les modèles : X = droite, Y = devant (sens de la descente), Z = haut, origine au sol au centre.
Une fois exporté en glTF (axe Y vers le haut), Y devant devient -Z dans le jeu : le skieur descend vers -Z.
"""
import bpy, bmesh, math
from mathutils import Vector, Matrix


def lin(hexa):
    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c(int(hexa[1:3], 16)), c(int(hexa[3:5], 16)), c(int(hexa[5:7], 16)), 1.0)


def srgb(hexa):
    return (int(hexa[1:3], 16) / 255.0, int(hexa[3:5], 16) / 255.0, int(hexa[5:7], 16) / 255.0, 1.0)


def make_material(name, hexa, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, alpha=None, vertex_colors=False):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    if vertex_colors:
        att = nt.nodes.new('ShaderNodeVertexColor')
        att.layer_name = 'Col'
        nt.links.new(att.outputs['Color'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = lin(hexa)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = lin(emit)
        b.inputs['Emission Strength'].default_value = emit_strength
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        m.blend_method = 'BLEND'
    m.diffuse_color = srgb(hexa)
    return m


class Kit:
    """Accumule des primitives dans un bmesh par matériau, puis crée un objet par matériau sous un Empty."""

    def __init__(self):
        self.bms = {}
        self.mats = {}

    def mat(self, name, hexa='#888888', rough=0.5, metal=0.0, **kw):
        self.mats[name] = make_material(name, hexa, rough, metal, **kw)
        return name

    def _bm(self, name):
        bm = self.bms.get(name)
        if bm is None:
            bm = bmesh.new()
            self.bms[name] = bm
        return bm

    @staticmethod
    def _xf(loc, rot, scale=(1, 1, 1)):
        m = Matrix.Translation(Vector(loc))
        if rot != (0, 0, 0):
            m = m @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
        return m

    def box(self, mat, c, s, rot=(0, 0, 0), bevel=0.0, taper=None):
        """Boîte centrée en c, de taille s = (x, y, z). taper = (fx, fy) : la face haute est réduite."""
        return self.prim(mat, 'box', c, s, rot=rot, bevel=bevel, taper=taper)

    def prim(self, mat, kind, c, s, rot=(0, 0, 0), bevel=0.0, seg=16, r2=None, taper=None):
        """kind : 'box' | 'cyl' (axe Z, rayon s[0], hauteur s[2]) | 'sph' (ellipsoïde de demi-axes s) | 'cone'."""
        bm = self._bm(mat)
        before = set(bm.verts)
        if kind == 'box':
            bmesh.ops.create_cube(bm, size=1.0)
            new = [v for v in bm.verts if v not in before]
            for v in new:
                if taper and v.co.z > 0:
                    v.co.x *= taper[0]
                    v.co.y *= taper[1]
                v.co.x *= s[0]; v.co.y *= s[1]; v.co.z *= s[2]
        elif kind in ('cyl', 'cone'):
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                                  radius1=s[0], radius2=(r2 if r2 is not None else (s[0] if kind == 'cyl' else 0.0)), depth=s[2])
            new = [v for v in bm.verts if v not in before]
            if len(s) > 1 and s[1] != s[0] and kind == 'cyl':
                for v in new:
                    v.co.y *= s[1] / s[0]
        else:
            bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=1.0)
            new = [v for v in bm.verts if v not in before]
            for v in new:
                v.co.x *= s[0]; v.co.y *= s[1]; v.co.z *= s[2]
        if bevel > 0 and kind == 'box':
            edges = list({e for v in new for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=min(bevel, min(s) * 0.45), segments=2, affect='EDGES')
            new = [v for v in bm.verts if v not in before]
        m = self._xf(c, rot)
        bmesh.ops.transform(bm, matrix=m, verts=new)
        return new

    def cylx(self, mat, c, r, length, seg=18, r2=None):
        """Cylindre dont l'axe est X (roues, tambours)."""
        return self.prim(mat, 'cyl', c, (r, r, length), rot=(0, math.pi / 2, 0), seg=seg, r2=r2)

    def cyly(self, mat, c, r, length, seg=18, r2=None):
        return self.prim(mat, 'cyl', c, (r, r, length), rot=(-math.pi / 2, 0, 0), seg=seg, r2=r2)

    def beam(self, mat, a, b, w, d=None, seg=10, kind='box', bevel=0.0):
        """Barre entre deux points a et b (section w x d pour une boîte, rayon w pour un cylindre)."""
        a, b = Vector(a), Vector(b)
        v = b - a
        L = v.length
        mid = (a + b) * 0.5
        q = Vector((0, 0, 1)).rotation_difference(v.normalized())
        e = q.to_euler()
        if kind == 'cyl':
            return self.prim(mat, 'cyl', mid, (w, w, L), rot=(e.x, e.y, e.z), seg=seg)
        # boîte : on aligne Z avec la barre
        return self.prim(mat, 'box', mid, (w, d if d else w, L), rot=(e.x, e.y, e.z), bevel=bevel)

    def quad_strip(self, mat, rows, close=False, smooth=True):
        """rows : liste de listes de Vector (même longueur) ; relie ligne i à ligne i+1."""
        bm = self._bm(mat)
        vs = [[bm.verts.new(p) for p in row] for row in rows]
        n = len(rows)
        for i in range(n if close else n - 1):
            a, b = vs[i], vs[(i + 1) % n]
            for k in range(len(a) - 1):
                try:
                    f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
                    f.smooth = smooth
                except ValueError:
                    pass
        return vs

    def build(self, name, collection=None, smooth_angle=38.0):
        """Crée un Empty `name` avec un objet par matériau en enfant. Renvoie l'Empty."""
        col = collection or bpy.context.collection
        root = bpy.data.objects.new(name, None)
        col.objects.link(root)
        for mname, bm in self.bms.items():
            bm.normal_update()
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            for f in bm.faces:
                f.smooth = True
            bm.edges.ensure_lookup_table()
            for e in bm.edges:
                if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(smooth_angle):
                    e.smooth = False
            me = bpy.data.meshes.new(name + '_' + mname)
            bm.to_mesh(me)
            bm.free()
            me.materials.append(self.mats[mname])
            ob = bpy.data.objects.new(name + '_' + mname, me)
            ob.parent = root
            col.objects.link(ob)
        self.bms = {}
        return root


def preview(path_png, target, cam_loc, size=(1500, 900), lens=45, ground=True, color='MATERIAL'):
    """Rendu Workbench rapide pour contrôler un modèle."""
    sc = bpy.context.scene
    if getattr(preview, '_done', False):
        co = sc.camera
        co.data.lens = lens
        co.location = cam_loc
        co.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = path_png
        bpy.ops.render.render(write_still=True)
        return
    preview._done = True
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = color
    sc.display.shading.show_cavity = True
    sc.display.shading.cavity_type = 'BOTH'
    sc.world = bpy.data.worlds.new('w')
    sc.world.color = (0.55, 0.62, 0.74)
    if ground:
        g = bpy.data.objects.new('g', bpy.data.meshes.new('g'))
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=60)
        bm.to_mesh(g.data)
        bm.free()
        g.location = (0, 0, -0.02)
        sc.collection.objects.link(g)
        gm = bpy.data.materials.new('snowpv')
        gm.diffuse_color = (0.9, 0.93, 1.0, 1)
        g.data.materials.append(gm)
    cam = bpy.data.cameras.new('c')
    cam.lens = lens
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = size
    co.location = cam_loc
    co.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = path_png
    bpy.ops.render.render(write_still=True)
