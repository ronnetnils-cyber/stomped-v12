// Menu de personnalisation de la tenue (V8) : panneau sombre à droite, le skieur 3D reste visible à gauche.
// Le module ne connaît ni three.js ni le jeu : il lit et modifie une « tenue » (js/outfit.js) via des fonctions fournies.
import { PALETTE, SKI_SHAPES, STICKERS, PRESETS, makeOutfit, col, JACKET_DESIGNS, PANTS_DESIGNS, SPONSORS, HEAD_DESIGNS, JACKET_DEFAULTS, PANTS_DEFAULTS } from './outfit.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.');
  let a = o;
  for (let i = 0; i < ks.length - 1; i++) a = a[ks[i]];
  a[ks[ks.length - 1]] = v;
}
const STICKER_NAMES = { none: 'Aucun', number: 'Numéro', redbull: 'Red Bull', stomped: 'STOMPED', stars: 'Étoiles', yard: 'YARD', apex: 'APEX' };
const HEAD_NAMES = { none: 'Cheveux', helmet: 'Casque', beanie: 'Bonnet' };
const GOGGLE_NAMES = { none: 'Aucun', on: 'Sur les yeux', up: 'Relevé' };

const CSS = `
#cust{position:fixed;z-index:12;top:0;right:0;bottom:0;width:min(400px,100%);display:none;flex-direction:column;
  background:linear-gradient(170deg,rgba(11,17,32,.94),rgba(6,10,20,.97));border-left:1px solid rgba(255,255,255,.14);
  box-shadow:-18px 0 60px rgba(0,0,0,.5);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:#dceaff;font-family:inherit}
#cust.on{display:flex}
#cust header{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.1)}
#cust header b{flex:1;font-weight:900;font-style:italic;font-size:19px;color:#fff;letter-spacing:.5px}
#cust .body{flex:1;overflow:auto;padding:6px 14px 18px}
#cust h3{margin:16px 0 7px;font-size:10px;font-weight:800;letter-spacing:2.6px;color:#8cc8ff;text-transform:uppercase}
#cust .lab{margin:9px 0 4px;font-size:11px;font-weight:700;color:#a9c4e6}
#cust .chips{display:flex;flex-wrap:wrap;gap:5px}
#cust .chip{border:1px solid rgba(255,255,255,.16);border-radius:9px;padding:6px 9px;background:rgba(255,255,255,.05);color:#dceaff;
  font:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:background .12s,border-color .12s}
#cust .chip:hover{background:rgba(255,255,255,.12);border-color:rgba(140,200,255,.5)}
#cust .chip.on{background:linear-gradient(155deg,rgba(56,189,248,.28),rgba(255,210,63,.18));border-color:#ffd23f;color:#fff}
#cust .sw{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
#cust .sw button{width:26px;height:26px;border-radius:8px;border:2px solid rgba(255,255,255,.18);cursor:pointer;padding:0}
#cust .sw button.on{border-color:#ffd23f;box-shadow:0 0 0 2px rgba(255,210,63,.4)}
#cust .sw input[type=color]{width:30px;height:26px;border:0;background:none;padding:0;cursor:pointer}
#cust select,#cust input[type=number]{background:#101828;color:#dceaff;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:5px 7px;font:inherit;font-size:12px}
#cust .row2{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#cust .foot{display:flex;gap:7px;padding:10px 14px;border-top:1px solid rgba(255,255,255,.1)}
#cust .foot .chip{flex:1;text-align:center;padding:9px 6px}
#cust .done{background:linear-gradient(180deg,#ffe46b,#ffb71b);color:#141022;border-color:#ffb71b}
#cust .hint{margin-top:4px;font-size:10.5px;color:#7ea6d6}
@media (max-width:700px),(max-aspect-ratio:1/1){#cust{top:auto;height:56%;width:100%;border-left:0;border-top:1px solid rgba(255,255,255,.14)}}
`;

export function createCustomizer({ getOutfit, setOutfit, onOpen, onClose, getPresetBase }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'cust';
  root.innerHTML = '<header><b>PERSONNALISER</b><button class="chip" data-act="close">Fermer ✕</button></header><div class="body"></div>' +
    '<div class="foot"><button class="chip" data-act="rand">🎲 Aléatoire</button><button class="chip" data-act="reset">↺ Réinitialiser</button><button class="chip done" data-act="close">Terminé</button></div>';
  document.body.appendChild(root);
  const body = root.querySelector('.body');
  let open = false;

  const change = (mut) => {
    const o = clone(getOutfit());
    mut(o);
    o.name = 'PERSO';
    setOutfit(o);
    render();
  };
  const set = (path, v) => change((o) => setPath(o, path, v));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  function title(t) { body.appendChild(el('h3', '', t)); }
  function label(t) { body.appendChild(el('div', 'lab', t)); }
  function chips(items, current, onPick) {
    const w = el('div', 'chips');
    for (const [id, name] of items) {
      const b = el('button', 'chip' + (id === current ? ' on' : ''), name);
      b.addEventListener('click', () => onPick(id));
      w.appendChild(b);
    }
    body.appendChild(w);
  }
  function swatches(lab, current, onPick) {
    label(lab);
    const w = el('div', 'sw');
    const cur = (current || '').toLowerCase();
    for (const p of PALETTE) {
      const b = el('button', p.hex.toLowerCase() === cur ? 'on' : '');
      b.style.background = p.hex; b.title = p.name;
      b.addEventListener('click', () => onPick(p.hex));
      w.appendChild(b);
    }
    const inp = el('input'); inp.type = 'color'; inp.value = /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#808080'; inp.title = 'Couleur libre';
    inp.addEventListener('change', () => onPick(inp.value));
    w.appendChild(inp);
    body.appendChild(w);
  }
  function toggle(lab, on, onPick) {
    const w = el('div', 'chips');
    const b = el('button', 'chip' + (on ? ' on' : ''), (on ? '✔ ' : '') + lab);
    b.addEventListener('click', () => onPick(!on));
    w.appendChild(b);
    body.appendChild(w);
  }
  function stickerPick(lab, path, o) {
    label(lab);
    const s = el('select');
    for (const k of STICKERS) { const op = el('option', '', STICKER_NAMES[k] || k); op.value = k; if (getPath(o, path) === k) op.selected = true; s.appendChild(op); }
    s.addEventListener('change', () => set(path, s.value));
    body.appendChild(s);
  }

  function render() {
    const keep = body.scrollTop;
    body.innerHTML = '';
    const o = getOutfit();

    title('Préréglages');
    chips(PRESETS.map((p, i) => [String(i), p.name]), o.name === 'PERSO' ? '' : String(PRESETS.findIndex((p) => p.name === o.name)), (i) => { setOutfit(clone(PRESETS[+i])); render(); });
    body.appendChild(el('div', 'hint', 'Choisis une base, puis change chaque pièce. Tout est gardé pour la prochaine fois.'));

    title('Skis');
    chips(SKI_SHAPES.map((s) => [s.id, s.name]), o.skis.shape, (id) => set('skis.shape', id));
    swatches('Dessus', o.skis.top, (c) => set('skis.top', c));
    swatches('Dessin / accent', o.skis.accent, (c) => set('skis.accent', c));
    toggle('Bâtons', o.poles, (v) => set('poles', v));

    title('Veste');
    label('Modèle (photos de référence)');
    chips(JACKET_DESIGNS.map((d) => [d.id, d.name]), o.jacket.design || 'plain', (id) => change((x) => { x.jacket.design = id; Object.assign(x.jacket, JACKET_DEFAULTS[id] || {}); }));
    const jd = o.jacket.design || 'plain';
    if (jd === 'plain') {
      swatches('Couleur', o.jacket.main, (c) => set('jacket.main', c));
      swatches('Bande de poitrine', o.jacket.panel, (c) => set('jacket.panel', c));
      swatches('Épaules, col, manchettes', o.jacket.accent, (c) => change((x) => { const chk = x.jacket.hemB !== x.jacket.accent; x.jacket.accent = c; if (!chk) x.jacket.hemB = c; }));
      toggle("Damier à l'ourlet", o.jacket.hemB !== o.jacket.accent, (v) => set('jacket.hemB', v ? (col(o.jacket.accent) === '#f2f4f8' ? '#171a21' : '#f2f4f8') : o.jacket.accent));
    } else if (jd === 'bib') {
      swatches('Veste et capuche', o.jacket.main, (c) => change((x) => { x.jacket.main = c; x.jacket.accent = c; x.jacket.hem = c; x.jacket.hemB = c; }));
      swatches('Dossard', o.jacket.panel, (c) => set('jacket.panel', c));
    } else if (jd === 'zip') {
      swatches('Couleur', o.jacket.main, (c) => change((x) => { x.jacket.main = c; x.jacket.panel = c; x.jacket.hem = c; x.jacket.hemB = c; }));
      swatches('Empiècement', o.jacket.c3, (c) => set('jacket.c3', c));
      swatches('Fermetures', o.jacket.accent, (c) => set('jacket.accent', c));
    } else if (jd === 'block') {
      swatches('Capuche et épaules', o.jacket.c4, (c) => change((x) => { x.jacket.c4 = c; x.jacket.main = c; }));
      swatches('Corps', o.jacket.c3, (c) => change((x) => { x.jacket.c3 = c; x.jacket.hem = c; x.jacket.hemB = c; }));
      swatches('Blocs de poitrine', o.jacket.panel, (c) => set('jacket.panel', c));
      swatches('Sangles et sac', o.jacket.accent, (c) => set('jacket.accent', c));
    } else if (jd === 'chevron') {
      swatches('Couleur', o.jacket.main, (c) => change((x) => { x.jacket.main = c; x.jacket.hem = c; x.jacket.hemB = c; }));
      swatches('Chevrons (fin du dégradé)', o.jacket.panel, (c) => change((x) => { x.jacket.panel = c; x.jacket.accent = c; }));
    }

    title('Pantalon');
    label('Modèle (photos de référence)');
    chips(PANTS_DESIGNS.map((d) => [d.id, d.name]), o.pants.design || 'plain', (id) => change((x) => { x.pants.design = id; Object.assign(x.pants, PANTS_DEFAULTS[id] || {}); }));
    const pd = o.pants.design || 'plain';
    if (pd === 'plain') {
      swatches('Couleur', o.pants.main, (c) => set('pants.main', c));
      swatches('Poches et bande latérale', o.pants.accent, (c) => set('pants.accent', c));
      swatches('Bas de jambe', o.pants.lower, (c) => change((x) => { const chk = x.pants.lowerB !== x.pants.lower; x.pants.lower = c; if (!chk) x.pants.lowerB = c; }));
      toggle('Damier en bas de jambe', o.pants.lowerB !== o.pants.lower, (v) => set('pants.lowerB', v ? (col(o.pants.lower) === '#f2f4f8' ? '#171a21' : '#f2f4f8') : o.pants.lower));
    } else if (pd === 'checker') {
      swatches('Couleur', o.pants.main, (c) => change((x) => { x.pants.main = c; x.pants.accent = c; x.pants.lower = c; }));
      swatches('Damier du bas', o.pants.lowerB, (c) => set('pants.lowerB', c));
    } else if (pd === 'block') {
      swatches('Face avant (cuisses)', o.pants.main, (c) => change((x) => { x.pants.main = c; x.pants.accent = c; }));
      swatches('Côtés', o.pants.c3, (c) => set('pants.c3', c));
      swatches('Bas de jambe', o.pants.lower, (c) => set('pants.lower', c));
      swatches('Manchette', o.pants.lowerB, (c) => set('pants.lowerB', c));
    } else if (pd === 'yard') {
      swatches('Couleur', o.pants.main, (c) => change((x) => { x.pants.main = c; x.pants.lower = c; x.pants.lowerB = c; }));
    }

    title('Sponsor (veste et pantalon)');
    chips(SPONSORS.map((s) => [s.id, s.name]), o.sponsor || 'none', (id) => set('sponsor', id));
    body.appendChild(el('div', 'hint', 'Le logo choisi est posé sur la poitrine, le dos, la manche et la cuisse.'));

    title('Gants et chaussures');
    swatches('Gants', o.gloves.main, (c) => set('gloves.main', c));
    swatches('Manchettes', o.gloves.cuff, (c) => set('gloves.cuff', c));
    swatches('Chaussures', o.boots.shell, (c) => set('boots.shell', c));
    swatches('Chaussures : accent', o.boots.accent, (c) => set('boots.accent', c));

    title('Casque, bonnet, masque');
    chips(['none', 'helmet', 'beanie'].map((k) => [k, HEAD_NAMES[k]]), o.head.type, (k) => set('head.type', k));
    if (o.head.type === 'helmet') {
      label('Casque');
      chips(HEAD_DESIGNS.map((d) => [d.id, d.id === 'redbull' ? 'Red Bull (argent et bleu)' : d.name]), o.head.design || 'plain', (id) => change((x) => { x.head.design = id; if (id === 'redbull') { x.head.main = '#b9bdc4'; x.head.accent = '#1c3d9c'; } }));
      swatches(o.head.design === 'redbull' ? 'Coque avant (argent)' : 'Casque', o.head.main, (c) => set('head.main', c));
      swatches(o.head.design === 'redbull' ? 'Coque arrière (bleu)' : 'Liseré et bande', o.head.accent, (c) => set('head.accent', c));
      swatches('Oreillettes', o.head.pad, (c) => set('head.pad', c));
    } else if (o.head.type === 'beanie') {
      swatches('Bonnet', o.head.a, (c) => change((x) => { const chk = x.head.b !== x.head.a; x.head.a = c; if (!chk) x.head.b = c; }));
      toggle('Damier', o.head.b !== o.head.a, (v) => set('head.b', v ? (col(o.head.a) === '#f2f4f8' ? '#171a21' : '#f2f4f8') : o.head.a));
      if (o.head.b !== o.head.a) swatches('Deuxième couleur du damier', o.head.b, (c) => set('head.b', c));
      swatches('Revers', o.head.cuff, (c) => set('head.cuff', c));
      toggle('Pompon', !!o.head.pom, (v) => set('head.pom', v));
    }
    label('Masque');
    chips(['none', 'on', 'up'].map((k) => [k, GOGGLE_NAMES[k]]), o.goggles.mode, (k) => set('goggles.mode', k));
    if (o.goggles.mode !== 'none') {
      swatches('Écran', o.goggles.lens, (c) => set('goggles.lens', c));
      swatches('Cadre', o.goggles.frame, (c) => set('goggles.frame', c));
      swatches('Élastique', o.goggles.strap, (c) => set('goggles.strap', c));
    }

    title('Autocollants');
    stickerPick('Poitrine', 'stickers.chest', o);
    stickerPick('Dos', 'stickers.back', o);
    stickerPick('Cuisse', 'stickers.thigh', o);
    if (o.head.type === 'helmet') stickerPick('Casque', 'stickers.helmet', o);
    label('Numéro (dossard)');
    const num = el('input'); num.type = 'number'; num.min = 0; num.max = 99; num.value = o.number;
    num.addEventListener('change', () => set('number', String(Math.max(0, Math.min(99, Math.round(+num.value || 0))))));
    body.appendChild(num);
    body.scrollTop = keep;
  }

  function randomize() {
    const rp = () => PALETTE[Math.floor(Math.random() * PALETTE.length)].hex;
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const base = [rp(), rp(), rp()];
    const dark = ['#171a21', '#222732', '#1c2f73', '#2a2f39'];
    const o = makeOutfit({
      name: 'PERSO',
      skis: { shape: pick(SKI_SHAPES).id, top: pick([...dark, '#f2f4f8', base[2]]), accent: base[0] },
      poles: Math.random() > 0.25,
      jacket: { main: base[0], panel: base[1], accent: pick([base[2], '#171a21']), hemB: base[2] },
      pants: { main: pick([base[2], pick(dark)]), accent: base[1], lower: base[0], lowerB: Math.random() > 0.5 ? '#f2f4f8' : base[0] },
      gloves: { main: pick([...dark, '#f2f4f8']), cuff: base[1] },
      boots: { shell: pick(dark), accent: base[0] },
      head: { type: pick(['helmet', 'beanie', 'beanie', 'none']), main: base[1], accent: base[0], pad: pick(dark), a: base[0], b: Math.random() > 0.5 ? '#f2f4f8' : base[0], cuff: base[2], pom: Math.random() > 0.5 },
      goggles: { mode: pick(['on', 'on', 'up', 'none']), frame: pick(dark), lens: pick(['#ffb300', '#4d86d8', '#d8dde8', '#2b2f3a', '#e9c93a']), strap: pick(dark) },
      stickers: { chest: pick(STICKERS), back: pick(STICKERS), thigh: pick(STICKERS), helmet: pick(STICKERS) },
      number: String(Math.floor(Math.random() * 99)),
      sponsor: pick(SPONSORS).id,
    });
    setOutfit(o);
    render();
  }

  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'close') api.close();
    else if (a.dataset.act === 'rand') randomize();
    else if (a.dataset.act === 'reset') { setOutfit(clone(getPresetBase())); render(); }
  });
  root.addEventListener('keydown', (e) => e.stopPropagation());   // les touches du jeu ne doivent pas s'activer ici

  const api = {
    get isOpen() { return open; },
    open() { open = true; render(); root.classList.add('on'); if (onOpen) onOpen(); },
    close() { open = false; root.classList.remove('on'); if (onClose) onClose(); },
    refresh() { if (open) render(); },
  };
  return api;
}
