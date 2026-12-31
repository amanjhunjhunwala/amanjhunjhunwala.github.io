// Phase folding. A pulsating star was measured on 130 scattered nights-worth of
// moments; fold time at the right period and its rhythm falls into place.
import { stage, reduced, rng } from './stage.js';

const root = document.querySelector('[data-star]');
const canvas = root.querySelector('canvas');
const slider = root.querySelector('input');
const code = root.querySelector('[data-code]'), note = root.querySelector('[data-note]'), find = root.querySelector('[data-find]');
const TRUE = 5.366, r = rng(29);

// A Cepheid's light: a fast rise, then a slow fade.
const light = p => {
  const a = 2 * Math.PI * p;
  return 0.5 * Math.cos(a - 0.6) + 0.21 * Math.cos(2 * a - 1.5) + 0.09 * Math.cos(3 * a - 2.4);
};
const obs = Array.from({ length: 130 }, () => {
  const t = r() * 90;
  return [t, light(-t / TRUE) + (r() + r() - 1) * 0.07];
});

// Total vertical jumpiness of the folded curve; small means it lines up.
function mess(P) {
  const f = obs.map(([t, m]) => [(t / P) % 1, m]).sort((a, b) => a[0] - b[0]);
  let sum = 0;
  for (let i = 0; i < f.length; i++) sum += Math.abs(f[i][1] - f[(i + 1) % f.length][1]);
  return sum / f.length;
}
const NEAT = mess(TRUE);

let period = +slider.value, target = null, shown = null;
function update() {
  code.textContent = period.toFixed(3);
  const q = mess(period);
  const text = q < NEAT * 1.45 ? 'There it is. This star brightens and fades every 5.37 days, like Delta Cephei.'
    : q < NEAT * 2.6 ? 'Very close. A shape is starting to show.'
    : 'Just scatter so far. Keep dragging.';
  if (text !== shown) note.textContent = shown = text;
  root.classList.toggle('is-found', q < NEAT * 1.45);
}

const s = stage(canvas, {
  frame(ctx, w, h, dt) {
    if (target !== null) {
      const d = target - period;
      period = Math.abs(d) < 0.0015 || reduced ? target : period + Math.sign(d) * Math.min(Math.abs(d), dt * Math.max(0.02, Math.abs(d) * 1.8));
      if (period === target) target = null;
      slider.value = period;
      update();
    }
    ctx.clearRect(0, 0, w, h);
    const found = root.classList.contains('is-found');
    for (const [t, m] of obs) {
      const p = (t / period) % 1, y = h * 0.5 - m * h * 0.5, size = 2.6 + (m + 0.8) * 1.9;
      ctx.fillStyle = found ? '#ffd60a' : '#dfe7e4';
      for (const o of [0, 1]) {
        ctx.beginPath(); ctx.arc((p + o) * w / 2, y, size, 0, 7); ctx.fill();
      }
    }
    return target !== null;
  },
});
slider.addEventListener('input', () => { target = null; period = +slider.value; update(); s.wake(); });
find.addEventListener('click', () => {
  let best = 2, low = Infinity;
  for (let P = 2; P <= 9; P += 0.004) { const q = mess(P); if (q < low) { low = q; best = P; } }
  target = +best.toFixed(3);
  s.wake();
});
update();
