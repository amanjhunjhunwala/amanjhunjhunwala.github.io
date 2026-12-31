// Genetic programming: a population of random formulas breeds until one of
// them explains how much a moving clock slows. Nothing here knows any physics.
import { C, stage, reduced } from './stage.js';

const root = document.querySelector('[data-scientist]');
const canvas = root.querySelector('canvas');
const out = root.querySelector('[data-formula]'), note = root.querySelector('[data-note]');

// [speed as a fraction of light's, how much the clock slows], with a little noise.
const DATA = [0.05, 0.2, 0.35, 0.5, 0.6, 0.7, 0.78, 0.85, 0.9, 0.94]
  .map((v, i) => [v, (1 / Math.sqrt(1 - v * v)) * (1 + 0.003 * Math.sin(i * 7.3 + 1))]);
const CLOSE = 0.0026;
const X1 = Math.max(...DATA.map(d => d[0])) * 1.06, Y1 = Math.max(...DATA.map(d => d[1])) * 1.15;

// Trees: a number, 'x', or [op, left, right].
const BIN = ['+', '-', '*', '*', '/'], R = Math.random, pick = a => a[(R() * a.length) | 0];
const leaf = () => (R() < 0.62 ? 'x' : R() < 0.62 ? 1 : +(R() * 6 - 1).toFixed(2));
const grow = d => (d <= 0 || R() < 0.22 ? leaf() : R() < 0.3 ? ['√', grow(d - 1)] : [pick(BIN), grow(d - 1), grow(d - 1)]);
function ev(t, x) {
  if (t === 'x') return x;
  if (typeof t === 'number') return t;
  const a = ev(t[1], x);
  if (t[0] === '√') return Math.sqrt(a);
  const b = ev(t[2], x);
  return t[0] === '+' ? a + b : t[0] === '-' ? a - b : t[0] === '*' ? a * b : a / b;
}
const count = t => (Array.isArray(t) ? 1 + count(t[1]) + (t[2] === undefined ? 0 : count(t[2])) : 1);
function swap(t, i, f) {
  let k = i;
  const go = u => {
    if (k-- === 0) return f(u);
    if (!Array.isArray(u)) return u;
    const l = go(u[1]);
    return u[2] === undefined ? [u[0], l] : [u[0], l, go(u[2])];
  };
  return go(t);
}
const at = (t, i) => { let got; swap(t, i, u => (got = u)); return got; };
const simplify = t => {
  if (!Array.isArray(t)) return t;
  const a = simplify(t[1]);
  if (t[2] === undefined) return typeof a === 'number' ? Math.sqrt(a) : ['√', a];
  const b = simplify(t[2]);
  if (typeof a === 'number' && typeof b === 'number') return ev([t[0], a, b], 0);
  if ((t[0] === '*' && a === 1) || (t[0] === '+' && a === 0)) return b;
  if (((t[0] === '*' || t[0] === '/') && b === 1) || ((t[0] === '+' || t[0] === '-') && b === 0)) return a;
  return [t[0], a, b];
};

function err(t) {
  let e = 0;
  for (const [x, y] of DATA) {
    const d = Math.abs(ev(t, x) - y) / Math.abs(y);
    if (!(d < 1e6)) return Infinity;
    e += Math.min(d, 4);
  }
  return e / DATA.length;
}

const num = v => String(+v.toFixed(Math.abs(v) < 10 ? 2 : 0)).replace('-', '−');
function show(t, v, prec = 0) {
  if (t === 'x') return `<i>${v}</i>`;
  if (typeof t === 'number') return num(t);
  if (t[0] === '√') { const s = show(t[1], v); return `√${Array.isArray(t[1]) ? `(${s})` : s}`; }
  const p = '+-'.includes(t[0]) ? 1 : 2;
  const s = t[0] === '*' && t[1] === 'x' && t[2] === 'x' ? `<i>${v}</i>²`
    : `${show(t[1], v, p)} ${{ '*': '×', '/': '/', '+': '+', '-': '−' }[t[0]]} ${show(t[2], v, p + (t[0] === '-' || t[0] === '/' ? 0.5 : 0))}`;
  return prec > p ? `(${s})` : s;
}

const SIZE = 260;
let pop, best, gen, calm, stale, done, wait;
const cost = t => { const e = err(t); return { t, e, f: e + count(t) * 0.0012 }; };
const parent = () => { let b = pick(pop); for (let i = 0; i < 4; i++) { const c = pick(pop); if (c.f < b.f) b = c; } return b.t; };

function start() {
  // Begin with bad guesses, so there is something to learn.
  pop = Array.from({ length: SIZE }, () => cost(simplify(grow(3)))).filter(c => c.e > 0.12);
  while (pop.length < SIZE) pop.push(cost(leaf()));
  best = pop.reduce((a, b) => (b.f < a.f ? b : a));
  gen = 0; calm = 0; stale = 0; done = false; wait = 0;
  report();
  s?.wake();
}

function evolve() {
  gen++;
  const nextPop = pop.sort((a, b) => a.f - b.f).slice(0, 5);
  while (nextPop.length < SIZE) {
    let t = parent();
    const roll = R(), i = (R() * count(t)) | 0;
    if (roll < 0.5) { const o = parent(); t = swap(t, i, () => at(o, (R() * count(o)) | 0)); }
    else if (roll < 0.68) t = swap(t, i, () => grow(2));
    else if (roll < 0.94) for (let k = 0, m = count(t); k < m; k++) t = swap(t, k, u => (typeof u === 'number' ? u * (1 + (R() + R() - 1) * 0.25) + (R() - 0.5) * 0.02 : u));
    else t = grow(3);
    t = simplify(t);
    if (count(t) <= 17) nextPop.push(cost(t));
  }
  pop = nextPop;
  const b = pop.reduce((a, c) => (c.f < a.f ? c : a));
  calm = b.f < best.f - 1e-4 ? 0 : calm + 1;
  if (b.f < best.f) best = b;
  if (best.e < CLOSE && calm > 12) done = true;
  // Stuck in a dead end: remember the best so far, but start a fresh population.
  else if (calm > 25 && stale++ > 25) { pop = Array.from({ length: SIZE }, () => cost(grow(4))); stale = 0; }
  report();
}

function report() {
  out.innerHTML = `<span><i>γ</i> = ${show(best.t, 'v')}</span>`;
  note.textContent = done
    ? `Rediscovered in ${gen} generations. That is Einstein’s time dilation, from 1905.`
    : `Generation ${gen}. The best formula so far is off by ${best.e >= 1 ? 'more than 100' : (best.e * 100).toFixed(best.e < 0.1 ? 1 : 0)}%.`;
}

let s, ready = reduced;
s = stage(canvas, {
  seen() { ready = true; },
  frame(ctx, w, h, dt) {
    if (ready && !reduced && !done && (wait -= dt) <= 0) { wait = gen < 12 ? 0.22 : 0.05; evolve(); for (const stop = performance.now() + 8; gen > 60 && !done && performance.now() < stop;) evolve(); }
    // With reduced motion, work in the background and show only the result.
    if (reduced) for (const stop = performance.now() + 10; !done && performance.now() < stop;) evolve();
    const L = 34, B = 34;
    const X = x => L + (x / X1) * (w - L - 8), Y = y => h - B - (y / Y1) * (h - B - 10);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath(); ctx.rect(L, 0, w - L, h - B); ctx.clip();
    const curve = (t, color, width, alpha) => {
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= 90; i++) {
        const x = (i / 90) * X1, y = ev(t, x);
        if (!Number.isFinite(y)) { pen = false; continue; }
        const v = Math.max(-h, Math.min(2 * h, Y(y)));
        pen ? ctx.lineTo(X(x), v) : ctx.moveTo(X(x), v);
        pen = true;
      }
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha; ctx.stroke(); ctx.globalAlpha = 1;
    };
    ctx.lineJoin = 'round';
    if (!reduced) for (let i = 0; i < pop.length; i += 3) if (pop[i].e < Infinity) curve(pop[i].t, C.ink, 1, done ? 0.05 : 0.13);
    if (!reduced || done) curve(best.t, C.magenta, 4, 1);
    ctx.restore();

    ctx.fillStyle = C.ink;
    ctx.fillRect(L, h - B, w - L, 1.5);
    ctx.fillRect(L, 0, 1.5, h - B);
    ctx.font = '500 14px Overpass, sans-serif';
    ctx.textAlign = 'right'; ctx.fillText('speed, v (light = 1)', w - 4, h - 10);
    ctx.save(); ctx.translate(20, 4); ctx.rotate(-Math.PI / 2); ctx.fillText('how much a moving clock slows, γ', 0, 0); ctx.restore();
    for (const [x, y] of DATA) {
      ctx.beginPath(); ctx.arc(X(x), Y(y), 7, 0, 7);
      ctx.fillStyle = C.yellow; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = C.ink; ctx.stroke();
    }
    return ready && !done;
  },
});
root.querySelector('[data-restart]').addEventListener('click', start);
start();
