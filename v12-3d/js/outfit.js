// Tenue modulaire V8/V9 : palette, pièces, préréglages, modèles de veste / pantalon, sponsors et autocollants dessinés (sans three.js, testable avec Node).
// Une « tenue » est un simple objet : le jeu l'applique avec RIDER.applyOutfit(tenue) (js/rider.js).

export const PALETTE = [   // couleurs proposées dans le menu de personnalisation
  { id: 'redbull', name: 'Red Bull', hex: '#1c2f73' },
  { id: 'black', name: 'Noir', hex: '#171a21' },
  { id: 'red', name: 'Rouge', hex: '#e03a35' },
  { id: 'white', name: 'Blanc', hex: '#f2f4f8' },
  { id: 'green', name: 'Vert', hex: '#2f9a5b' },
  { id: 'blue', name: 'Bleu', hex: '#2f7be8' },
  { id: 'grey', name: 'Gris', hex: '#7c8597' },
  { id: 'yellow', name: 'Jaune', hex: '#f4c21f' },
];
export const ACCENT_REDBULL = '#e4002b';          // rouge vif de l'accent Red Bull
export const col = (c) => {                       // id de palette ou couleur #hex -> #hex
  const p = PALETTE.find((q) => q.id === c);
  return p ? p.hex : c;
};

export const SKI_SHAPES = [
  { id: 'park', name: 'PARK TWIN 118' },
  { id: 'slim', name: 'JIB SLIM 94' },
  { id: 'free', name: 'FREERIDE 128' },
  { id: 'jib', name: 'MINI JIB 104' },
  { id: 'board', name: 'SNOWBOARD 158' },
];
export const HEAD_TYPES = ['none', 'helmet', 'beanie'];
export const GOGGLE_MODES = ['none', 'on', 'up'];
export const STICKERS = ['none', 'number', 'redbull', 'stomped', 'stars', 'yard', 'apex'];

// V9 : modèles fidèles aux photos de référence (dossier « images habits skieur »)
export const JACKET_DESIGNS = [
  { id: 'plain', name: 'Perso (bandes)' },
  { id: 'bib', name: 'Compétition (dossard)' },
  { id: 'zip', name: 'Freestyle (zip)' },
  { id: 'block', name: 'Freeride (blocs)' },
  { id: 'chevron', name: 'Yard (chevrons)' },
];
export const PANTS_DESIGNS = [
  { id: 'plain', name: 'Perso (bas de jambe)' },
  { id: 'checker', name: 'Compétition (damier)' },
  { id: 'block', name: 'Freeride (blocs)' },
  { id: 'yard', name: 'Blanc YARD' },
];
export const SPONSORS = [
  { id: 'none', name: 'Aucun' },
  { id: 'stomped', name: 'STOMPED' },
  { id: 'yard', name: 'YARD' },
  { id: 'redbull', name: 'RED BULL' },
];
export const HEAD_DESIGNS = [{ id: 'plain', name: 'Uni' }, { id: 'redbull', name: 'Red Bull' }];
// Couleurs de départ quand on choisit un modèle dans le menu (reprises des photos)
export const JACKET_DEFAULTS = {
  plain: {},
  bib: { main: '#2f5247', panel: '#e8483f', accent: '#2f5247', hem: '#2f5247', hemB: '#2f5247' },
  zip: { main: '#d5d8dd', panel: '#d5d8dd', accent: '#0f1115', hem: '#d5d8dd', hemB: '#d5d8dd', c3: '#c3c7ce' },
  block: { main: '#3a3f39', panel: '#a08a34', accent: '#15171c', hem: '#58694f', hemB: '#58694f', c3: '#58694f', c4: '#3a3f39' },
  chevron: { main: '#f2f4f8', panel: '#15171c', accent: '#15171c', hem: '#f2f4f8', hemB: '#f2f4f8' },
};
export const PANTS_DEFAULTS = {
  plain: {},
  checker: { main: '#df5a5f', accent: '#df5a5f', lower: '#df5a5f', lowerB: '#f2f4f8' },
  block: { main: '#a08a34', accent: '#9a8530', lower: '#2a2f2a', lowerB: '#101215', c3: '#58694f' },
  yard: { main: '#f2f4f8', accent: '#e3e7ee', lower: '#f2f4f8', lowerB: '#f2f4f8' },
};
// Images préchargées par le jeu (rider.js) : { redbull, bullL, bullR, sun } ; absentes = on dessine une version simplifiée
export const LOGOS = {};

// Tenue complète : tout est modifiable une pièce à la fois.
export function makeOutfit(o = {}) {
  const d = {
    name: 'PERSO',
    skis: { shape: 'park', top: '#141a26', accent: '#ff5a36' },
    poles: true,
    jacket: { design: 'plain', main: '#f05228', panel: '#c8321e', accent: '#1b2233', hem: '#ffffff', hemB: '#ffffff', c3: '#58694f', c4: '#3a3f39' },
    pants: { design: 'plain', main: '#1e283b', accent: '#f2a51a', lower: '#1e283b', lowerB: '#1e283b', c3: '#58694f' },
    gloves: { main: '#15181f', cuff: '#f05228' },
    boots: { shell: '#262a33', accent: '#f05228' },
    head: { type: 'helmet', design: 'plain', main: '#f2f4f8', accent: '#1b2233', pad: '#15181f', a: '#f05228', b: '#ffffff', cuff: '#1b2233', pom: true },
    goggles: { mode: 'on', frame: '#15181f', lens: '#ffb300', strap: '#1b2233' },
    stickers: { chest: 'none', back: 'none', thigh: 'none', helmet: 'none' },
    sponsor: 'none',
    number: '26',
  };
  const out = JSON.parse(JSON.stringify(d));
  for (const k of Object.keys(o)) out[k] = (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) && out[k]) ? { ...out[k], ...o[k] } : o[k];
  return out;
}

// Préréglages : les 5 photos de référence reproduites (+ la tenue d'origine, Red Bull et noir & jaune)
export const PRESETS = [
  makeOutfit({
    name: 'PRO ORANGE',
    skis: { shape: 'park', top: '#141a26', accent: '#ff5a36' },
    jacket: { main: '#f05228', panel: '#d6401f', accent: '#1b2233', hem: '#1b2233', hemB: '#ffffff' },
    pants: { main: '#1e283b', accent: '#f2a51a', lower: '#1b2233', lowerB: '#ffffff' },
    gloves: { main: '#15181f', cuff: '#f05228' }, boots: { shell: '#262a33', accent: '#ff5a36' },
    head: { type: 'helmet', main: '#f2f4f8', accent: '#ff5a36', pad: '#15181f' },
    goggles: { mode: 'on', frame: '#15181f', lens: '#ffb300', strap: '#1b2233' },
    stickers: { chest: 'stomped', back: 'none', thigh: 'none', helmet: 'none' },
  }),
  makeOutfit({                                                // photo « competiteur rouge » : veste verte, dossard rouge n° 26, pantalon rouge à damier
    name: 'COMPÉTITION ROUGE',
    skis: { shape: 'park', top: '#a9bfd0', accent: '#f2f4f8' },
    jacket: { design: 'bib', main: '#2f5247', panel: '#e8483f', accent: '#2f5247', hem: '#2f5247', hemB: '#2f5247' },
    pants: { design: 'checker', main: '#df5a5f', accent: '#df5a5f', lower: '#df5a5f', lowerB: '#f2f4f8' },
    gloves: { main: '#f2f4f8', cuff: '#f2f4f8' }, boots: { shell: '#1d2027', accent: '#1d2027' },
    head: { type: 'beanie', a: '#2f5247', b: '#f2f4f8', cuff: '#2f5247', pom: false, main: '#f2f4f8' },
    goggles: { mode: 'on', frame: '#e8e8ee', lens: '#9aa6b8', strap: '#f2f4f8' },
    stickers: { chest: 'none', back: 'none', thigh: 'none', helmet: 'none' }, number: '26',
  }),
  makeOutfit({                                                // photo « freestyle white » : veste gris clair à fermetures noires, pantalon noir
    name: 'FREESTYLE GRIS',
    skis: { shape: 'slim', top: '#171a21', accent: '#d9dde4' },
    jacket: { design: 'zip', main: '#d5d8dd', panel: '#d5d8dd', accent: '#0f1115', hem: '#d5d8dd', hemB: '#d5d8dd', c3: '#c3c7ce' },
    pants: { design: 'plain', main: '#14161b', accent: '#14161b', lower: '#14161b', lowerB: '#14161b' },
    gloves: { main: '#14161b', cuff: '#14161b' }, boots: { shell: '#14161b', accent: '#14161b' },
    head: { type: 'beanie', a: '#14161b', b: '#14161b', cuff: '#14161b', pom: false, main: '#14161b' },
    goggles: { mode: 'on', frame: '#14161b', lens: '#d98fb4', strap: '#14161b' },
    stickers: { chest: 'none', back: 'none', thigh: 'none', helmet: 'none' },
  }),
  makeOutfit({                                                // photo « freestyle white 2 » : ensemble blanc cassé, casquette beige, masque relevé
    name: 'FREESTYLE BLANC',
    skis: { shape: 'slim', top: '#e6ebf2', accent: '#171a21' },
    jacket: { design: 'zip', main: '#ece9e1', panel: '#ece9e1', accent: '#1c1d20', hem: '#ece9e1', hemB: '#ece9e1', c3: '#e0ddd4' },
    pants: { design: 'plain', main: '#e7e4dc', accent: '#e7e4dc', lower: '#e7e4dc', lowerB: '#e7e4dc' },
    gloves: { main: '#14161b', cuff: '#14161b' }, boots: { shell: '#e6e9ee', accent: '#171a21' },
    head: { type: 'beanie', a: '#b7a58c', b: '#b7a58c', cuff: '#b7a58c', pom: false, main: '#b7a58c' },
    goggles: { mode: 'up', frame: '#e8e8e4', lens: '#d8dde8', strap: '#171a21' },
    stickers: { chest: 'none', back: 'none', thigh: 'none', helmet: 'none' },
    poles: false,
  }),
  makeOutfit({                                                // photo « vert kaki freeride » : veste et pantalon à blocs olive / moutarde / charbon
    name: 'FREERIDE KAKI',
    skis: { shape: 'free', top: '#15181f', accent: '#e8731c' },
    jacket: { design: 'block', main: '#3a3f39', panel: '#a08a34', accent: '#15171c', hem: '#58694f', hemB: '#58694f', c3: '#58694f', c4: '#3a3f39' },
    pants: { design: 'block', main: '#a08a34', accent: '#9a8530', lower: '#2a2f2a', lowerB: '#101215', c3: '#58694f' },
    gloves: { main: '#15181f', cuff: '#15181f' }, boots: { shell: '#252830', accent: '#e8731c' },
    head: { type: 'helmet', main: '#6c7480', accent: '#2f3744', pad: '#171a21' },
    goggles: { mode: 'on', frame: '#15181f', lens: '#4d86d8', strap: '#2b303a' },
    stickers: { chest: 'none', back: 'none', thigh: 'none', helmet: 'none' },
  }),
  makeOutfit({                                                // photo « yard white » : doudoune blanche à chevrons, pantalon blanc YARD, casque Red Bull
    name: 'YARD WHITE',
    skis: { shape: 'jib', top: '#aab9cb', accent: '#1c2f73' },
    jacket: { design: 'chevron', main: '#f2f4f8', panel: '#15171c', accent: '#15171c', hem: '#f2f4f8', hemB: '#f2f4f8' },
    pants: { design: 'yard', main: '#f2f4f8', accent: '#e3e7ee', lower: '#f2f4f8', lowerB: '#f2f4f8' },
    gloves: { main: '#f2f4f8', cuff: '#f2f4f8' }, boots: { shell: '#171a21', accent: '#171a21' },
    head: { type: 'helmet', design: 'redbull', main: '#b9bdc4', accent: '#1c3d9c', pad: '#171a21' },
    goggles: { mode: 'on', frame: '#171a21', lens: '#2b2f3a', strap: '#171a21' },
    stickers: { chest: 'none', back: 'none', thigh: 'none', helmet: 'none' },
  }),
  makeOutfit({                                                // athlète sponsorisé Red Bull : ensemble bleu nuit, logo officiel, casque argent et bleu
    name: 'RED BULL',
    skis: { shape: 'park', top: '#1c2f73', accent: '#e4002b' },
    jacket: { design: 'plain', main: '#1c2f73', panel: '#162558', accent: '#e4002b', hem: '#1c2f73', hemB: '#1c2f73' },
    pants: { design: 'plain', main: '#162558', accent: '#1c2f73', lower: '#162558', lowerB: '#e4002b' },
    gloves: { main: '#14161b', cuff: '#e4002b' }, boots: { shell: '#171a21', accent: '#e4002b' },
    head: { type: 'helmet', design: 'redbull', main: '#b9bdc4', accent: '#1c3d9c', pad: '#171a21' },
    goggles: { mode: 'on', frame: '#14161b', lens: '#8da7d8', strap: '#14161b' },
    stickers: { chest: 'none', back: 'none', thigh: 'none', helmet: 'none' },
    sponsor: 'redbull',
  }),
  makeOutfit({
    name: 'NOIR & JAUNE',
    skis: { shape: 'park', top: '#171a21', accent: '#f4c21f' },
    jacket: { main: '#171a21', panel: '#f4c21f', accent: '#171a21', hem: '#171a21', hemB: '#f4c21f' },
    pants: { main: '#222732', accent: '#f4c21f', lower: '#171a21', lowerB: '#f4c21f' },
    gloves: { main: '#171a21', cuff: '#f4c21f' }, boots: { shell: '#171a21', accent: '#f4c21f' },
    head: { type: 'helmet', main: '#171a21', accent: '#f4c21f', pad: '#0d0f13' },
    goggles: { mode: 'on', frame: '#171a21', lens: '#e9c93a', strap: '#171a21' },
    stickers: { chest: 'stars', back: 'stomped', thigh: 'none', helmet: 'stars' },
    sponsor: 'stomped',
  }),
];

/* ---------------------------------------------------------------- autocollants (dessinés dans un canvas) */
function fillRounded(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}

// Dessine un autocollant centré en (cx, cy) ; size = largeur en pixels. ink = couleur du texte.
export function drawSticker(g, kind, cx, cy, size, ink = '#ffffff', number = '26') {
  if (!kind || kind === 'none') return;
  g.save();
  g.translate(cx, cy);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (kind === 'number') {
    g.font = `900 ${Math.round(size * 0.9)}px "Arial Black", Arial, sans-serif`;
    g.fillStyle = ink; g.fillText(String(number), 0, 0);
  } else if (kind === 'redbull' && LOGOS.redbull) {
    const im = LOGOS.redbull, w = size * 0.95, h = w * im.height / im.width;
    g.drawImage(im, -w / 2, -h / 2, w, h);
  } else if (kind === 'redbull') {
    // badge « RED BULL » : bande bleu nuit, texte blanc italique et soleil jaune (logo simplifié, sans le dessin du taureau)
    fillRounded(g, -size * 0.5, -size * 0.17, size, size * 0.34, size * 0.07);
    g.fillStyle = '#1c2f73'; g.fill();
    g.lineWidth = Math.max(2, size * 0.02); g.strokeStyle = '#e4002b'; g.stroke();
    g.beginPath(); g.arc(-size * 0.34, 0, size * 0.065, 0, Math.PI * 2); g.fillStyle = '#ffc800'; g.fill();
    g.font = `italic 900 ${Math.round(size * 0.19)}px Arial, sans-serif`;
    g.fillStyle = '#ffffff'; g.fillText('RED BULL', size * 0.06, size * 0.01);
  } else if (kind === 'stomped') {
    g.font = `italic 900 ${Math.round(size * 0.24)}px "Arial Black", Arial, sans-serif`;
    g.lineWidth = Math.max(2, size * 0.035); g.strokeStyle = 'rgba(0,0,0,0.45)'; g.strokeText('STOMPED', 0, 0);
    g.fillStyle = ink; g.fillText('STOMPED', 0, 0);
  } else if (kind === 'yard') {
    g.font = `900 ${Math.round(size * 0.34)}px "Arial Black", Arial, sans-serif`;
    g.fillStyle = '#171a21'; g.fillText('YARD', 0, 0);
  } else if (kind === 'apex') {
    fillRounded(g, -size * 0.46, -size * 0.18, size * 0.92, size * 0.36, size * 0.06);
    g.fillStyle = '#ffffff'; g.fill();
    g.font = `900 ${Math.round(size * 0.20)}px Arial, sans-serif`;
    g.fillStyle = '#171a21'; g.fillText('APEX', 0, size * 0.01);
  } else if (kind === 'stars') {
    for (let i = -1; i <= 1; i++) {
      g.save(); g.translate(i * size * 0.30, i === 0 ? -size * 0.04 : size * 0.05); g.rotate(i * 0.2);
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? size * 0.065 : size * 0.15, a = -Math.PI / 2 + (k * Math.PI) / 5;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath(); g.fillStyle = ink; g.fill(); g.restore();
    }
  }
  g.restore();
}

/* ---------------------------------------------------------------- peinture des vêtements (V9)
   Veste (torse) : 1024×512, u = tour du buste (0,75 = devant, 0,25 = dos), haut du canevas = épaules, bas = ourlet.
   Zones : épaulière y < 0,295 H · bande de poitrine 0,295–0,555 H · bas du corps · ourlet y > 0,905 H.            */
export function shadeHex(hex, k) {                         // k < 0 assombrit, k > 0 éclaircit
  const n = parseInt(col(hex).slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
function txt(g, s, x, y, px, color, opt = {}) {
  g.save(); g.translate(x, y); if (opt.rot) g.rotate(opt.rot);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${opt.italic ? 'italic ' : ''}900 ${Math.round(px)}px ${opt.family || '"Arial Black", Arial, sans-serif'}`;
  if (opt.stroke) { g.lineWidth = opt.strokeW || Math.max(2, px * 0.12); g.strokeStyle = opt.stroke; g.lineJoin = 'round'; g.strokeText(s, 0, 0); }
  g.fillStyle = color; g.fillText(s, 0, 0); g.restore();
}
function rrect(g, x, y, w, h, r, fill, stroke, lw) {
  fillRounded(g, x, y, w, h, Math.min(r, w / 2, h / 2));
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.lineWidth = lw || 3; g.strokeStyle = stroke; g.stroke(); }
}
// Logo de sponsor centré en (cx, cy), largeur size (px). ink = couleur lisible sur le fond.
export function drawSponsor(g, id, cx, cy, size, ink, rot = 0) {
  if (!id || id === 'none') return;
  g.save(); g.translate(cx, cy); if (rot) g.rotate(rot);
  if (id === 'redbull') {
    if (LOGOS.redbull) { const im = LOGOS.redbull, h = size * im.height / im.width; g.drawImage(im, -size / 2, -h / 2, size, h); }
    else drawSticker(g, 'redbull', 0, 0, size, ink);
  } else if (id === 'stomped') {
    txt(g, 'STOMPED', 0, 0, size * 0.26, ink, { italic: true, stroke: 'rgba(0,0,0,0.35)' });
    g.fillStyle = '#ffd23f'; g.fillRect(-size * 0.42, size * 0.17, size * 0.84, Math.max(2, size * 0.035));
  } else if (id === 'yard') {
    txt(g, 'YARD', 0, 0, size * 0.34, lum(ink) > 0.5 ? '#ffffff' : '#111419');
  }
  g.restore();
}
const isLight = (hex) => lum(col(hex)) > 0.55;

export function paintJacketPanel(canvas, outfit) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, J = outfit.jacket;
  const k = W / 1024, d = J.design || 'plain';
  const main = col(J.main), panel = col(J.panel), acc = col(J.accent), c3 = col(J.c3 || J.main), c4 = col(J.c4 || J.main);
  const yoke = 0.295 * H, chest = 0.555 * H, hemY = 0.905 * H;
  const zip = (color, x = 0.75 * W, w = 7 * k, y0 = 0.05 * H, y1 = 0.99 * H) => { g.fillStyle = color; g.fillRect(x - w / 2, y0, w, y1 - y0); };
  const sp = outfit.sponsor || 'none';
  if (d === 'bib') {
    g.fillStyle = main; g.fillRect(0, 0, W, H);
    const trim = shadeHex(panel, -0.28), ink = '#ffffff';
    for (const u0 of [0.585, 0.085]) {                                   // dossard devant puis dos
      const x = u0 * W, w = 0.33 * W;
      rrect(g, x, 0.10 * H, w, 0.70 * H, 26 * k, panel, trim, 6 * k);
      rrect(g, x + 0.03 * W, 0.23 * H, w - 0.06 * W, 0.09 * H, 6 * k, '#f2f4f8');
      if (sp !== 'none') drawSponsor(g, sp, x + w / 2, 0.275 * H, w * 0.5, '#171a21'); else txt(g, 'BENTWIRE', x + w / 2, 0.275 * H, 0.052 * H, '#1d2230', { italic: true });
      txt(g, String(outfit.number), x + w / 2, 0.52 * H, 0.40 * H, ink);
      txt(g, 'SPOOL', x + w * 0.28, 0.745 * H, 0.032 * H, ink); txt(g, 'OFF/SET', x + w * 0.72, 0.745 * H, 0.032 * H, ink);
      g.fillStyle = shadeHex(panel, 0.25); g.fillRect(x + w * 0.18, 0.15 * H, w * 0.12, 0.035 * H);
    }
    zip(shadeHex(main, -0.4), 0.75 * W, 5 * k, 0.0, 0.10 * H);
  } else if (d === 'zip') {
    g.fillStyle = main; g.fillRect(0, 0, W, H);
    g.fillStyle = c3; g.fillRect(0, 0, W, yoke * 0.95);                                       // empiècement légèrement plus sombre
    g.fillStyle = shadeHex(main, -0.07); g.fillRect(0, yoke * 0.95, W, 2 * k);
    g.fillStyle = shadeHex(main, -0.1); g.fillRect(0, 0.88 * H, W, 2 * k);                    // ourlet élastique
    zip(acc, 0.75 * W, 8 * k);                                                                // grande fermeture
    zip(acc, 0.805 * W, 5 * k, 0.34 * H, 0.60 * H);                                           // poche poitrine zippée
    g.fillStyle = shadeHex(main, -0.09); g.fillRect(0.60 * W, 0.50 * H, 0.10 * W, 2 * k); g.fillRect(0.83 * W, 0.50 * H, 0.10 * W, 2 * k);
    txt(g, 'STOMPED', 0.885 * W, 0.40 * H, 0.032 * H, acc, { rot: Math.PI / 2 });
    if (sp !== 'none') { drawSponsor(g, sp, 0.25 * W, 0.34 * H, 0.26 * W, isLight(main) ? '#171a21' : '#ffffff'); }
  } else if (d === 'block') {
    g.fillStyle = c3; g.fillRect(0, 0, W, H);                                                 // corps olive
    g.fillStyle = c4; g.fillRect(0, 0, W, yoke);                                              // épaules et capuche charbon
    g.fillStyle = panel;                                                                      // blocs moutarde de poitrine
    g.fillRect(0.745 * W, yoke, 0.19 * W, 0.255 * H); g.fillRect(0.60 * W, 0.40 * H, 0.14 * W, 0.15 * H);
    g.fillRect(0.065 * W, yoke, 0.17 * W, 0.255 * H); g.fillRect(0.26 * W, 0.40 * H, 0.16 * W, 0.15 * H);
    g.fillStyle = shadeHex(c3, -0.22);                                                        // poches basses et plis
    for (const x0 of [0.60, 0.79]) rrect(g, x0 * W, 0.66 * H, 0.12 * W, 0.075 * H, 4 * k, shadeHex(c3, -0.1), shadeHex(c3, -0.3), 3 * k);
    zip(acc, 0.75 * W, 7 * k);
    g.fillStyle = acc;                                                                        // sangles du sac
    g.fillRect(0.575 * W, 0.355 * H, 0.35 * W, 0.028 * H); g.fillRect(0.575 * W, 0.60 * H, 0.35 * W, 0.028 * H);
    g.fillRect(0.625 * W, 0.0, 0.032 * W, 0.62 * H); g.fillRect(0.843 * W, 0.0, 0.032 * W, 0.62 * H);
    rrect(g, 0.08 * W, 0.10 * H, 0.34 * W, 0.58 * H, 18 * k, '#14161b');                       // sac à dos (dos)
    g.fillStyle = '#2a2f36'; g.fillRect(0.10 * W, 0.40 * H, 0.30 * W, 0.02 * H);
    if (sp !== 'none') drawSponsor(g, sp, 0.84 * W, 0.46 * H, 0.14 * W, '#ffffff');
  } else if (d === 'chevron') {
    g.fillStyle = main; g.fillRect(0, 0, W, H);
    for (const u0 of [0.56, 0.06]) {                                                          // dégradé blanc -> noir + chevrons (devant et dos)
      const x0 = u0 * W, w = 0.38 * W;
      const gr = g.createLinearGradient(x0, 0, x0 + w, 0);
      gr.addColorStop(0, main); gr.addColorStop(0.45, '#8d9097'); gr.addColorStop(1, panel);
      g.fillStyle = gr; g.fillRect(x0, 0.16 * H, w, 0.40 * H);
      g.lineWidth = 7 * k; g.strokeStyle = 'rgba(255,255,255,0.78)'; g.lineJoin = 'miter';
      for (let r = 0; r < 6; r++) {
        const y = 0.20 * H + r * 0.062 * H;
        g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w / 2, y + 0.07 * H); g.lineTo(x0 + w, y); g.stroke();
      }
    }
    zip(shadeHex(main, -0.25), 0.75 * W, 4 * k, 0.0, H);
    g.fillStyle = shadeHex(main, -0.08); g.fillRect(0, 0.90 * H, W, 3 * k);
    if (sp !== 'none') drawSponsor(g, sp, 0.855 * W, 0.62 * H, 0.15 * W, '#ffffff');
  } else {                                                                                    // plain : comportement V8
    g.fillStyle = main; g.fillRect(0, 0, W, H);
    g.fillStyle = panel; g.fillRect(0, yoke, W, chest - yoke);
    g.fillStyle = acc; g.fillRect(0, 0, W, yoke);
    const a = col(J.hem), b = col(J.hemB), cw = W / 20, ch = 0.0185 / 0.55 * H;                // ourlet en damier
    for (let r = 0; r < Math.ceil((H - hemY) / ch); r++) for (let c = 0; c < 20; c++) { g.fillStyle = (c + r) % 2 ? b : acc; g.fillRect(c * cw, hemY + r * ch, cw + 1, ch + 1); }
    zip(acc, 0.75 * W, 7 * k, yoke, hemY);
    const yBand = (1 - 0.575) * H, hs = (0.26 * H) * 0.92;
    const ink = lum(panel) > 0.55 ? '#171a21' : '#ffffff';
    drawSticker(g, outfit.stickers.chest, (0.75 + (outfit.stickers.chest === 'number' ? 0 : 0.07)) * W, yBand, hs * (outfit.stickers.chest === 'number' ? 0.9 : 1.65) * (W / 1024) * 0.9, ink, outfit.number);
    drawSticker(g, outfit.stickers.back, 0.25 * W, yBand, hs * (outfit.stickers.back === 'number' ? 1.0 : 1.9) * (W / 1024) * 0.9, ink, outfit.number);
    if (sp !== 'none') { drawSponsor(g, sp, 0.84 * W, yBand, 0.17 * W, ink); drawSponsor(g, sp, 0.25 * W, yBand - 0.02 * H, 0.30 * W, ink); }
  }
}

// Manches : 512×256, u = tour du bras (0,25 = dessus), haut = épaule, bas = poignet.
export function paintSleeve(canvas, outfit) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, J = outfit.jacket, d = J.design || 'plain';
  const k = W / 512;
  const main = col(J.main), panel = col(J.panel), acc = col(J.accent), c3 = col(J.c3 || J.main), c4 = col(J.c4 || J.main);
  const sp = outfit.sponsor || 'none';
  g.fillStyle = main; g.fillRect(0, 0, W, H);
  if (d === 'bib') {
    g.fillStyle = shadeHex(main, -0.12); g.fillRect(0, 0.93 * H, W, 0.07 * H);
    txt(g, sp !== 'none' ? sp.toUpperCase() : 'SPOOL', 0.25 * W, 0.40 * H, 0.085 * H, '#f2f4f8', { rot: Math.PI / 2 });
    g.fillStyle = '#f2f4f8'; g.fillRect(0.235 * W, 0.58 * H, 0.03 * W, 0.12 * H);
  } else if (d === 'zip') {
    g.fillStyle = c3; g.fillRect(0, 0, W, 0.2 * H);
    g.fillStyle = acc; g.fillRect(0.24 * W, 0.58 * H, 6 * k, 0.28 * H);                         // poche de manche zippée
    g.fillStyle = shadeHex(main, -0.12); g.fillRect(0, 0.90 * H, W, 0.10 * H);                  // manchette
    txt(g, 'STOMPED', 0.76 * W, 0.45 * H, 0.06 * H, acc, { rot: Math.PI / 2 });
  } else if (d === 'block') {
    g.fillStyle = c4; g.fillRect(0, 0, W, 0.36 * H);                                           // haut du bras charbon
    g.fillStyle = c3; g.fillRect(0, 0.36 * H, W, 0.64 * H);
    g.fillStyle = panel; g.fillRect(0, 0.36 * H, W, 0.16 * H);                                  // bande moutarde sous l'épaule
    g.fillStyle = shadeHex(c3, -0.25); g.fillRect(0, 0.90 * H, W, 0.10 * H);
  } else if (d === 'chevron') {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, main); gr.addColorStop(0.7, main); gr.addColorStop(1, '#2b2e35');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = panel; g.fillRect(0.22 * W, 0, 0.06 * W, H * 0.9);
  } else {
    g.fillStyle = acc; g.fillRect(0, 0, W, 0.215 * H); g.fillRect(0, 0.70 * H, W, 0.035 * H); g.fillRect(0, 0.93 * H, W, 0.07 * H);
  }
  if (sp !== 'none' && d !== 'bib' && d !== 'zip') drawSponsor(g, sp, 0.25 * W, 0.50 * H, 0.15 * W, isLight(d === 'block' ? c3 : main) ? '#171a21' : '#ffffff', Math.PI / 2);
  g.fillStyle = acc; g.fillRect(0, 0.965 * H, W, 0.035 * H);                                    // poignet
}

// Pantalon : 1024×512, u = tour de la jambe (0 = extérieur, 0,75 = devant), haut = taille, bas = ourlet.
export function paintPants(canvas, outfit) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, P = outfit.pants, d = P.design || 'plain';
  const k = W / 1024;
  const main = col(P.main), acc = col(P.accent), low = col(P.lower), lowB = col(P.lowerB), c3 = col(P.c3 || P.main);
  const sp = outfit.sponsor || 'none';
  const checker = (y0, rows, a, b, n = 14) => {
    const cw = W / n, ch = (0.026 / 0.8) * H;
    for (let r = 0; r < rows; r++) for (let c = 0; c < n; c++) { g.fillStyle = (c + r) % 2 ? b : a; g.fillRect(c * cw, y0 + r * ch, cw + 1, ch + 1); }
  };
  const ink = isLight(main) ? '#171a21' : '#ffffff';
  if (d === 'checker') {
    g.fillStyle = main; g.fillRect(0, 0, W, H);
    checker(0.904 * H, 2, main, lowB);
    g.fillStyle = shadeHex(main, -0.1); g.fillRect(0, 0.90 * H, W, 2 * k);
    txt(g, String(outfit.number), 0.70 * W, 0.30 * H, 0.085 * H, '#ffffff');
    rrect(g, 0.76 * W, 0.255 * H, 0.10 * W, 0.045 * H, 5 * k, '#e8333b'); txt(g, 'SILT', 0.81 * W, 0.2775 * H, 0.03 * H, '#ffffff', { italic: true });
    rrect(g, 0.66 * W, 0.44 * H, 0.12 * W, 0.045 * H, 10 * k, '#ffffff'); txt(g, 'SPOOL', 0.72 * W, 0.4625 * H, 0.028 * H, '#c93b44');
    rrect(g, 0.80 * W, 0.50 * H, 0.12 * W, 0.045 * H, 10 * k, '#ffffff'); txt(g, 'OFF/SET', 0.86 * W, 0.5225 * H, 0.026 * H, '#c93b44');
    txt(g, 'BENTWIRE', 0.58 * W, 0.70 * H, 0.04 * H, '#ffffff', { rot: -Math.PI / 2, italic: true });
    txt(g, 'OFF/SET', 0.915 * W, 0.70 * H, 0.04 * H, '#ffffff', { rot: Math.PI / 2 });
    if (sp !== 'none') drawSponsor(g, sp, 0.75 * W, 0.12 * H, 0.18 * W, '#ffffff');
  } else if (d === 'block') {
    g.fillStyle = c3; g.fillRect(0, 0, W, H);                                                 // olive : côtés et intérieur
    g.fillStyle = main;                                                                       // moutarde : face avant des cuisses
    rrect(g, 0.58 * W, -20, 0.34 * W, 0.66 * H + 20, 26 * k, main);
    g.fillStyle = low; g.fillRect(0, 0.60 * H, W, H);                                         // bas de jambe charbon
    g.fillStyle = lowB; g.fillRect(0, 0.88 * H, W, 0.12 * H);                                 // manchette noire
    g.fillStyle = shadeHex(main, -0.3); g.fillRect(0.58 * W, 0.60 * H, 0.34 * W, 3 * k);
    for (const x0 of [0.60, 0.77]) rrect(g, x0 * W, 0.10 * H, 0.13 * W, 0.075 * H, 4 * k, shadeHex(main, -0.08), shadeHex(main, -0.35), 3 * k);
    g.fillStyle = shadeHex(c3, -0.3); g.fillRect(0.02 * W, 0.0, 3 * k, 0.6 * H); g.fillRect(0.50 * W, 0.0, 3 * k, 0.6 * H);
    if (sp !== 'none') drawSponsor(g, sp, 0.75 * W, 0.34 * H, 0.17 * W, '#171a21');
  } else if (d === 'yard') {
    g.fillStyle = main; g.fillRect(0, 0, W, H);
    g.fillStyle = shadeHex(main, -0.06); g.fillRect(0, 0.89 * H, W, 3 * k); g.fillRect(0.02 * W, 0, 2 * k, H);
    txt(g, 'YARD', 0.75 * W, 0.30 * H, 0.085 * H, '#14161b');
    if (sp !== 'none' && sp !== 'yard') drawSponsor(g, sp, 0.75 * W, 0.50 * H, 0.17 * W, '#171a21');
  } else {                                                                                    // plain : comportement V8
    g.fillStyle = main; g.fillRect(0, 0, W, H);
    g.fillStyle = low; g.fillRect(0, 0.735 * H, W, H);
    g.fillStyle = acc; g.fillRect(0, 0.08 * H, 0.03 * W, 0.58 * H); g.fillRect(0.97 * W, 0.08 * H, 0.03 * W, 0.58 * H); g.fillRect(0.485 * W, 0.08 * H, 0.03 * W, 0.58 * H);   // bande latérale (côté extérieur de chaque jambe)
    checker(0.904 * H, 4, low, lowB);
    drawSticker(g, outfit.stickers.thigh, 0.86 * W, (1 - 0.47) * H, 0.2 * W, ink, outfit.number);
    if (sp !== 'none') drawSponsor(g, sp, 0.75 * W, 0.34 * H, 0.17 * W, ink);
  }
  g.fillStyle = main; g.fillRect(0, 0, 8, 8);                                                 // coin haut-gauche : couleur lue par les pièces sans UV
}

// Texture du casque : u = tour (0,75 = devant), haut = sommet. Design « redbull » : argent devant, bleu derrière, taureau et soleil.
export function paintHelmet(canvas, outfit) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, Hd = outfit.head;
  const ink = lum(col(Hd.main)) > 0.55 ? '#171a21' : '#ffffff';
  if (Hd.design === 'redbull') {
    const silver = g.createLinearGradient(0, 0, 0, H); silver.addColorStop(0, '#d9dce1'); silver.addColorStop(0.55, col(Hd.main)); silver.addColorStop(1, '#8e939c');
    const blue = g.createLinearGradient(0, 0, 0, H); blue.addColorStop(0, shadeHex(Hd.accent, 0.25)); blue.addColorStop(0.5, col(Hd.accent)); blue.addColorStop(1, shadeHex(Hd.accent, -0.35));
    g.fillStyle = silver; g.fillRect(0, 0, W, H);                                              // devant : argent (u de 0,5 à 1)
    g.fillStyle = blue; g.fillRect(0, 0, 0.5 * W, H);                                           // derrière : bleu (u de 0 à 0,5)
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0.5 * W - 2, 0, 3, H); g.fillRect(W - 3, 0, 3, H);
    g.fillStyle = '#0d1020'; g.fillRect(0, 0.94 * H, W, 0.06 * H);                             // bord inférieur
    // aérations
    g.fillStyle = 'rgba(8,10,20,0.85)';
    for (const cx of [0.0, 0.5, 1.0]) for (const [dx, y, w] of [[-0.075, 0.20, 0.045], [-0.02, 0.15, 0.04], [0.04, 0.2, 0.04]]) rrect(g, (cx + dx) * W - w * W / 2, y * H, w * W, 0.075 * H, 6, 'rgba(8,10,20,0.85)');
    for (const side of [1.0, 0.5]) {                                                           // un soleil et un taureau de chaque côté (le taureau regarde vers l'avant)
      const cx = side * W, cy = 0.56 * H, sr = 0.16 * H;
      for (const dup of side === 1.0 ? [cx, 0] : [cx]) {                                      // le bord du canevas se raccorde : on dessine aussi de l'autre côté
        const dir = side === 1.0 ? 1 : -1;                                                     // soleil derrière le taureau
        const sx = dup + dir * 0.06 * W;
        if (LOGOS.sun) g.drawImage(LOGOS.sun, sx - sr * 0.84, cy - sr, sr * 1.68, sr * 2);
        else { const gr = g.createRadialGradient(sx - sr * 0.3, cy - sr * 0.3, sr * 0.1, sx, cy, sr); gr.addColorStop(0, '#fff6a8'); gr.addColorStop(1, '#f3b412'); g.fillStyle = gr; g.beginPath(); g.arc(sx, cy, sr, 0, 7); g.fill(); }
        const im = side === 1.0 ? LOGOS.bullR : LOGOS.bullL;
        if (im) { const bw = 0.20 * W, bh = bw * im.height / im.width; g.drawImage(im, dup - bw / 2 - dir * 0.03 * W, cy - bh * 0.55, bw, bh); }
        else { g.fillStyle = '#e4002b'; g.beginPath(); g.ellipse(dup - dir * 0.03 * W, cy, 0.09 * W, 0.07 * H, 0, 0, 7); g.fill(); }
      }
    }
    txt(g, 'Red Bull', 0.75 * W, 0.38 * H, 0.085 * H, '#e4002b', { italic: true, family: 'Arial, sans-serif' });   // texte devant, sur l'argent
    return;
  }
  g.fillStyle = col(Hd.main); g.fillRect(0, 0, W, H);
  if (outfit.stickers.helmet !== 'none') {
    drawSticker(g, outfit.stickers.helmet, 0.75 * W, (1 - 0.40) * H, 0.19 * W, ink, outfit.number);
    drawSticker(g, outfit.stickers.helmet, 0.0 * W, (1 - 0.40) * H, 0.19 * W, ink, outfit.number);
    drawSticker(g, outfit.stickers.helmet, 1.0 * W, (1 - 0.40) * H, 0.19 * W, ink, outfit.number);
    drawSticker(g, outfit.stickers.helmet, 0.5 * W, (1 - 0.40) * H, 0.19 * W, ink, outfit.number);
  }
}

export function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
