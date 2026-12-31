// Building an occupancy map from ultrasonic sensors. Each ping says how far the
// nearest thing is, but not in which direction, so one echo is only an arc.
// The map comes from piling up evidence as the car moves.
import { C, stage, reduced } from './stage.js';

const root = document.querySelector('[data-sonar]');
const canvas = root.querySelector('canvas');
const truthBtn = root.querySelector('[data-truth]');
const RES = 0.13, RANGE = 4.4, CONE = 0.62, LEN = 4.5, WID = 1.9;
const HOME = { x: 2.9, y: 5.35, a: 0 };

// The real world, which the car never gets to read directly.
const boxes = [
  [0.7, 0.1, 1.9, 4.0], [3.2, 0.2, 1.9, 3.7], [8.2, 0.1, 1.9, 4.0], [13.3, 0.25, 1.9, 3.8], [16, 0.1, 1.9, 4],
  [1.5, 7.3, 4.4, 1.9], [11.2, 7.5, 4.3, 1.9],
];
const posts = [[11.6, 2.9, 0.32], [7.6, 7.7, 0.28], [9.2, 7.7, 0.28], [16.6, 5.6, 0.35]];
const solid = [];
for (const [x, y, w, h] of boxes) for (let i = 0, p = 2 * (w + h); i < p; i += 0.05)
  solid.push(i < w ? [x + i, y] : i < w + h ? [x + w, y + i - w] : i < 2 * w + h ? [x + 2 * w + h - i, y + h] : [x, y + p - i]);
for (const [x, y, q] of posts) for (let a = 0; a < 6.28; a += 0.12) solid.push([x + q * Math.cos(a), y + q * Math.sin(a)]);

// Twelve sensors around the bumpers: [forward, sideways, facing].
const F = LEN / 2, S = WID / 2;
const sensors = [[F, 0.3, 0.1], [F, -0.3, -0.1], [F - 0.1, 0.75, 0.6], [F - 0.1, -0.75, -0.6], [F - 0.7, S, 1.57], [F - 0.7, -S, -1.57]]
  .flatMap(([x, y, a]) => [[x, y, a], [-x, y, Math.PI - a]]);

const X = 19, Y = 10.4, cols = Math.ceil(X / RES), rows = Math.ceil(Y / RES);
const odds = new Float32Array(cols * rows), known = new Uint8Array(cols * rows);
const tile = document.createElement('canvas');
tile.width = cols; tile.height = rows;
const tctx = tile.getContext('2d'), img = tctx.createImageData(cols, rows);

let ready = reduced, car, target, tour, echoes, since, truth = false, k = 50, ox = 0, oy = 0;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function ping() {
  echoes = [];
  const c = Math.cos(car.a), s = Math.sin(car.a);
  for (const [fx, fy, fa] of sensors) {
    const px = car.x + fx * c - fy * s, py = car.y + fx * s + fy * c, face = car.a + fa;
    let d = RANGE;
    for (const [x, y] of solid) {
      const r = Math.hypot(x - px, y - py);
      if (r < d && Math.abs(wrap(Math.atan2(y - py, x - px) - face)) < CONE) d = r;
    }
    echoes.push([px, py, face, d]);
    const x0 = Math.max(0, Math.floor((px - d - 0.2) / RES)), x1 = Math.min(cols - 1, Math.ceil((px + d + 0.2) / RES));
    const y0 = Math.max(0, Math.floor((py - d - 0.2) / RES)), y1 = Math.min(rows - 1, Math.ceil((py + d + 0.2) / RES));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) * RES - px, dy = (y + 0.5) * RES - py, r = Math.hypot(dx, dy);
      if (r > d + 0.14 || Math.abs(wrap(Math.atan2(dy, dx) - face)) > CONE) continue;
      const i = y * cols + x;
      // Inside the echo is empty. On the echo, something is, somewhere.
      if (r < d - 0.14) { odds[i] = Math.max(-3, odds[i] - 0.42); known[i] = 1; }
      else if (d < RANGE) { odds[i] = Math.min(3.5, odds[i] + 0.34); known[i] = 1; }
    }
  }
}

function blocked(p) {
  const c = Math.cos(p.a), s = Math.sin(p.a);
  return solid.some(([x, y]) => {
    const dx = x - p.x, dy = y - p.y;
    return Math.abs(dx * c + dy * s) < F + 0.12 && Math.abs(-dx * s + dy * c) < S + 0.12;
  });
}

function drive(dt) {
  const dx = target.x - car.x, dy = target.y - car.y, far = Math.hypot(dx, dy);
  if (far < 0.25) { target = null; return; }
  const off = wrap(Math.atan2(dy, dx) - car.a), back = Math.abs(off) > Math.PI / 2;
  const turn = back ? wrap(off + Math.PI) : off, v = 2.6 * Math.min(1, far + 0.2);
  // It steers like a car: no turning without rolling.
  const rate = Math.max(-0.62, Math.min(0.62, turn * 2)) * v * 0.6;
  const p = { a: car.a + rate * dt, x: 0, y: 0 }, go = (back ? -v : v) * dt;
  p.x = car.x + Math.cos(p.a) * go;
  p.y = car.y + Math.sin(p.a) * go;
  if (p.x < 0.5 || p.x > X - 0.5 || p.y < 0.5 || p.y > Y - 0.5 || blocked(p)) { target = null; tour = []; return; }
  car = p;
}

function clear() {
  odds.fill(0); known.fill(0);
  car = { ...HOME }; echoes = []; since = 1; target = null;
  tour = [[7.6, 5.6], [10.8, 5.7], [12.6, 5.4]];
  if (reduced) for (let i = 0; i < 4000 && (tour.length || target); i++) step(0.03);
}
function step(dt) {
  if (!target && tour.length) { const [x, y] = tour.shift(); target = { x, y }; }
  if (target) drive(dt);
  since += dt;
  if (since > 0.07) { since = 0; ping(); }
}

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const U = rgb(C.unknown), O = rgb(C.free), I = rgb(C.ink);
const s = stage(canvas, {
  seen() { ready = true; },
  resize(w, h) {
    k = Math.min(w / X, h / Y);
    ox = (w - X * k) / 2; oy = (h - Y * k) / 2;
  },
  frame(ctx, w, h, dt) {
    if (ready) step(dt);
    for (let i = 0, j = 0; i < odds.length; i++, j += 4) {
      const v = odds[i], to = v > 0 ? I : O, m = known[i] ? Math.min(1, Math.abs(v) / (v > 0 ? 2.4 : 0.8)) : 0;
      for (let q = 0; q < 3; q++) img.data[j + q] = U[q] + (to[q] - U[q]) * m;
      img.data[j + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
    ctx.fillStyle = C.unknown;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(k, k);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tile, 0, 0, cols * RES, rows * RES);

    if (truth) {
      ctx.strokeStyle = C.magenta;
      ctx.lineWidth = 2 / k;
      for (const [x, y, bw, bh] of boxes) ctx.strokeRect(x, y, bw, bh);
      for (const [x, y, q] of posts) { ctx.beginPath(); ctx.arc(x, y, q, 0, 7); ctx.stroke(); }
    }
    for (const [x, y, a, d] of echoes) {
      const hit = d < RANGE;
      ctx.beginPath();
      ctx.arc(x, y, d, a - CONE, a + CONE);
      ctx.strokeStyle = C.cyan;
      ctx.globalAlpha = hit ? 1 : 0.18;
      ctx.lineWidth = (hit ? 2.5 : 1.5) / k;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (target && !tour.length) {
      ctx.strokeStyle = C.ink; ctx.lineWidth = 2 / k;
      ctx.beginPath(); ctx.arc(target.x, target.y, 0.22, 0, 7); ctx.stroke();
    }
    ctx.translate(car.x, car.y);
    ctx.rotate(car.a);
    ctx.fillStyle = C.magenta;
    ctx.beginPath(); ctx.roundRect(-F, -S, LEN, WID, 0.5); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.roundRect(0.35, -0.72, 0.65, 1.44, 0.16); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-1.65, -0.64, 0.42, 1.28, 0.14); ctx.fill();
    ctx.restore();
    return ready && (!!target || tour.length > 0);
  },
});

function goTo(x, y) { ready = true; tour = []; target = { x, y }; s.wake(); }
const aim = e => {
  const r = canvas.getBoundingClientRect();
  goTo((e.clientX - r.left - ox) / k, (e.clientY - r.top - oy) / k);
};
let held = false;
canvas.addEventListener('click', aim);
canvas.addEventListener('pointerdown', e => { held = e.pointerType !== 'touch'; if (held) aim(e); });
canvas.addEventListener('pointermove', e => { if (held) aim(e); });
addEventListener('pointerup', () => { held = false; });
canvas.addEventListener('keydown', e => {
  const go = { ArrowUp: [2, 0], ArrowDown: [-2, 0], ArrowLeft: [1.7, -1], ArrowRight: [1.7, 1] }[e.key];
  if (!go) return;
  e.preventDefault();
  const c = Math.cos(car.a), n = Math.sin(car.a);
  goTo(car.x + go[0] * c - go[1] * n, car.y + go[0] * n + go[1] * c);
});
truthBtn.addEventListener('click', () => {
  truth = !truth;
  truthBtn.setAttribute('aria-pressed', truth);
  truthBtn.textContent = truth ? 'Hide the real cars' : 'Show the real cars';
  s.wake();
});
root.querySelector('[data-clear]').addEventListener('click', () => { clear(); s.wake(); });
clear();
