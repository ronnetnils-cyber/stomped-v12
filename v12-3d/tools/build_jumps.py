"""STOMPED V8 : sauts du snowpark.

  blender --background --factory-startup --python build_jumps.py

Deux familles de modules, toutes deux calculées pour retomber au milieu de la réception :
  - kick_*  : kicker puis table (modules de la v7 conservés pour la variété) ;
  - table_* : gros kicker POSÉ SUR la table (step-up) : on décolle d'un kick bas, on survole la poche
              et la face d'une table PLUS HAUTE que le kick, puis on retombe sur une vraie réception
              en pente derrière la table.

Sorties (dossier ../assets_v10) : jumps_pack.glb, jumps_meta.json (même grille de hauteurs que pour la physique).
"""
import bpy, bmesh, json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)

G_AIR = 9.81
AIR_DRAG = 0.0018          # identique à airStep() dans le jeu
RAMP_POW = 2.2             # courbure progressive de l'appel
GAP_LEN = 1.2              # face arrière derrière la lèvre (kick simple)
ROLL_B = 0.22                # V10 : bas de la réception : 22 % de la longueur (raccord concave long et doux)
# V11 · 2.2 : KNUCKLE NET. Avant, le haut de la réception s'arrondissait sur 22 % de sa longueur (3 à 10 m de « boule » molle).
# Maintenant la cassure (le knuckle) est une courbe courte de rayon réel ; la pente de réception démarre juste derrière.
KNUCKLE_LEN = {1: 1.3, 2: 1.7, 3: 2.1, 4: 2.8}
BACK_FACE = 1.1            # face arrière du kick sur table
FACE_SLOPE = 1.55          # pente de la face de la table (≈ 57°)

# kick_* : v7.   table_* : step-up (alpha = liste d'angles de décollage essayés)
SPECS = [
    dict(id='kick_s',  tag='S',  size=1, kind='kick', v=13.5, alpha=[11.0], H=1.9, K=2.1, hw=2.6, m0=0.27, popOk=1.0, popPerfect=1.7, lead=34.0),
    dict(id='kick_m',  tag='M',  size=2, kind='kick', v=16.5, alpha=[14.0], H=2.9, K=3.5, hw=3.2, m0=0.27, popOk=1.0, popPerfect=1.7, lead=42.0),
    dict(id='kick_l',  tag='L',  size=3, kind='kick', v=19.5, alpha=[16.0], H=3.9, K=5.2, hw=4.0, m0=0.27, popOk=1.1, popPerfect=1.8, lead=54.0),
    dict(id='kick_xl', tag='XL', size=4, kind='kick', v=23.5, alpha=[17.0], H=5.2, K=7.6, hw=5.2, m0=0.33, popOk=1.2, popPerfect=2.0, lead=82.0),
    dict(id='table_m', Gp0=5.0, Gp1=9.0,  tag='TM',  size=2, kind='table', v=16.5, alpha=[14, 16, 18, 20], H=2.5, K=3.4, Hp=0.15, Ld=14.0,  hw=3.4, m0=0.27, popOk=1.0, popPerfect=1.7, lead=44.0),
    dict(id='table_l', Gp0=11.0, Gp1=13.5,  tag='TL',  size=3, kind='table', v=19.5, alpha=[15, 17, 19, 21], H=3.3, K=4.6, Hp=0.25, Ld=20.0,  hw=4.2, m0=0.27, popOk=1.1, popPerfect=1.8, lead=56.0),
    dict(id='table_xl', Gp0=16.0, Gp1=19.0, tag='TXL', size=4, kind='table', v=23.5, alpha=[16, 18, 20, 22], H=4.8, K=6.6, Hp=0.35, Ld=28.0, hw=5.4, m0=0.33, popOk=1.2, popPerfect=2.0, lead=84.0),
]


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def roll_step(u, ROLL_A):
    u = min(1.0, max(0.0, u))
    peak = 1.0 / (1.0 - (ROLL_A + ROLL_B) / 2)
    if u < ROLL_A:
        return peak * u * u / (2 * ROLL_A)
    if u <= 1 - ROLL_B:
        return peak * (ROLL_A / 2 + (u - ROLL_A))
    r = 1 - u
    return 1 - peak * r * r / (2 * ROLL_B)


def table_marks(sp):
    """Points clés du profil d'un module sur table (distances depuis le début de la rampe)."""
    lip = sp['Lr']
    back = lip + BACK_FACE
    pocket = back + sp['Gp']
    face = pocket + (sp['K'] - sp['Hp']) / FACE_SLOPE
    deck = face + sp['Ld']
    return dict(lip=lip, back=back, pocket=pocket, face=face, deck=deck)


def centre(sp, s):
    """Profil au centre : hauteur au-dessus de la pente."""
    if s <= 0:
        return 0.0
    if s <= sp['Lr']:
        return sp['H'] * (s / sp['Lr']) ** RAMP_POW
    if sp['kind'] == 'table':
        mk = table_marks(sp)
        if s <= mk['back']:
            return sp['H'] + (sp['Hp'] - sp['H']) * smooth((s - mk['lip']) / BACK_FACE)
        if s <= mk['pocket']:
            return sp['Hp']
        if s <= mk['face']:
            return sp['Hp'] + (sp['K'] - sp['Hp']) * smooth((s - mk['pocket']) / (mk['face'] - mk['pocket']))
        if s <= mk['deck']:
            return sp['K']
        if s <= mk['deck'] + sp['Ll']:
            return sp['K'] * (1 - roll_step((s - mk['deck']) / sp['Ll'], sp['ka']))
        return 0.0
    sk = sp['Lr'] + sp['Lt']
    if s <= sp['Lr'] + GAP_LEN:
        return sp['H'] + (sp['Hg'] - sp['H']) * smooth((s - sp['Lr']) / GAP_LEN)
    if s <= sk:
        a = sp['Lr'] + GAP_LEN
        return sp['Hg'] + (sp['K'] - sp['Hg']) * smooth((s - a) / (sk - a))
    if s <= sk + sp['Ll']:
        return sp['K'] * (1 - roll_step((s - sk) / sp['Ll'], sp['ka']))
    return 0.0


def knuckle_s(sp):
    return table_marks(sp)['deck'] if sp['kind'] == 'table' else sp['Lr'] + sp['Lt']


def fly(sp, pop):
    """Simule le vol (même intégration que le jeu). Retourne (fraction de réception, durée, marge minimale au-dessus de la table)."""
    a = math.radians(sp['alpha_cur'])
    vx, vy = sp['v'] * math.cos(a), sp['v'] * math.sin(a) + pop
    d, y, t, dt = 0.0, sp['H'], 0.0, 1.0 / 60.0
    sk = knuckle_s(sp)
    clear = 99.0
    while t < 8:
        t += dt
        vy -= G_AIR * dt
        dr = 1 - AIR_DRAG * math.hypot(vx, vy) * dt
        vx *= dr
        vy *= dr
        d += vx * dt
        y += vy * dt
        s = sp['Lr'] + d
        ground = -sp['m0'] * d + centre(sp, s)
        if sp['kind'] == 'table' and sp['Lr'] + BACK_FACE < s < sk + 0.5:
            clear = min(clear, y - ground)
        if y <= ground + 0.04 and (t > 0.16 or vy < -0.5):
            return (s - sk) / sp['Ll'], t, clear
    return 9.0, t, clear


def solve(sp):
    sp = dict(sp)
    best = None
    for alpha in sp['alpha']:
        sp['alpha_cur'] = alpha
        sp['lipSlope'] = sp['m0'] + math.tan(math.radians(alpha))
        sp['Lr'] = RAMP_POW * sp['H'] / sp['lipSlope']
        sp['Hg'] = sp['H'] * 0.55
        if sp['kind'] == 'table':
            gps = [g * 0.5 for g in range(4, 61) if sp.get('Gp0', 2.0) <= g * 0.5 <= sp.get('Gp1', 30.0)]      # poche de 2 à 30 m ; V11 : poche minimale (la route des road gaps tient dedans)
        else:
            gps = [t * 0.25 for t in range(20, 177)]   # longueur de table de 5 à 44 m
        for g in gps:
            if sp['kind'] == 'table':
                sp['Gp'] = g
            else:
                sp['Lt'] = g
            ll = 14.0
            while ll <= 48.0:
                sp['Ll'] = ll
                sp['ka'] = min(0.22, KNUCKLE_LEN[sp['size']] / ll)
                peak = sp['m0'] + sp['K'] / ll / (1 - (sp['ka'] + ROLL_B) / 2)
                if 0.44 <= peak <= 0.66:
                    f0, _, c0 = fly(sp, 0.0)
                    f1, t1, c1 = fly(sp, sp['popOk'])
                    f2, _, c2 = fly(sp, sp['popPerfect'])
                    err = (f0 - 0.30) ** 2 + 1.6 * (f1 - 0.50) ** 2 + (f2 - 0.68) ** 2 + 0.02 * (peak - 0.56) ** 2
                    if sp['kind'] == 'table':
                        # on survole toujours la table avec de la marge, même sans pop
                        err += 3.0 * max(0.0, 0.7 - c0) ** 2 + 6.0 * max(0.0, 0.0 - c0) ** 2
                    if best is None or err < best[0]:
                        best = (err, dict(sp), f0, f1, f2, t1, peak, min(c0, c1, c2))
                ll += 0.5
    err, sp, f0, f1, f2, t1, peak, clear = best
    sp.update(f0=f0, f1=f1, f2=f2, airTime=t1, peak=peak, clear=clear)
    sp['alpha'] = sp['alpha_cur']
    if sp['kind'] == 'table':
        sp['sk'] = table_marks(sp)['deck']
    else:
        sp['sk'] = sp['Lr'] + sp['Lt']
    return sp


def widths(sp, s):
    sk = sp['sk']
    hw, hwl = sp['hw'], sp['hw'] + 2.2
    if s <= sp['Lr']:
        return hw + 0.45 * (1 - smooth(s / sp['Lr'])), 1.25
    if s <= sk:
        t = smooth((s - sp['Lr']) / max(1e-3, sk - sp['Lr']))
        return hw + (hwl - hw) * t, 1.25 + (0.85 - 1.25) * t
    return hwl, 0.85


def height(sp, x, s):
    c = centre(sp, s)
    if c <= 0:
        return 0.0
    half, flank = widths(sp, s)
    d = abs(x) - half
    if d <= 0:
        return c
    r = 0.35
    return max(0.0, c - flank * (math.sqrt(d * d + r * r) - r))


def colour(sp, x, s):
    half, _ = widths(sp, s)
    ax = abs(x)
    sk = sp['sk']
    col = (0.955, 0.975, 1.0)
    table = sp['kind'] == 'table'
    back_end = sp['Lr'] + (BACK_FACE if table else GAP_LEN)
    if ax > half + 0.1:
        col = (0.80, 0.87, 0.985)
    elif sp['Lr'] < s <= back_end + 0.2:
        col = (0.72, 0.81, 0.97)
    elif table:
        mk = table_marks(sp)
        if mk['pocket'] - 0.5 < s < mk['face']:
            col = (0.82, 0.88, 0.98)                                  # poche et face de la table : un peu plus sombres
    if sp['Lr'] - 0.30 <= s <= sp['Lr'] and ax <= half:
        col = (0.05, 0.23, 0.80)
    elif sp['Lr'] * 0.45 <= s < sp['Lr'] and half - 0.26 <= ax <= half + 0.05:
        col = (0.10, 0.34, 0.86)
    elif sk - 0.17 <= s <= sk + 0.17 and ax <= half and int((x + 40) / 0.8) % 2 == 0:
        col = (0.90, 0.20, 0.07)
    elif table:
        mk = table_marks(sp)
        if mk['face'] <= s <= mk['deck'] and half - 0.30 <= ax <= half + 0.05 and int(s / 1.2) % 2 == 0:
            col = (0.90, 0.20, 0.07)                                  # bords de la table balisés en orange
        elif mk['face'] - 0.3 <= s <= mk['face'] and ax <= half:
            col = (0.05, 0.23, 0.80)                                  # arête haute de la face
        elif sk + 1.2 <= s <= sk + sp['Ll'] * 0.82 and half - 0.30 <= ax <= half + 0.05 and int(s / 1.4) % 2 == 0:
            col = (0.10, 0.34, 0.86)
    elif sk + 1.2 <= s <= sk + sp['Ll'] * 0.82 and half - 0.30 <= ax <= half + 0.05 and int(s / 1.4) % 2 == 0:
        col = (0.10, 0.34, 0.86)
    return col


def rows_for(sp):
    sk = sp['sk']
    if sp['kind'] == 'table':
        mk = table_marks(sp)
        marks = [-0.6, 0.0, sp['Lr'] - 0.38, sp['Lr'] - 0.30, sp['Lr'], mk['back'], mk['pocket'], mk['face'] - 0.4, mk['face'],
                 sk - 0.22, sk - 0.16, sk, sk + 0.16, sk + 0.22, sk + sp['Ll'], sk + sp['Ll'] + 0.8]
        fine = lambda a: (sp['Lr'] - 0.31 <= a < mk['back'] - 0.01) or (mk['pocket'] - 0.01 <= a < mk['face'])
    else:
        marks = [-0.6, 0.0, sp['Lr'] - 0.38, sp['Lr'] - 0.30, sp['Lr'], sp['Lr'] + GAP_LEN,
                 sk - 0.22, sk - 0.16, sk, sk + 0.16, sk + 0.22, sk + sp['Ll'], sk + sp['Ll'] + 0.8]
        fine = lambda a: sp['Lr'] - 0.31 <= a < sp['Lr'] + GAP_LEN - 0.01
    out = []
    for a, b in zip(marks, marks[1:]):
        step = 0.15 if fine(a) else 0.42
        n = max(1, int(math.ceil((b - a) / step)))
        out += [a + (b - a) * i / n for i in range(n)]
    out.append(marks[-1])
    return out, -out[0]


def build(sp):
    ext = sp['hw'] + 2.2 + sp['K'] / 0.85 + 0.9
    nx = int(math.ceil(2 * ext / 0.36)) + 1
    xs = [-ext + 2 * ext * i / (nx - 1) for i in range(nx)]
    rows, shift = rows_for(sp)
    H = [[height(sp, x, s) for x in xs] for s in rows]

    bm = bmesh.new()
    col_layer = bm.verts.layers.float_color.new('Col')
    uv_layer = bm.loops.layers.uv.new('UVMap')
    cache = {}

    def vert(i, j):
        v = cache.get((i, j))
        if v is None:
            h = H[j][i]
            z = h if h > 0.002 else -0.09
            v = bm.verts.new((xs[i], rows[j] + shift, z))
            c = colour(sp, xs[i], rows[j])
            v[col_layer] = (c[0], c[1], c[2], 1.0)
            cache[(i, j)] = v
        return v

    for j in range(len(rows) - 1):
        for i in range(nx - 1):
            if max(H[j][i], H[j][i + 1], H[j + 1][i], H[j + 1][i + 1]) <= 0.002:
                continue
            f = bm.faces.new((vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1)))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.36, lp.vert.co.y * 0.36)

    bm.normal_update()
    down = sum(1 for f in bm.faces if f.normal.z <= 0)
    bm.edges.ensure_lookup_table()
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(34):
            e.smooth = False

    me = bpy.data.meshes.new(sp['id'] + '_Mesh')
    bm.to_mesh(me)
    n_faces = len(bm.faces)
    bm.free()
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(sp['id'], me)
    bpy.context.collection.objects.link(ob)

    mat = bpy.data.materials.get('ParkSnow')
    if mat is None:
        mat = bpy.data.materials.new('ParkSnow')
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        att = nt.nodes.new('ShaderNodeVertexColor')
        att.layer_name = 'Col'
        nt.links.new(att.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = 0.66
        mat.use_backface_culling = True
    me.materials.append(mat)

    sk = sp['sk']
    meta = dict(
        id=sp['id'], tag=sp['tag'], size=sp['size'], family=sp['kind'],
        xMin=-ext, xMax=ext, nx=nx, sRows=[round(s + shift, 4) for s in rows],
        H=[round(h, 3) for row in H for h in row],
        sStart=shift, sLip=sp['Lr'] + shift, sKnuck=sk + shift, sLandEnd=sk + sp['Ll'] + shift,
        sEnd=rows[-1] + shift,
        hw=sp['hw'], hwLand=sp['hw'] + 2.2, ext=ext, lipH=sp['H'], knuckH=sp['K'],
        lipSlope=sp['lipSlope'], m0=sp['m0'], vLip=sp['v'], lead=sp['lead'],
        popOk=sp['popOk'], popPerfect=sp['popPerfect'],
        design=dict(noPop=round(sp['f0'], 3), pop=round(sp['f1'], 3), perfect=round(sp['f2'], 3),
                    airTime=round(sp['airTime'], 2), landSlopeDeg=round(math.degrees(math.atan(sp['peak'])), 1),
                    rampL=round(sp['Lr'], 2), landL=round(sp['Ll'], 2), alphaDeg=sp['alpha'],
                    clearance=round(sp['clear'], 2) if sp['kind'] == 'table' else None),
    )
    if sp['kind'] == 'table':
        mk = table_marks(sp)
        meta['design'].update(pocketL=round(sp['Gp'], 2), deckL=sp['Ld'], tableH=sp['K'], stepUp=round(sp['K'] - sp['H'], 2))
        meta['sFaceTop'] = mk['face'] + shift
        meta['sPocket'] = mk['pocket'] + shift
    else:
        meta['design']['tableL'] = round(sp['Lt'], 2)
    print('JUMP %-9s faces=%d bas=%d vol=%.2fs recep=%.1fdeg sans_pop=%.2f pop=%.2f parfait=%.2f %s'
          % (sp['id'], n_faces, down, sp['airTime'], meta['design']['landSlopeDeg'], sp['f0'], sp['f1'], sp['f2'],
             ('step-up +%.1f m, marge %.2f m, poche %.1f m' % (sp['K'] - sp['H'], sp['clear'], sp['Gp'])) if sp['kind'] == 'table' else ''))
    return ob, meta


# ---------------------------------------------------------------------------------------------
# V9 : grosses TABLES À RAILS. Une rampe douce monte sur un grand plateau plat (les rails sont posés
# dessus, voir park.js), puis le plateau redescend. Elles s'enchaînent avec de gros kickers.
#   Lin = longueur de la rampe d'entrée, Ld = plateau, Lout = rampe de sortie, H = hauteur du plateau.
DECKS = [
    dict(id='deck_a', tag='TR-M', size=2, H=1.30, Lin=15.0, Ld=34.0, Lout=13.0, hw=7.6, lead=36.0),
    dict(id='deck_b', tag='TR-L', size=3, H=1.70, Lin=17.0, Ld=44.0, Lout=15.0, hw=10.2, lead=38.0),
    dict(id='deck_c', tag='TR-XL', size=4, H=2.10, Lin=19.0, Ld=50.0, Lout=17.0, hw=11.6, lead=40.0),
]
DECK_FLANK = 1.15


def deck_centre(sp, s):
    a, b, c = sp['Lin'], sp['Lin'] + sp['Ld'], sp['Lin'] + sp['Ld'] + sp['Lout']
    if s <= 0 or s >= c:
        return 0.0
    if s < a:
        return sp['H'] * smooth(s / a)
    if s <= b:
        return sp['H']
    return sp['H'] * (1 - smooth((s - b) / sp['Lout']))


def deck_height(sp, x, s):
    c = deck_centre(sp, s)
    if c <= 0:
        return 0.0
    half = sp['hw'] + 0.5 * (1 - smooth(s / sp['Lin'])) if s < sp['Lin'] else sp['hw']
    d = abs(x) - half
    if d <= 0:
        return c
    r = 0.35
    return max(0.0, c - DECK_FLANK * (math.sqrt(d * d + r * r) - r))


def deck_colour(sp, x, s):
    ax = abs(x)
    a, b = sp['Lin'], sp['Lin'] + sp['Ld']
    half = sp['hw']
    col = (0.955, 0.975, 1.0)
    if ax > half + 0.1:
        col = (0.64, 0.75, 0.95)                                   # flancs : bleutés pour bien lire le volume
    elif a - 0.35 <= s <= a + 0.05:
        col = (0.05, 0.23, 0.80)                                   # arête d'entrée du plateau
    elif a < s < b and half - 0.40 <= ax <= half + 0.05:
        col = (0.90, 0.20, 0.07) if int(s / 1.3) % 2 == 0 else (0.10, 0.34, 0.86)   # bords du plateau balisés orange / bleu
    elif b <= s <= b + 0.35 and ax <= half:
        col = (0.90, 0.20, 0.07)
    elif 0.2 * a <= s < a and half - 0.30 <= ax <= half + 0.4 and int(s / 1.4) % 2 == 0:
        col = (0.10, 0.34, 0.86)
    return col


def build_deck(sp):
    ext = sp['hw'] + 0.6 + sp['H'] / DECK_FLANK + 1.0
    nx = int(math.ceil(2 * ext / 0.36)) + 1
    xs = [-ext + 2 * ext * i / (nx - 1) for i in range(nx)]
    total = sp['Lin'] + sp['Ld'] + sp['Lout']
    marks = [-0.6, 0.0, sp['Lin'] - 0.4, sp['Lin'], sp['Lin'] + sp['Ld'] - 0.4, sp['Lin'] + sp['Ld'], total, total + 0.8]
    rows = []
    for a, b in zip(marks, marks[1:]):
        n = max(1, int(math.ceil((b - a) / 0.5)))
        rows += [a + (b - a) * i / n for i in range(n)]
    rows.append(marks[-1])
    shift = 0.6
    H = [[deck_height(sp, x, s) for x in xs] for s in rows]
    bm = bmesh.new()
    col_layer = bm.verts.layers.float_color.new('Col')
    uv_layer = bm.loops.layers.uv.new('UVMap')
    cache = {}

    def vert(i, j):
        v = cache.get((i, j))
        if v is None:
            h = H[j][i]
            v = bm.verts.new((xs[i], rows[j] + shift, h if h > 0.002 else -0.09))
            c = deck_colour(sp, xs[i], rows[j])
            v[col_layer] = (c[0], c[1], c[2], 1.0)
            cache[(i, j)] = v
        return v

    for j in range(len(rows) - 1):
        for i in range(nx - 1):
            if max(H[j][i], H[j][i + 1], H[j + 1][i], H[j + 1][i + 1]) <= 0.002:
                continue
            f = bm.faces.new((vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1)))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.36, lp.vert.co.y * 0.36)
    bm.normal_update()
    bm.edges.ensure_lookup_table()
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(34):
            e.smooth = False
    me = bpy.data.meshes.new(sp['id'] + '_Mesh')
    bm.to_mesh(me)
    n_faces = len(bm.faces)
    bm.free()
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(sp['id'], me)
    bpy.context.collection.objects.link(ob)
    mat = bpy.data.materials.get('ParkSnow')
    if mat is None:
        mat = bpy.data.materials.new('ParkSnow')
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        att = nt.nodes.new('ShaderNodeVertexColor')
        att.layer_name = 'Col'
        nt.links.new(att.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = 0.66
        mat.use_backface_culling = True
    me.materials.append(mat)
    meta = dict(
        id=sp['id'], tag=sp['tag'], size=sp['size'], family='deck',
        xMin=-ext, xMax=ext, nx=nx, sRows=[round(s + shift, 4) for s in rows],
        H=[round(h, 3) for row in H for h in row],
        sStart=shift, sLip=sp['Lin'] + shift, sKnuck=sp['Lin'] + sp['Ld'] + shift, sLandEnd=total + shift, sEnd=rows[-1] + shift,
        hw=sp['hw'], hwLand=sp['hw'], ext=ext, lipH=sp['H'], knuckH=sp['H'], lipSlope=0.0, m0=0.0, vLip=0.0, lead=sp['lead'],
        popOk=0.0, popPerfect=0.0,
        deck=dict(h=sp['H'], s0=sp['Lin'] + shift, s1=sp['Lin'] + sp['Ld'] + shift, hw=sp['hw']),
        design=dict(deckL=sp['Ld'], deckH=sp['H'], rampIn=sp['Lin'], rampOut=sp['Lout']),
    )
    print('DECK %-7s faces=%d plateau %.0f m x %.1f m, h=%.2f m' % (sp['id'], n_faces, sp['Ld'], 2 * sp['hw'], sp['H']))
    return ob, meta


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    metas, objs = {}, []
    for spec in SPECS:
        ob, meta = build(solve(spec))
        metas[meta['id']] = meta
        objs.append(ob)
    for spec in DECKS:
        ob, meta = build_deck(spec)
        metas[meta['id']] = meta
        objs.append(ob)
    with open(os.path.join(OUT, 'jumps_meta.json'), 'w', encoding='utf-8') as fh:
        json.dump(metas, fh, separators=(',', ':'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'jumps_pack.glb'), export_format='GLB',
                              export_yup=True, export_normals=True, export_texcoords=True, export_materials='EXPORT')
    x = 0.0
    for ob in objs:
        ext = metas[ob.name]['ext']
        ob.location.x = x + ext
        x += 2 * ext + 6
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'jumps_pack.blend'))


main()
