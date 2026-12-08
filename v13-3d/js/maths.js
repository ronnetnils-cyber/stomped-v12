// Petits outils mathématiques et bruit, partagés par le jeu et les modules.
export const TAU = Math.PI * 2, PI = Math.PI, DEG = PI / 180;
export const clam = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clam(t, 0, 1); return t * t * (3 - 2 * t); };
export const wrapA = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
export const rnd = (a, b) => a + Math.random() * (b - a);
export const rndi = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const chance = (p) => Math.random() < p;
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const ease = (k, dt) => 1 - Math.exp(-k * dt);

export function h2(ix, iz) {
  let x = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul((iz | 0) + 0x3c6ef372, 0x165667b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
export function vn2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = h2(xi, zi), b = h2(xi + 1, zi), c = h2(xi, zi + 1), d = h2(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm2(x, z, o) {
  let v = 0, a = 0.5, w = 0;
  for (let i = 0; i < o; i++) { v += vn2(x, z) * a; w += a; x = x * 2.03 + 17.1; z = z * 2.03 + 3.7; a *= 0.5; }
  return v / w;
}
export function rid2(x, z, o) {
  let v = 0, a = 0.55, w = 0;
  for (let i = 0; i < o; i++) { const k = 1 - Math.abs(vn2(x, z)); v += k * k * a; w += a; x = x * 2.1 + 5.3; z = z * 2.1 + 1.9; a *= 0.48; }
  return v / w;
}
