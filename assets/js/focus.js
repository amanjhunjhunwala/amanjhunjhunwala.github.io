// The opening photo. It starts as large tiles of average colour, and each tile
// splits into four, down to the real picture, wherever the pointer goes.
import { reduced } from './util.js';

const root = document.querySelector('[data-focus]');
const img = root.querySelector('img');
const canvas = root.querySelector('canvas');
const button = document.querySelector('[data-focus-all]');
const ctx = canvas.getContext('2d');
// Where the face is in the picture, as fractions of its size.
const FACE = { x: 0.483, y: 0.43 };
const DEPTH = 4, FADE = 260, STEP = 90;

let W, H, dpr, unit, cols, rows, crop, colors, split, born, fades, spots = [], raf = 0, whole = false;

function build(sharp) {
  const r = root.getBoundingClientRect();
  W = r.width; H = r.height;
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  cols = W > 700 ? 14 : 7;
  unit = W / cols;
  rows = Math.ceil(H / unit);

  // Cover the frame, keeping the face right of centre when text sits beside it.
  const wide = W > 760, zoom = wide ? 1.15 : 1.25;
  const k = Math.max(W / img.naturalWidth, H / img.naturalHeight) * zoom;
  const clamp = (v, max) => Math.max(0, Math.min(max, v));
  crop = {
    k,
    x: clamp(FACE.x * img.naturalWidth * k - W * (wide ? 0.58 : 0.5), img.naturalWidth * k - W),
    y: clamp(FACE.y * img.naturalHeight * k - H * 0.46, img.naturalHeight * k - H),
  };

  // Average colours per level, halving from the finest so nothing aliases.
  colors = [];
  let src = null;
  for (let l = DEPTH - 1; l >= 0; l--) {
    const c = document.createElement('canvas');
    c.width = cols << l; c.height = rows << l;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    if (src) g.drawImage(src, 0, 0, c.width, c.height);
    else g.drawImage(img, crop.x / k, crop.y / k, (cols * unit) / k, (rows * unit) / k, 0, 0, c.width, c.height);
    colors[l] = g.getImageData(0, 0, c.width, c.height).data;
    src = c;
  }
  split = Array.from({ length: DEPTH }, (_, l) => new Uint8Array((cols << l) * (rows << l)));
  born = split.map(s => new Float64Array(s.length));
  fades = [];
  whole = sharp;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (sharp) { split.forEach(s => s.fill(1)); picture(0, 0, W, H); }
  else for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) flat(0, x, y, color(0, x, y));
  label();
}

function color(l, x, y) {
  const i = (y * (cols << l) + x) * 4, d = colors[l];
  return d[i + 3] ? [d[i], d[i + 1], d[i + 2]] : color(l, x, y - 1);
}
// Snap to device pixels so neighbouring tiles never show a seam.
const snap = v => Math.round(v * dpr) / dpr;
function edges(l, x, y) {
  const s = unit / (1 << l), a = snap(x * s), b = snap(y * s);
  return [a, b, snap((x + 1) * s) - a, snap((y + 1) * s) - b];
}
function flat(l, x, y, c) {
  ctx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  ctx.fillRect(...edges(l, x, y));
}
function picture(x, y, w, h) {
  ctx.drawImage(img, (crop.x + x) / crop.k, (crop.y + y) / crop.k, w / crop.k, h / crop.k, x, y, w, h);
}

function cut(l, x, y, now) {
  split[l][y * (cols << l) + x] = 1;
  const from = color(l, x, y);
  if (l === DEPTH - 1) { fades.push({ l, x, y, from, photo: true, t: now }); return; }
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const nx = x * 2 + dx, ny = y * 2 + dy;
    born[l + 1][ny * (cols << (l + 1)) + nx] = now;
    fades.push({ l: l + 1, x: nx, y: ny, from, to: color(l + 1, nx, ny), t: now });
  }
}

// Split tiles near a spot: fully in the middle, less toward the edge.
function sharpen(spot, r, now) {
  const visit = (l, x, y) => {
    const s = unit / (1 << l);
    const dx = Math.max(x * s - spot.x, 0, spot.x - (x + 1) * s), dy = Math.max(y * s - spot.y, 0, spot.y - (y + 1) * s);
    const d = Math.hypot(dx, dy) / r;
    if (d >= 1 || l >= (d < 0.62 ? 4 : d < 0.76 ? 3 : d < 0.88 ? 2 : 1)) return;
    const i = y * (cols << l) + x;
    if (!split[l][i]) {
      if (now - born[l][i] > STEP) cut(l, x, y, now);
      return;
    }
    if (l + 1 < DEPTH) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(l + 1, x * 2 + a, y * 2 + b);
  };
  const x0 = Math.max(0, Math.floor((spot.x - r) / unit)), x1 = Math.min(cols - 1, Math.floor((spot.x + r) / unit));
  const y0 = Math.max(0, Math.floor((spot.y - r) / unit)), y1 = Math.min(rows - 1, Math.floor((spot.y + r) / unit));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) visit(0, x, y);
}

function tick(now) {
  raf = 0;
  spots = spots.filter(s => now < s.t + s.grow + 520);
  for (const s of spots) if (now >= s.t) sharpen(s, s.r * Math.min(1, s.grow ? 0.15 + 0.85 * (now - s.t) / s.grow : 1), now);
  // Coarse tiles first, so a child never gets painted over by its parent.
  fades.sort((a, b) => a.l - b.l || !!a.photo - !!b.photo);
  for (const f of fades) {
    const t = Math.min(1, Math.max(0, (now - f.t) / FADE));
    if (f.photo) {
      const e = edges(f.l, f.x, f.y);
      flat(f.l, f.x, f.y, f.from);
      ctx.globalAlpha = t; picture(...e); ctx.globalAlpha = 1;
    } else if (!split[f.l][f.y * (cols << f.l) + f.x] || t < 1) flat(f.l, f.x, f.y, f.from.map((v, i) => v + (f.to[i] - v) * t));
  }
  fades = fades.filter(f => now - f.t < FADE);
  if (spots.length || fades.length) wake();
  else if (!whole && split[DEPTH - 1].every(Boolean)) { whole = true; label(); }
}
function wake() { if (!raf) raf = requestAnimationFrame(tick); }
function label() { button.textContent = whole ? 'Back to tiles' : 'Show the whole photo'; }

const face = () => ({ x: FACE.x * img.naturalWidth * crop.k - crop.x, y: FACE.y * img.naturalHeight * crop.k - crop.y });
function add(x, y, r, grow = 0) { spots.push({ x, y, r, grow, t: performance.now() }); wake(); }
const opening = () => { const f = face(); add(f.x, f.y, Math.min(W * 0.5, H * 0.5), 1500); };

const area = root.closest('header');
const brush = () => Math.max(64, Math.min(130, W * 0.085));
let lastX = -999, lastY = -999;
area.addEventListener('pointermove', e => {
  if (!crop || whole) return;
  const r = root.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (Math.hypot(x - lastX, y - lastY) < brush() / 4) return;
  lastX = x; lastY = y;
  add(x, y, brush());
});
root.addEventListener('click', e => {
  const r = root.getBoundingClientRect();
  if (!whole) add(e.clientX - r.left, e.clientY - r.top, brush() * 2, 350);
});
button.addEventListener('click', () => {
  if (whole) { spots = []; build(false); if (!reduced) setTimeout(opening, 500); return; }
  if (reduced) { build(true); return; }
  const f = face();
  whole = true; label();
  add(f.x, f.y, Math.hypot(W, H) * 1.7, 1300);
});

img.decode().catch(() => {}).then(() => {
  build(reduced);
  root.classList.add('is-ready');
  if (!reduced) setTimeout(opening, 700);
  let timer;
  new ResizeObserver(() => {
    const r = root.getBoundingClientRect();
    if (Math.abs(r.width - W) < 2 && Math.abs(r.height - H) < 2) return;
    clearTimeout(timer);
    timer = setTimeout(() => { spots = []; build(whole); if (!whole) opening(); }, 150);
  }).observe(root);
});
