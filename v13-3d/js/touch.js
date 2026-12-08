// Contrôles tactiles téléphone + éditeur d'emplacement / taille / opacité (V12)
// Roue gauche (sol = ZQSD, air/rail = Flèches avec coup sec vs maintien),
// bouton POP à droite (saut au relâchement), boutons Grab à droite, sauvegarde localStorage.

const STORE_KEY = 'stomped8d_touch_cfg_v1';

const DEFAULT_LAYOUT = {
  stick: { label: 'ROUE GAUCHE', x: 0.16, y: 0.74, scale: 1.0, alpha: 0.88 },
  pop:   { label: 'BOUTON POP',  x: 0.86, y: 0.78, scale: 1.0, alpha: 0.92 },
  mute:  { label: 'GRAB MUTE',   x: 0.73, y: 0.68, scale: 0.92, alpha: 0.85 },
  nose:  { label: 'GRAB NOSE',   x: 0.85, y: 0.56, scale: 0.92, alpha: 0.85 },
  tail:  { label: 'GRAB TAIL',   x: 0.73, y: 0.86, scale: 0.92, alpha: 0.85 },
  japan: { label: 'GRAB JAPAN',  x: 0.91, y: 0.42, scale: 0.88, alpha: 0.82 },
};

const GRAB_LABELS = { mute: 'MUTE', nose: 'NOSE', tail: 'TAIL', japan: 'JAPAN' };

function cloneDefault() {
  const layout = {};
  for (const [k, v] of Object.entries(DEFAULT_LAYOUT)) layout[k] = { ...v };
  return { forceShow: false, layout };
}

function loadCfg() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw);
    const cfg = cloneDefault();
    cfg.forceShow = !!parsed.forceShow;
    if (parsed.layout) {
      for (const k of Object.keys(cfg.layout)) {
        if (parsed.layout[k]) Object.assign(cfg.layout[k], parsed.layout[k]);
      }
    }
    return cfg;
  } catch {
    return cloneDefault();
  }
}

function saveCfg(cfg) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch {}
}

export function createTouchControls({ IN, ARROW_LOG, onSyncArrows, isPlaying, onEdgeTap }) {
  const cfg = loadCfg();
  const isTouchDevice = () =>
    cfg.forceShow ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    ('ontouchstart' in window) ||
    navigator.maxTouchPoints > 0 ||
    new URLSearchParams(location.search).has('touch');

  // --- CSS ---
  const style = document.createElement('style');
  style.textContent = `
    #touchUI{position:fixed;inset:0;z-index:6;pointer-events:none;display:none;touch-action:none;user-select:none;-webkit-user-select:none}
    #touchUI.on{display:block}
    #touchUI.edit{z-index:25;pointer-events:auto;background:rgba(5,9,20,.58);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
    .tctrl{position:fixed;transform:translate(-50%,-50%);pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;transition:box-shadow .12s ease}
    #touchUI.edit .tctrl{cursor:grab;outline:2px dashed rgba(255,255,255,.35);outline-offset:4px}
    #touchUI.edit .tctrl.sel{outline:2.5px solid #ffd23f;box-shadow:0 0 24px rgba(255,210,63,.45)}

    .twheel{width:136px;height:136px;border-radius:50%;background:radial-gradient(circle,rgba(14,22,42,.42) 0%,rgba(8,14,28,.72) 100%);
      border:2px solid rgba(255,255,255,.26);box-shadow:0 8px 28px rgba(0,0,0,.45),inset 0 0 18px rgba(56,189,248,.12)}
    .twheel-ring{position:absolute;inset:12px;border-radius:50%;border:1px dashed rgba(255,255,255,.16);pointer-events:none}
    .twheel-cross{position:absolute;inset:0;pointer-events:none}
    .twheel-cross::before,.twheel-cross::after{content:'';position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}
    .twheel-cross::before{width:68%;height:1px;background:rgba(255,255,255,.10)}
    .twheel-cross::after{width:2px;height:82%;background:rgba(255,255,255,.32);border-radius:2px}
    .tpuck{width:54px;height:54px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffffff,#9fc5ee 65%,#38bdf8 100%);
      border:2px solid rgba(255,255,255,.85);box-shadow:0 4px 16px rgba(0,0,0,.55);pointer-events:none;will-change:transform}

    .tpop{width:88px;height:88px;border-radius:50%;background:linear-gradient(160deg,rgba(255,220,80,.92),rgba(255,148,28,.90));
      border:2.5px solid rgba(255,255,255,.78);color:#141022;font-weight:900;font-style:italic;font-size:19px;letter-spacing:.8px;
      box-shadow:0 6px 22px rgba(0,0,0,.48),inset 0 2px 6px rgba(255,255,255,.55)}
    .tpop.act{transform:translate(-50%,-50%) scale(.92)!important;filter:brightness(1.12);box-shadow:0 0 24px rgba(255,210,63,.75)}

    .tgrab{width:56px;height:56px;border-radius:50%;background:linear-gradient(160deg,rgba(17,27,48,.86),rgba(9,14,28,.92));
      border:1.8px solid rgba(140,200,255,.45);color:#eef4ff;font-weight:900;font-style:italic;font-size:10.5px;letter-spacing:.4px;
      box-shadow:0 5px 16px rgba(0,0,0,.45)}
    .tgrab.act{background:linear-gradient(160deg,#38bdf8,#1d4ed8);border-color:#fff;color:#fff;box-shadow:0 0 18px rgba(56,189,248,.75)}

    #touchEdBar{position:fixed;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:26;
      width:min(360px,calc(100% - 24px));padding:12px 14px;border-radius:16px;
      background:linear-gradient(165deg,rgba(11,17,32,.95),rgba(7,11,22,.97));border:1px solid rgba(255,255,255,.18);
      box-shadow:0 16px 44px rgba(0,0,0,.65);display:none;color:#eef4ff;font-size:12px}
    #touchEdBar.on{display:block}
    #touchEdBar .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
    #touchEdBar .hd b{font-size:13px;font-style:italic;color:#ffd23f;letter-spacing:.4px}
    #touchEdBar .hd span{font-size:10.5px;color:#9fc5ee}
    #touchEdBar .slrow{display:grid;grid-template-columns:68px 1fr 40px;align-items:center;gap:8px;margin:6px 0}
    #touchEdBar input[type=range]{width:100%;accent-color:#ffd23f}
    #touchEdBar .chk{display:flex;align-items:center;gap:7px;margin:8px 0 6px;font-size:11px;color:#cbdcf0;cursor:pointer}
    #touchEdBar .btns{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
    #touchEdBar button{border:0;border-radius:10px;padding:8px;font:inherit;font-weight:900;font-style:italic;cursor:pointer}
    #touchEdBar .rst{background:rgba(255,255,255,.12);color:#eef4ff}
    #touchEdBar .done{background:linear-gradient(180deg,#ffe46b,#ffb71b);color:#141022}
  `;
  document.head.appendChild(style);

  // --- DOM ---
  const root = document.createElement('div');
  root.id = 'touchUI';

  // Roue gauche
  const wheelEl = document.createElement('div');
  wheelEl.className = 'tctrl twheel';
  wheelEl.innerHTML = '<div class="twheel-ring"></div><div class="twheel-cross"></div><div class="tpuck" id="tPuck"></div>';
  root.appendChild(wheelEl);
  const puckEl = wheelEl.querySelector('#tPuck');

  // Bouton POP
  const popEl = document.createElement('div');
  popEl.className = 'tctrl tpop';
  popEl.textContent = 'POP';
  root.appendChild(popEl);

  // Boutons Grab
  const grabEls = {};
  for (const id of Object.keys(GRAB_LABELS)) {
    const el = document.createElement('div');
    el.className = 'tctrl tgrab';
    el.textContent = GRAB_LABELS[id];
    root.appendChild(el);
    grabEls[id] = el;
  }

  // Barre d'édition
  const edBar = document.createElement('div');
  edBar.id = 'touchEdBar';
  edBar.innerHTML = `
    <div class="hd"><b id="tEdName">ROUE GAUCHE</b><span>Glisse pour déplacer</span></div>
    <div class="slrow"><span>Taille</span><input id="tEdSize" type="range" min="0.6" max="1.6" step="0.05"><b id="tEdSizeV">100%</b></div>
    <div class="slrow"><span>Opacité</span><input id="tEdAlpha" type="range" min="0.25" max="1" step="0.05"><b id="tEdAlphaV">90%</b></div>
    <label class="chk"><input id="tEdForce" type="checkbox"> Afficher aussi sur PC</label>
    <div class="btns"><button class="rst" id="tEdRst">RÉINITIALISER</button><button class="done" id="tEdDone">TERMINÉ</button></div>
  `;
  document.body.appendChild(root);
  document.body.appendChild(edBar);

  const ctrlMap = { stick: wheelEl, pop: popEl, ...grabEls };
  let editing = false;
  let selectedId = 'stick';
  let edDrag = null;
  let onCloseCb = null;

  // --- État temps réel des contrôles ---
  const stickState = { ptrId: null, nx: 0, ny: 0, prevArrows: { l: false, r: false, u: false, d: false }, pendDir: null, pendT: 0, pendTimer: null };
  let popPtrId = null;
  const activeGrabs = new Map(); // pointerId -> grabId

  function commitAirArrows(cur) {
    const now = performance.now();
    for (const k of ['l', 'r', 'u', 'd']) {
      if (cur[k] && !stickState.prevArrows[k]) {
        ARROW_LOG[k].down = now;
        ARROW_LOG[k].up = 0;
        if (onEdgeTap) onEdgeTap(k);
      } else if (!cur[k] && stickState.prevArrows[k]) {
        ARROW_LOG[k].up = now;
      }
      stickState.prevArrows[k] = cur[k];
    }
    if (onSyncArrows) onSyncArrows(cur);
  }

  function applyLayout() {
    const w = window.innerWidth, h = window.innerHeight;
    for (const [id, el] of Object.entries(ctrlMap)) {
      const c = cfg.layout[id];
      el.style.left = Math.round(c.x * w) + 'px';
      el.style.top = Math.round(c.y * h) + 'px';
      el.style.transform = `translate(-50%,-50%) scale(${c.scale})`;
      el.style.opacity = String(c.alpha);
      el.classList.toggle('sel', editing && id === selectedId);
    }
  }

  function updateVisibility() {
    const show = editing || (isPlaying() && isTouchDevice());
    root.classList.toggle('on', show);
    root.classList.toggle('edit', editing);
    edBar.classList.toggle('on', editing);
    if (show) applyLayout();
  }

  function clearInputs() {
    stickState.ptrId = null;
    stickState.nx = 0;
    stickState.ny = 0;
    if (stickState.pendTimer) { clearTimeout(stickState.pendTimer); stickState.pendTimer = null; }
    stickState.pendDir = null;
    puckEl.style.transform = 'translate(0px,0px)';
    const now = performance.now();
    for (const k of ['l', 'r', 'u', 'd']) {
      if (stickState.prevArrows[k]) ARROW_LOG[k].up = now;
      stickState.prevArrows[k] = false;
    }
    IN.touchSteer = 0;
    IN.touchPitch = 0;
    IN.touchJumpHeld = false;
    popPtrId = null;
    popEl.classList.remove('act');
    activeGrabs.clear();
    IN.touchGrab = null;
    for (const el of Object.values(grabEls)) el.classList.remove('act');
    if (onSyncArrows) onSyncArrows(stickState.prevArrows);
  }

  function updateStickFromPoint(clientX, clientY) {
    const rect = wheelEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx, dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
    const sc = cfg.layout.stick.scale || 1;
    puckEl.style.transform = `translate(${(dx / sc).toFixed(1)}px,${(dy / sc).toFixed(1)}px)`;

    let nx = dx / maxR, ny = dy / maxR;
    const mag = Math.hypot(nx, ny);
    if (mag < 0.16) { nx = 0; ny = 0; }
    stickState.nx = nx;
    stickState.ny = ny;

    // AU SOL : roue divisée gauche/droite (trait vertical) — descendre un peu en tournant ne freine PAS les skis !
    // Frein uniquement si pouce franchement tout en bas au centre ; Tuck tout en haut (avec léger virage doux).
    const isTopTuck = ny < -0.68 && Math.abs(nx) < 0.55;
    const isBotBrake = ny > 0.74 && Math.abs(nx) < 0.34;
    IN.touchSteer = isTopTuck ? nx * 0.45 : nx;
    IN.touchPitch = isTopTuck ? -1 : isBotBrake ? 1 : 0;

    // EN L'AIR : valide la direction finale (délai anti-faux-départ 55 ms pour ne pas lancer Front si on frôle le haut avant d'envoyer en bas)
    const cur = {
      l: mag >= 0.44 && nx < -0.38,
      r: mag >= 0.44 && nx > 0.38,
      u: mag >= 0.44 && ny < -0.38,
      d: mag >= 0.44 && ny > 0.38,
    };
    const anyCur = cur.l || cur.r || cur.u || cur.d;
    const anyPrev = stickState.prevArrows.l || stickState.prevArrows.r || stickState.prevArrows.u || stickState.prevArrows.d;
    if (!anyCur) {
      if (stickState.pendTimer) { clearTimeout(stickState.pendTimer); stickState.pendTimer = null; stickState.pendDir = null; }
      if (anyPrev) commitAirArrows(cur);
    } else if (!anyPrev) {
      stickState.pendDir = cur;
      if (stickState.pendTimer) clearTimeout(stickState.pendTimer);
      stickState.pendTimer = setTimeout(() => {
        stickState.pendTimer = null;
        if (stickState.pendDir && stickState.ptrId !== null) {
          commitAirArrows(stickState.pendDir);
          stickState.pendDir = null;
        }
      }, 55);
    } else {
      commitAirArrows(cur);
    }
  }

  // --- Événements de jeu & édition ---
  function bindCtrl(id, el) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (editing) {
        selectEdit(id);
        const w = window.innerWidth, h = window.innerHeight;
        edDrag = { id, ptrId: e.pointerId, sx: e.clientX, sy: e.clientY, ox: cfg.layout[id].x * w, oy: cfg.layout[id].y * h };
        try { el.setPointerCapture(e.pointerId); } catch {}
        return;
      }
      if (!isPlaying()) return;
      try { el.setPointerCapture(e.pointerId); } catch {}
      if (id === 'stick') {
        stickState.ptrId = e.pointerId;
        updateStickFromPoint(e.clientX, e.clientY);
      } else if (id === 'pop') {
        popPtrId = e.pointerId;
        IN.touchJumpHeld = true;
        IN.jumpPressed = true;
        popEl.classList.add('act');
      } else {
        activeGrabs.set(e.pointerId, id);
        IN.touchGrab = id;
        el.classList.add('act');
      }
    }, { passive: false });

    el.addEventListener('pointermove', (e) => {
      if (editing) {
        if (!edDrag || edDrag.id !== id || edDrag.ptrId !== e.pointerId) return;
        e.preventDefault();
        const w = window.innerWidth, h = window.innerHeight;
        cfg.layout[id].x = Math.min(0.95, Math.max(0.05, (edDrag.ox + e.clientX - edDrag.sx) / w));
        cfg.layout[id].y = Math.min(0.94, Math.max(0.08, (edDrag.oy + e.clientY - edDrag.sy) / h));
        applyLayout();
        return;
      }
      if (id === 'stick' && stickState.ptrId === e.pointerId) {
        e.preventDefault();
        updateStickFromPoint(e.clientX, e.clientY);
      }
    }, { passive: false });

    const onUp = (e) => {
      if (editing) {
        if (edDrag && edDrag.id === id && edDrag.ptrId === e.pointerId) { edDrag = null; saveCfg(cfg); }
        return;
      }
      if (id === 'stick' && stickState.ptrId === e.pointerId) {
        if (stickState.pendTimer) {
          clearTimeout(stickState.pendTimer);
          stickState.pendTimer = null;
          if (stickState.pendDir) { commitAirArrows(stickState.pendDir); stickState.pendDir = null; }
        }
        stickState.ptrId = null;
        stickState.nx = 0; stickState.ny = 0;
        IN.touchSteer = 0; IN.touchPitch = 0;
        puckEl.style.transform = 'translate(0px,0px)';
        commitAirArrows({ l: false, r: false, u: false, d: false });
      } else if (id === 'pop' && popPtrId === e.pointerId) {
        popPtrId = null;
        IN.touchJumpHeld = false;
        IN.jumpReleased = true; // Quand tu lâches POP, ça saute !
        popEl.classList.remove('act');
      } else if (activeGrabs.get(e.pointerId) === id) {
        activeGrabs.delete(e.pointerId);
        el.classList.remove('act');
        const last = Array.from(activeGrabs.values()).pop() || null;
        IN.touchGrab = last;
      }
    };
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }

  for (const [id, el] of Object.entries(ctrlMap)) bindCtrl(id, el);

  // --- Éditeur UI ---
  const edName = edBar.querySelector('#tEdName');
  const edSize = edBar.querySelector('#tEdSize');
  const edSizeV = edBar.querySelector('#tEdSizeV');
  const edAlpha = edBar.querySelector('#tEdAlpha');
  const edAlphaV = edBar.querySelector('#tEdAlphaV');
  const edForce = edBar.querySelector('#tEdForce');

  function selectEdit(id) {
    selectedId = id;
    const c = cfg.layout[id];
    edName.textContent = c.label;
    edSize.value = String(c.scale);
    edSizeV.textContent = Math.round(c.scale * 100) + '%';
    edAlpha.value = String(c.alpha);
    edAlphaV.textContent = Math.round(c.alpha * 100) + '%';
    edForce.checked = !!cfg.forceShow;
    applyLayout();
  }

  edSize.addEventListener('input', () => {
    const v = parseFloat(edSize.value);
    cfg.layout[selectedId].scale = v;
    edSizeV.textContent = Math.round(v * 100) + '%';
    applyLayout();
    saveCfg(cfg);
  });
  edAlpha.addEventListener('input', () => {
    const v = parseFloat(edAlpha.value);
    cfg.layout[selectedId].alpha = v;
    edAlphaV.textContent = Math.round(v * 100) + '%';
    applyLayout();
    saveCfg(cfg);
  });
  edForce.addEventListener('change', () => {
    cfg.forceShow = edForce.checked;
    saveCfg(cfg);
  });
  edBar.querySelector('#tEdRst').addEventListener('click', () => {
    const fresh = cloneDefault();
    cfg.layout = fresh.layout;
    cfg.forceShow = fresh.forceShow;
    saveCfg(cfg);
    selectEdit(selectedId);
  });
  edBar.querySelector('#tEdDone').addEventListener('click', () => {
    closeEditor();
  });

  function openEditor(onClose) {
    onCloseCb = onClose || null;
    editing = true;
    clearInputs();
    updateVisibility();
    selectEdit(selectedId);
  }
  function closeEditor() {
    editing = false;
    edDrag = null;
    saveCfg(cfg);
    updateVisibility();
    if (onCloseCb) { const cb = onCloseCb; onCloseCb = null; cb(); }
  }

  window.addEventListener('resize', applyLayout);

  return {
    updateVisibility,
    clearInputs,
    openEditor,
    closeEditor,
    get isEditing() { return editing; },
    get arrows() { return stickState.prevArrows; },
  };
}
