// V10 : obstacles solides du décor (troncs, rochers, souches, arbres couchés, poteaux) et feuillage des sapins.
// Mathématiques pures (testables avec Node) : le jeu s'en sert au sol ET en l'air, avec un balayage entre deux images
// pour qu'aucune vitesse ne permette de traverser un objet.
//
// Repère : x = travers, s = distance le long de la pente (s = -z), y = hauteur. Le skieur est un cylindre
// de rayon BODY_R, de hauteur BODY_H, dont les pieds sont en yFeet.
export const BODY_R = 0.34, BODY_H = 1.6;

// o = { k, x, s, r, y0, h }  k : 'trunk' (cylindre plein) | 'rock' (dôme) | 'log' (capsule couchée : dx, ds, half, r, top)
export function hit(o, x, s, yFeet) {
  if (o.k === 'log') {
    if (yFeet >= o.y0 + o.top) return false;
    const px = x - o.x, ps = s - o.s;
    const along = Math.max(-o.half, Math.min(o.half, px * o.dx + ps * o.ds));
    return Math.hypot(px - along * o.dx, ps - along * o.ds) < o.r + BODY_R;
  }
  const top = o.y0 + o.h;
  if (yFeet >= top || yFeet + BODY_H <= o.y0) return false;
  const d = Math.hypot(x - o.x, s - o.s);
  if (o.k === 'rock') {
    const u = Math.max(0, (Math.max(yFeet, o.y0) - o.y0) / o.h);          // un dôme : plus on est haut, plus il est étroit
    return d < o.r * Math.sqrt(Math.max(0, 1 - u * u)) + BODY_R;
  }
  return d < o.r + BODY_R;
}

// Premier obstacle touché au point (x, s, yFeet) ; terrainY(x, s) donne la hauteur du sol sous un obstacle (y0 est lu paresseusement).
export function firstHit(list, x, s, yFeet) {
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (Math.abs(o.s - s) > (o.half || 0) + o.r + 1.2 || Math.abs(o.x - x) > (o.half || 0) + o.r + 1.2) continue;
    if (hit(o, x, s, yFeet)) return o;
  }
  return null;
}

// Balayage du segment (x0, s0, y0) -> (x1, s1, y1) par pas de 0,25 m : même un déplacement de 1 m par image ne saute rien.
export function sweepHit(list, x0, s0, y0, x1, s1, y1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, s1 - s0) / 0.25));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const o = firstHit(list, x0 + (x1 - x0) * t, s0 + (s1 - s0) * t, y0 + (y1 - y0) * t);
    if (o) return o;
  }
  return null;
}

// Feuillage d'un sapin : cône dont le rayon décroît du bas des branches (fb) au sommet (fh). tree = { x, s, y0, fh, fr, fb }.
// Renvoie l'intensité (0..1) avec laquelle le skieur frôle ou traverse les branches, 0 s'il ne les touche pas.
export function foliageTouch(tree, x, s, yFeet) {
  const d = Math.hypot(x - tree.x, s - tree.s);
  if (d > tree.fr + BODY_R) return 0;
  let best = 0;
  for (let k = 0; k <= 4; k++) {                                          // 5 hauteurs du corps, des pieds à la tête
    const y = yFeet + (BODY_H * k) / 4 - tree.y0;
    if (y < tree.fb || y > tree.fh) continue;
    const rad = tree.fr * (1 - (y - tree.fb) / (tree.fh - tree.fb));
    const v = (rad + BODY_R * 0.6 - d) / (rad + BODY_R * 0.6);
    if (v > best) best = v;
  }
  return Math.max(0, Math.min(1, best * 1.6));
}
