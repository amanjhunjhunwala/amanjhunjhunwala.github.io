// A synthetic RGB-D scan of a room. The slider moves a plane through the scan;
// behind it, every point has been given a meaning.
import { C, stage, reduced, rng } from './stage.js';

const root = document.querySelector('[data-room]');
const canvas = root.querySelector('canvas');
const slider = root.querySelector('input');
const KIND = [
  ['floor', '#c3cfcb'], ['wall', '#94a6a1'], ['table', '#eebb00'], ['chair', C.magenta],
  ['sofa', C.cyan], ['shelf', '#2a49c9'], ['plant', '#1c9a52'], ['lamp', '#ee4b2b'],
];
const r = rng(4), pts = [];

const noise = () => (r() + r() - 1) * 0.018;
const add = (k, x, y, z) => pts.push(k, x + noise(), y + noise(), z + noise());
// Sample the visible faces of a box: x, y on the floor, z up.
function box(k, x, y, z, w, d, h, density = 420) {
  const faces = [[w, d, (a, b) => [x + a * w, y + b * d, z + h]], [w, h, (a, b) => [x + a * w, y, z + b * h]], [w, h, (a, b) => [x + a * w, y + d, z + b * h]],
    [d, h, (a, b) => [x, y + a * d, z + b * h]], [d, h, (a, b) => [x + w, y + a * d, z + b * h]]];
  for (const [p, q, f] of faces) for (let i = p * q * density * 1.8; i > r(); i--) add(k, ...f(r(), r()));
}
function chair(x, y, flip) {
  box(3, x, y, 0.42, 0.46, 0.46, 0.05, 900);
  box(3, x, flip ? y + 0.42 : y, 0.47, 0.46, 0.04, 0.5, 700);
  for (const [a, b] of [[0, 0], [0.42, 0], [0, 0.42], [0.42, 0.42]]) box(3, x + a, y + b, 0, 0.04, 0.04, 0.42, 900);
}

for (let i = 0; i < 8000; i++) add(0, r() * 5 - 2.5, r() * 4 - 2, 0);
for (let i = 0; i < 5200; i++) add(1, r() * 5 - 2.5, 2, r() * 2.4);
for (let i = 0; i < 4200; i++) add(1, -2.5, r() * 4 - 2, r() * 2.4);
box(2, -0.75, -0.55, 0.72, 1.5, 0.85, 0.05, 900);
for (const [a, b] of [[0, 0], [1.44, 0], [0, 0.79], [1.44, 0.79]]) box(2, -0.75 + a, -0.55 + b, 0, 0.06, 0.06, 0.72, 900);
chair(-0.55, -1.12, false); chair(0.2, -1.12, false); chair(-0.2, 0.42, true);
box(4, -2.4, -1.3, 0.1, 0.8, 1.9, 0.34); box(4, -2.45, -1.3, 0.44, 0.22, 1.9, 0.42);
box(4, -2.4, -1.45, 0.1, 0.85, 0.18, 0.52); box(4, -2.4, 0.6, 0.1, 0.85, 0.18, 0.52);
for (let i = 0; i < 5; i++) box(5, 0.7, 1.62, 0.05 + i * 0.42, 1.35, 0.33, 0.03, 700);
box(5, 0.7, 1.62, 0, 0.03, 0.33, 1.78, 500); box(5, 2.03, 1.62, 0, 0.03, 0.33, 1.78, 500);
for (let i = 0; i < 24; i++) { const s = i % 4; box(5, 0.75 + r() * 1.15, 1.67, 0.08 + s * 0.42, 0.05 + r() * 0.05, 0.22, 0.2 + r() * 0.13, 500); }
for (let i = 0; i < 2600; i++) { const a = r() * 6.28, b = Math.acos(2 * r() - 1), q = 0.42 * (0.55 + 0.45 * Math.abs(Math.sin(a * 5 + b * 4))); add(6, 2.05 + q * Math.sin(b) * Math.cos(a), -1.3 + q * Math.sin(b) * Math.sin(a), 0.98 + q * 1.15 * Math.cos(b)); }
for (let i = 0; i < 420; i++) { const a = r() * 6.28, z = r() * 0.4; add(6, 2.05 + (0.15 + z * 0.12) * Math.cos(a), -1.3 + (0.15 + z * 0.12) * Math.sin(a), z); }
for (let i = 0; i < 700; i++) { const a = r() * 6.28, z = r(); add(7, -1.95 + (0.24 - z * 0.1) * Math.cos(a), 1.5 + (0.24 - z * 0.1) * Math.sin(a), 1.35 + z * 0.3); }
for (let i = 0; i < 260; i++) add(7, -1.95, 1.5, r() * 1.35);

const data = new Float32Array(pts), N = data.length / 4;
const mid = KIND.map((_, k) => {
  const m = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) if (data[i * 4] === k) { m[3]++; for (let j = 0; j < 3; j++) m[j] += data[i * 4 + 1 + j]; }
  return m.slice(0, 3).map(v => v / m[3]);
});
mid[6][2] = 1.55; mid[7][2] = 1.8; mid[5][2] = 1.95; mid[2][2] = 0.95; mid[4][2] = 1.05; mid[3] = [0.45, -1.1, 1.12];

const pack = hex => (255 << 24) | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16);
const TINT = KIND.map(k => pack(k[1])), EDGE = pack(C.ink);
let img, px, depth, bw, bh, ratio, yaw = reduced ? -0.72 : -0.2, intro = reduced ? 1 : 0, ready = false;
if (reduced) slider.value = 100;

const s = stage(canvas, {
  resize(w, h, dpr) {
    ratio = dpr; bw = canvas.width; bh = canvas.height;
    img = new ImageData(bw, bh);
    px = new Uint32Array(img.data.buffer);
    depth = new Float32Array(bw * bh);
  },
  seen() { ready = true; },
  frame(ctx, w, h, dt) {
    if (ready && intro < 1) {
      intro = Math.min(1, intro + dt / 5);
      const e = intro * intro * (3 - 2 * intro);
      slider.value = e * 100;
      yaw = -0.2 - e * 0.52;
    }
    const cut = -2.8 + (slider.value / 100) * 5.6;
    const f = Math.min(bw * 0.98, bh * 1.42), sy = Math.sin(yaw), cyaw = Math.cos(yaw), tilt = 0.5, st = Math.sin(tilt), ct = Math.cos(tilt);
    const project = (x, y, z) => {
      const X = x * cyaw - y * sy, Y = x * sy + y * cyaw, Z = z - 0.95;
      const d = Y * ct - Z * st + 7.1;
      return [bw / 2 + X / d * f, bh * 0.46 - (Z * ct + Y * st) / d * f, d];
    };
    px.fill(0);
    depth.fill(1e9);
    for (let i = 0; i < N; i++) {
      const o = i * 4, k = data[o], x = data[o + 1];
      const [u, v, d] = project(x, data[o + 2], data[o + 3]);
      let c;
      if (x < cut - 0.05) c = TINT[k];
      else if (x < cut + 0.05 && slider.value > 0 && slider.value < 100) c = EDGE;
      else { const g = Math.max(40, Math.min(190, (d - 4.6) * 44)) | 0; c = (255 << 24) | ((g + 12) << 16) | ((g + 12) << 8) | g; }
      const q = Math.max(1, Math.round(ratio * 13 / d));
      for (let b = v | 0; b < (v | 0) + q; b++) for (let a = u | 0; a < (u | 0) + q; a++) {
        if (a < 0 || b < 0 || a >= bw || b >= bh) continue;
        const j = b * bw + a;
        if (d < depth[j]) { depth[j] = d; px[j] = c; }
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.font = '700 15px Overpass, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = C.free;
    ctx.fillStyle = C.ink;
    mid.forEach((m, k) => {
      if (k < 2 || m[0] > cut) return;
      const [u, v] = project(...m);
      ctx.strokeText(KIND[k][0], u / ratio, v / ratio);
      ctx.fillText(KIND[k][0], u / ratio, v / ratio);
    });
    return ready && intro < 1;
  },
});

slider.addEventListener('input', () => { intro = 1; s.wake(); });
let grab = null;
canvas.addEventListener('pointerdown', e => { grab = e.clientX; intro = 1; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (grab === null) return;
  yaw = Math.max(-1.6, Math.min(0.25, yaw + (e.clientX - grab) * 0.006));
  grab = e.clientX;
  s.wake();
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { grab = null; });
