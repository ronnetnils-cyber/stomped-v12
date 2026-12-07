"""STOMPED V9 : extrait les logos Red Bull de la photo « logo.jpg » (fond en damier collé dans l'image) vers des PNG transparents.

  python tools/make_logos.py
Sorties (../assets_v10/logos) : redbull_logo.png (logo complet), redbull_bullL.png / redbull_bullR.png (taureaux seuls, sans soleil), redbull_sun.png.
Le damier gris/blanc est presque sans couleur, le logo est rouge ou jaune très saturé : la saturation sert de masque.
"""
import os
from PIL import Image
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '..', 'images habits skieur', 'redbull', 'logo.jpg')
OUT = os.path.join(HERE, '..', 'assets_v10', 'logos')
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert('RGB')
a = np.asarray(im).astype(np.float32)
mx, mn = a.max(2), a.min(2)
sat = (mx - mn) / np.maximum(mx, 1)
R, G, B = a[..., 0], a[..., 1], a[..., 2]
alpha = np.clip((sat - 0.30) / 0.30, 0, 1)
red = (R > G * 1.6) & (R > B * 1.6)                       # rouge du taureau et du texte
yellow = (R > 180) & (G > 150) & (B < 120)                # soleil
rgba_full = np.dstack([a, alpha * 255]).astype(np.uint8)
H, W = sat.shape
print('logo', W, 'x', H)


def crop(mask_alpha, box, name):
    x0, y0, x1, y1 = box
    arr = np.dstack([a, mask_alpha * 255]).astype(np.uint8)[y0:y1, x0:x1]
    ys, xs = np.where(arr[..., 3] > 20)
    if len(xs) == 0:
        print('vide', name); return
    arr = arr[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    Image.fromarray(arr, 'RGBA').save(os.path.join(OUT, name))
    print(name, arr.shape[1], 'x', arr.shape[0])


crop(alpha, (60, 20, W - 50, H - 10), 'redbull_logo.png')
redA = np.where(red, alpha, 0)
mid = int(W * 0.5)
# taureaux : au-dessus du texte (haut de l'image), séparés au milieu
crop(redA, (60, 20, mid, int(H * 0.60)), 'redbull_bullL.png')
crop(redA, (mid, 20, W - 40, int(H * 0.60)), 'redbull_bullR.png')
yel = np.where(yellow, alpha, 0)
crop(yel, (int(W * 0.30), 20, int(W * 0.70), int(H * 0.62)), 'redbull_sun.png')
