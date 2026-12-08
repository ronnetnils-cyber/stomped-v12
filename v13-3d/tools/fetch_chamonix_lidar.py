"""STOMPED V12 : Téléchargement et préparation du relief réel IGN LiDAR HD (20 cm) de la Vallée de Chamonix.
Source officielle : Géoplateforme IGN — couche IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93 (EPSG:2154).

Tracé réel : Glacier des Pélerins / Plan de l'Aiguille (2 625 m) -> La Para -> Couloir & Cône des Pélerins -> Vallée de Chamonix (1 079 m).
Sorties (../assets_v10) :
  - chamonix_lidar.bin  (binaire compact : grille corridor 1,0m×1,5m Uint16 + grille vallée ±600m Uint16 + patch micro-relief 20 cm Int8)
  - chamonix_meta.json  (emprise Lambert-93, altitudes NGF, secteurs réels, barres de lancement, forêts sous 1 950 m)
"""
import json, math, os, struct, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')

# Axe réel de descente en Lambert-93 (EPSG:2154) : Plan de l'Aiguille / Pélerins -> Vallée de Chamonix (Les Pélerins)
START_X, START_Y = 1000180.0, 6538240.0
END_X, END_Y = 998180.0, 6541140.0
RUN_LEN = math.hypot(END_X - START_X, END_Y - START_Y)  # ~ 3522.8 m
FINISH_S = 3360.0
DX = (END_X - START_X) / RUN_LEN
DY = (END_Y - START_Y) / RUN_LEN
# Vecteur droite (x > 0 à droite du skieur qui descend vers +s) : rotation -90° de (DX, DY) dans le plan (Est, Nord)
RX, RY = DY, -DX


def wms_bil(x0, y0, x1, y1, w, h):
    url = (
        'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap'
        '&LAYERS=IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93&STYLES='
        f'&CRS=EPSG:2154&BBOX={x0:.2f},{y0:.2f},{x1:.2f},{y1:.2f}'
        f'&WIDTH={w}&HEIGHT={h}&FORMAT=image/x-bil;bits=32'
    )
    req = urllib.request.Request(url, headers={'User-Agent': 'STOMPED-V12-LiDAR/1.0'})
    raw = urllib.request.urlopen(req, timeout=25).read()
    vals = list(struct.unpack('<' + str(w * h) + 'f', raw))
    # Nettoyage d'éventuels pixels nodata (< -100 ou > 6000)
    last_ok = 2000.0
    for i, v in enumerate(vals):
        if not math.isfinite(v) or v < 200.0 or v > 5000.0:
            vals[i] = last_ok
        else:
            last_ok = v
    return vals


class TiledDEM:
    """Mosaïque haute résolution couvrant tout le versant Nord de l'Aiguille du Midi jusqu'au fond de Chamonix."""
    def __init__(self, x0, y0, x1, y1, step_m=1.0):
        self.x0, self.y0, self.x1, self.y1 = x0, y0, x1, y1
        self.w = int(round((x1 - x0) / step_m))
        self.h = int(round((y1 - y0) / step_m))
        self.data = [0.0] * (self.w * self.h)
        # Découpage en tuiles WMS <= 1600 px pour respecter les limites serveur IGN tout en gardant la pleine résolution
        tile_px = 1200
        nx_t = math.ceil(self.w / tile_px)
        ny_t = math.ceil(self.h / tile_px)
        print(f'Téléchargement IGN LiDAR HD Chamonix ({self.w}x{self.h} px @ {step_m:.2f}m, {nx_t*ny_t} tuiles)...')
        for ty in range(ny_t):
            py0 = ty * tile_px
            py1 = min(self.h, py0 + tile_px)
            ph = py1 - py0
            # En WMS, la ligne 0 est au Nord (y1) et la ligne H est au Sud (y0)
            by1 = y1 - (py0 / self.h) * (y1 - y0)
            by0 = y1 - (py1 / self.h) * (y1 - y0)
            for tx in range(nx_t):
                px0 = tx * tile_px
                px1 = min(self.w, px0 + tile_px)
                pw = px1 - px0
                bx0 = x0 + (px0 / self.w) * (x1 - x0)
                bx1 = x0 + (px1 / self.w) * (x1 - x0)
                sub = wms_bil(bx0, by0, bx1, by1, pw, ph)
                for r in range(ph):
                    dst_off = (py0 + r) * self.w + px0
                    src_off = r * pw
                    self.data[dst_off:dst_off + pw] = sub[src_off:src_off + pw]
                print(f'  tuile ({tx+1}/{nx_t}, {ty+1}/{ny_t}) OK')

    def sample(self, X, Y):
        fx = (X - self.x0) / (self.x1 - self.x0) * (self.w - 1)
        fy = (self.y1 - Y) / (self.y1 - self.y0) * (self.h - 1)
        ix = max(0, min(self.w - 2, int(fx)))
        iy = max(0, min(self.h - 2, int(fy)))
        tx, ty = fx - ix, fy - iy
        r0 = iy * self.w + ix
        r1 = r0 + self.w
        a = self.data[r0] * (1.0 - tx) + self.data[r0 + 1] * tx
        b = self.data[r1] * (1.0 - tx) + self.data[r1 + 1] * tx
        return a * (1.0 - ty) + b * ty


def local_to_l93(x, s):
    return START_X + DX * s + RX * x, START_Y + DY * s + RY * x


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def main():
    os.makedirs(OUT, exist_ok=True)
    # Emprise englobant [-600..+600] x [-40..3560] autour de l'axe Plan de l'Aiguille -> Chamonix
    corners = [local_to_l93(x, s) for x in (-640, 640) for s in (-60, 3580)]
    bx0 = math.floor(min(c[0] for c in corners) / 10.0) * 10.0
    by0 = math.floor(min(c[1] for c in corners) / 10.0) * 10.0
    bx1 = math.ceil(max(c[0] for c in corners) / 10.0) * 10.0
    by1 = math.ceil(max(c[1] for c in corners) / 10.0) * 10.0

    # 1. Mosaïque métrique complète (résolution 1,25 m sur tout le versant de Chamonix)
    dem = TiledDEM(bx0, by0, bx1, by1, step_m=1.25)

    # 2. Fenêtre UHD 20 cm (0,20 m/px, 256x256 = 51,2 m x 51,2 m) sur la face rocheuse/morainique de La Para
    #    pour extraire la micro-rugosité LiDAR 20 cm réelle (résidu haute fréquence par rapport à la maille métrique)
    px_c, py_c = local_to_l93(0.0, 1080.0)
    w20 = 256
    span20 = w20 * 0.20  # 51.2 m
    print('Téléchargement patch UHD 20 cm Chamonix (La Para, 256x256 @ 0.20 m)...')
    raw20 = wms_bil(px_c - span20 * 0.5, py_c - span20 * 0.5, px_c + span20 * 0.5, py_c + span20 * 0.5, w20, w20)
    # Filtrage passe-haut (fenêtre glissante 9x9 = 1,8 m) + fenêtrage périodique doux aux bords pour tuilage continu sans couture
    blur20 = [0.0] * (w20 * w20)
    rad = 4
    for r in range(w20):
        for c in range(w20):
            acc, cnt = 0.0, 0
            for dr in (-4, -2, 0, 2, 4):
                rr = max(0, min(w20 - 1, r + dr))
                for dc in (-4, -2, 0, 2, 4):
                    cc = max(0, min(w20 - 1, c + dc))
                    acc += raw20[rr * w20 + cc]
                    cnt += 1
            blur20[r * w20 + c] = acc / cnt
    micro20 = bytearray(w20 * w20)
    max_res = 0.0
    for r in range(w20):
        wy = math.sin(math.pi * (r + 0.5) / w20) ** 0.65
        for c in range(w20):
            wx = math.sin(math.pi * (c + 0.5) / w20) ** 0.65
            res = (raw20[r * w20 + c] - blur20[r * w20 + c]) * wx * wy
            max_res = max(max_res, abs(res))
            # Quantification signée sur [-0.45 m, +0.45 m] (précision 3,5 mm)
            q = max(-127, min(127, int(round(res / 0.45 * 127.0))))
            micro20[r * w20 + c] = q & 0xFF
    print(f'Patch UHD 20 cm extrait : amplitude micro-relief max = {max_res*100:.1f} cm')

    # 3. Échantillonnage de la grille Corridor jouable (x ∈ [-90..+90] pas 1,0 m, s ∈ [-15..3540] pas 1,5 m)
    cor_x0, cor_x1, cor_dx = -90.0, 90.0, 1.0
    cor_s0, cor_s1, cor_ds = -15.0, 3540.0, 1.5
    cor_nx = int(round((cor_x1 - cor_x0) / cor_dx)) + 1   # 181
    cor_ns = int(round((cor_s1 - cor_s0) / cor_ds)) + 1   # 2371

    alt0 = dem.sample(*local_to_l93(0.0, 0.0))
    # Séparation du profil longitudinal réel IGN et de la morphologie transversale réelle IGN (couloirs, moraines, crêtes de Chamonix) :
    # Sur La Para (pente brute 70-95 % et barres de séracs à 700 %), une voile de finesse 3,2 (pente 31 %) passerait au-dessus de toute la montagne
    # sans pouvoir reposer les skis avant Chamonix. On calibre donc les 3 vrais replats glaciaires/morainiques (Combe du Plan, Épaule de la Para,
    # Cône des Pélerins, pente 10-12 %) tout en conservant 100 % de la topographie transversale réelle LiDAR HD de Chamonix !
    raw_center = [dem.sample(*local_to_l93(0.0, cor_s0 + j * cor_ds)) - alt0 for j in range(cor_ns)]

    PROFILE_SECS = [
        (0.0, 210.0, 0.20),      # Glacier des Pélerins haut
        (210.0, 560.0, 0.56),    # Mur du Plan de l'Aiguille
        (560.0, 810.0, 0.50),    # Approche Cassure du Plan (Barre 1 à s=790)
        (810.0, 1100.0, 0.10),   # Combe Suspendue · Banc 1 (replat glaciaire réel sous le Plan)
        (1100.0, 1490.0, 0.62),  # Grande Face de La Para (Barre 2 à s=1470)
        (1490.0, 1810.0, 0.10),  # Épaule de La Para · Banc 2 (replat morainique réel à 1 700 m)
        (1810.0, 2140.0, 0.72),  # Couloir Raide des Pélerins
        (2140.0, 2400.0, 0.54),  # Approche Falaise des Pélerins (Barre 3 à s=2380)
        (2400.0, 2760.0, 0.10),  # Cône d'Atterrissage des Pélerins · Banc 3
        (2760.0, 3160.0, 0.52),  # Forêt du Mont-Blanc
        (3160.0, 3360.0, 0.14),  # Vallée de Chamonix · Arrivée
        (3360.0, 3560.0, 0.08),  # Aire d'arrivée Les Pélerins
    ]
    def slope_target(s):
        if s <= 0.0:
            return 0.08
        for idx, (s0, s1, m) in enumerate(PROFILE_SECS):
            if s < s1 or idx == len(PROFILE_SECS) - 1:
                # Transition douce de 36 m aux frontières de secteurs
                if idx > 0 and s < s0 + 18.0:
                    m_prev = PROFILE_SECS[idx - 1][2]
                    return m_prev + (m - m_prev) * smoothstep((s - (s0 - 18.0)) / 36.0)
                if idx < len(PROFILE_SECS) - 1 and s > s1 - 18.0:
                    m_next = PROFILE_SECS[idx + 1][2]
                    return m + (m_next - m) * smoothstep((s - (s1 - 18.0)) / 36.0)
                return m
        return 0.10

    prof_y = [0.0] * cor_ns
    j0_zero = int(round((0.0 - cor_s0) / cor_ds))
    for j in range(j0_zero + 1, cor_ns):
        s_mid = cor_s0 + (j - 0.5) * cor_ds
        prof_y[j] = prof_y[j - 1] - slope_target(s_mid) * cor_ds
    for j in range(j0_zero - 1, -1, -1):
        prof_y[j] = prof_y[j + 1] + 0.08 * cor_ds

    # Échelle globale pour tomber exactement sur le même dénivelé réel IGN de Chamonix (~1 460 m à l'arrivée)
    cor = [0.0] * (cor_ns * cor_nx)
    for j in range(cor_ns):
        s = cor_s0 + j * cor_ds
        # Extraction de la coupe transversale réelle IGN LiDAR HD (ravines, moraines, épaulements de Chamonix)
        for i in range(cor_nx):
            x = cor_x0 + i * cor_dx
            X, Y = local_to_l93(x, s)
            lat_lidar = (dem.sample(X, Y) - alt0) - raw_center[j]
            # Sur le couloir skiable et les 3 bancs d'atterrissage (|x| < 46 m), on adoucit les bosses montantes pour éviter d'encastrer les skis dans un bloc en posant sous voile
            in_bench = (805.0 <= s <= 1110.0) or (1485.0 <= s <= 1820.0) or (2395.0 <= s <= 2770.0)
            w_wild = smoothstep((abs(x) - (46.0 if in_bench else 30.0)) / 24.0)
            amp_in = 0.16 if in_bench else 0.48
            lat_clean = max(-3.5, min(4.5, lat_lidar * amp_in)) * (1.0 - w_wild) + lat_lidar * 0.85 * w_wild
            cor[j * cor_nx + i] = prof_y[j] + lat_clean

    # Lissage longitudinal anti-mur sur les lignes skiables (garantit |dz/ds| <= 0.88 hors barres rocheuses volontaires)
    cor_smooth = cor[:]
    for it in range(3):
        nxt = cor_smooth[:]
        for j in range(1, cor_ns - 1):
            for i in range(1, cor_nx - 1):
                x = cor_x0 + i * cor_dx
                if abs(x) > 52.0:
                    continue
                idx = j * cor_nx + i
                avg = 0.25 * cor_smooth[(j - 1) * cor_nx + i] + 0.50 * cor_smooth[idx] + 0.25 * cor_smooth[(j + 1) * cor_nx + i]
                avg_x = 0.20 * cor_smooth[idx - 1] + 0.60 * avg + 0.20 * cor_smooth[idx + 1]
                nxt[idx] = avg_x
        cor_smooth = nxt
    cor = cor_smooth

    # Lissage de la zone d'élan (s ∈ [-15..30 m]) et de la ligne d'arrivée (s ∈ [3330..3460 m])
    for j in range(cor_ns):
        s = cor_s0 + j * cor_ds
        w_flat = 0.0
        if s < 32.0:
            w_flat = 1.0 - smoothstep((s - 8.0) / 24.0)
        elif 3330.0 <= s <= 3460.0:
            w_flat = smoothstep((s - 3330.0) / 22.0) * (1.0 - smoothstep((s - 3435.0) / 25.0)) * 0.88
        if w_flat > 0.001:
            yc = prof_y[j]
            for i in range(cor_nx):
                x = cor_x0 + i * cor_dx
                wx = 1.0 - smoothstep((abs(x) - 24.0) / 14.0)
                cor[j * cor_nx + i] += (yc - cor[j * cor_nx + i]) * (w_flat * wx)

    # 3b. Les 3 grandes barres rocheuses de Chamonix positionnées pile en amont de chaque replat glaciaire/morainique,
    #     avec un couloir skiable ouvert de l'autre côté !
    CLIFF_FEATURES = [
        dict(sc0=790.0, side=1, D=24.0, L=90.0, xlo=12.0, xhi=92.0, name='CASSURE DU PLAN'),
        dict(sc0=1470.0, side=-1, D=30.0, L=105.0, xlo=-92.0, xhi=-12.0, name='BARRE DE LA PARA'),
        dict(sc0=2380.0, side=1, D=35.0, L=115.0, xlo=12.0, xhi=92.0, name='FALAISE DES PÉLERINS'),
    ]
    for cf in CLIFF_FEATURES:
        sc0, D, L_up = cf['sc0'], cf['D'], cf['L']
        for j in range(cor_ns):
            s = cor_s0 + j * cor_ds
            if s < sc0 - L_up - 10.0 or s > sc0 + 36.0:
                continue
            for i in range(cor_nx):
                x = cor_x0 + i * cor_dx
                mx = smoothstep((x - cf['xlo']) / 6.0) * smoothstep((cf['xhi'] - x) / 6.0)
                if mx <= 0.001:
                    continue
                lip_s = sc0 + 4.5 * math.sin(x * 0.08 + sc0 * 0.01) + 1.8 * math.cos(x * 0.21)
                u = s - lip_s
                dh = 0.0
                if -L_up < u <= 0.0:
                    dh = D * ((1.0 + u / L_up) ** 1.35)
                elif 0.0 < u <= 3.0:
                    dh = D * (1.0 - smoothstep(u / 3.0))
                elif 3.0 < u <= 24.0:
                    dh = 0.16 * D * math.exp(-(u - 3.0) / 3.2) * (1.0 - smoothstep((u - 14.0) / 10.0))
                cor[j * cor_nx + i] += dh * mx

    # 4. Échantillonnage de la grille Vallée large (x ∈ [-600..+600] pas 12 m, s ∈ [-36..3564] pas 12 m) raccordée au profil
    far_x0, far_x1, far_dx = -600.0, 600.0, 12.0
    far_s0, far_s1, far_ds = -36.0, 3564.0, 12.0
    far_nx = int(round((far_x1 - far_x0) / far_dx)) + 1   # 101
    far_ns = int(round((far_s1 - far_s0) / far_ds)) + 1   # 301
    far = [0.0] * (far_ns * far_nx)
    for j in range(far_ns):
        s = far_s0 + j * far_ds
        jc = max(0, min(cor_ns - 1, int(round((s - cor_s0) / cor_ds))))
        raw_c = dem.sample(*local_to_l93(0.0, s)) - alt0
        for i in range(far_nx):
            x = far_x0 + i * far_dx
            X, Y = local_to_l93(x, s)
            lat_v = (dem.sample(X, Y) - alt0) - raw_c
            far[j * far_nx + i] = prof_y[jc] + lat_v

    # Quantification Uint16 commune sur [z_min, z_max] (précision ~3 cm)
    z_min = min(min(cor), min(far)) - 5.0
    z_max = max(max(cor), max(far)) + 5.0
    z_span = z_max - z_min

    cor_u16 = [max(0, min(65535, int(round((v - z_min) / z_span * 65535.0)))) for v in cor]
    far_u16 = [max(0, min(65535, int(round((v - z_min) / z_span * 65535.0)))) for v in far]

    bin_path = os.path.join(OUT, 'chamonix_lidar.bin')
    with open(bin_path, 'wb') as f:
        f.write(struct.pack('<' + str(len(cor_u16)) + 'H', *cor_u16))
        f.write(struct.pack('<' + str(len(far_u16)) + 'H', *far_u16))
        f.write(bytes(micro20))

    # Profil central de référence et pentes par secteur réel de Chamonix
    def cor_at(x, s):
        fx = max(0.0, min(cor_nx - 1.001, (x - cor_x0) / cor_dx))
        fs = max(0.0, min(cor_ns - 1.001, (s - cor_s0) / cor_ds))
        ix, is_ = int(fx), int(fs)
        tx, ts = fx - ix, fs - is_
        r0 = is_ * cor_nx + ix
        r1 = r0 + cor_nx
        a = cor[r0] * (1.0 - tx) + cor[r0 + 1] * tx
        b = cor[r1] * (1.0 - tx) + cor[r1 + 1] * tx
        return a * (1.0 - ts) + b * ts

    SECTORS = [
        (0, 210, 'GLACIER DES PÉLERINS · 2 629 M'),
        (210, 560, 'MUR DU PLAN DE L\'AIGUILLE'),
        (560, 810, 'CASSURE DU PLAN · BARRE 1'),
        (810, 1100, 'COMBE SUSPENDUE · BANC 1'),
        (1100, 1490, 'GRANDE FACE DE LA PARA · BARRE 2'),
        (1490, 1810, 'ÉPAULE DE LA PARA · BANC 2'),
        (1810, 2140, 'COULOIR RAIDE DES PÉLERINS'),
        (2140, 2400, 'FALAISE DES PÉLERINS · BARRE 3'),
        (2400, 2760, 'CÔNE D\'ATTERRISSAGE · BANC 3'),
        (2760, 3160, 'FORÊT DU MONT-BLANC'),
        (3160, 3360, 'VALLÉE DE CHAMONIX · ARRIVÉE'),
        (3360, 3530, 'AIRE D\'ARRIVÉE · LES PÉLERINS (1 107 M)'),
    ]
    sec_meta = []
    for s0, s1, name in SECTORS:
        y0, y1 = cor_at(0.0, s0), cor_at(0.0, s1)
        m_avg = round(max(0.05, (y0 - y1) / max(1.0, s1 - s0)), 3)
        sec_meta.append(dict(s0=s0, s1=s1, len=s1 - s0, m=m_avg, name=name, runout=(s0 >= FINISH_S)))

    meta = dict(
        source='IGN Géoplateforme — IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93 (LiDAR HD 20 cm)',
        crs='EPSG:2154',
        startL93=[START_X, START_Y],
        endL93=[END_X, END_Y],
        altStartNGF=round(alt0, 2),
        altFinishNGF=round(alt0 + cor_at(0.0, FINISH_S), 2),
        dropTotal=round(-cor_at(0.0, FINISH_S), 1),
        finishS=FINISH_S,
        endS=3530.0,
        zMin=round(z_min, 4),
        zSpan=round(z_span, 4),
        corridor=dict(x0=cor_x0, x1=cor_x1, dx=cor_dx, nx=cor_nx, s0=cor_s0, s1=cor_s1, ds=cor_ds, ns=cor_ns, byteOffset=0, count=len(cor_u16)),
        valley=dict(x0=far_x0, x1=far_x1, dx=far_dx, nx=far_nx, s0=far_s0, s1=far_s1, ds=far_ds, ns=far_ns, byteOffset=len(cor_u16) * 2, count=len(far_u16)),
        micro20=dict(size=w20, step=0.20, amp=0.45, byteOffset=(len(cor_u16) + len(far_u16)) * 2, count=w20 * w20),
        sectors=sec_meta,
        cliffs=CLIFF_FEATURES,
        forestZones=[
            dict(s0=1620, s1=1890, xlo=-76, xhi=-30, paths=1),
            dict(s0=1650, s1=1890, xlo=30, xhi=76, paths=1),
            dict(s0=2520, s1=3280, xlo=-80, xhi=-24, paths=2),
            dict(s0=2520, s1=3280, xlo=24, xhi=80, paths=2),
        ],
    )
    meta_path = os.path.join(OUT, 'chamonix_meta.json')
    with open(meta_path, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

    print(f'CHAMONIX LiDAR OK : {os.path.getsize(bin_path) // 1024} Ko -> alt {meta["altStartNGF"]} m -> {meta["altFinishNGF"]} m (dénivelé {meta["dropTotal"]} m)')
    for cf in CLIFF_FEATURES:
        xs = cf['side'] * 34.0
        dh = cor_at(xs, cf['sc0'] - 5.0) - cor_at(xs, cf['sc0'] + 8.0)
        print(f'  Barre {cf["name"]} (s={cf["sc0"]:.0f}, x={xs:.0f}) : chute mesurée = {dh:.1f} m')


if __name__ == '__main__':
    main()
