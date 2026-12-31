// A small behaviour planner. Five times a second the pink car imagines a few
// seconds of each option (keep, go left, go right), scores the futures, and
// commits to the best one.
import { C, stage, reduced, rng } from './stage.js';

const root = document.querySelector('[data-road]');
const canvas = root.querySelector('canvas');
const say = root.querySelector('[data-say]');
const pauseBtn = root.querySelector('[data-pause]');
const LANES = 3, LEN = 4.7, WID = 1.95, CRUISE = 13, HORIZON = 4, STEP = 0.2;
const rand = rng(11), pace = () => 4 + rand() * 6;

let lane = 60, ppm = 16, view = 80, ego, cars, animals, plans = [], choice = 0, think = 0, paused = reduced;

// Intelligent Driver Model: accelerate toward v0, keep a gap to the leader.
function idm(v, v0, gap, lead) {
  const want = 2.2 + Math.max(0, v * 0.9 + v * (v - lead) / (2 * Math.sqrt(2.2 * 4)));
  return Math.max(-9, 2.2 * (1 - (v / v0) ** 4 - (gap === Infinity ? 0 : (want / Math.max(0.3, gap)) ** 2)));
}

const others = () => cars.concat(animals);
function leader(x, y, list, t = 0) {
  let gap = Infinity, v = 0;
  for (const o of list) {
    const ox = o.x + o.v * t;
    if (Math.abs(o.y - y) < 0.72 && ox > x) {
      const g = ox - x - LEN;
      if (g < gap) { gap = g; v = o.v; }
    }
  }
  return { gap, v };
}

function imagine(target) {
  const list = others(), path = [];
  let { x, y, v } = ego, hit = false;
  for (let t = 0; t < HORIZON; t += STEP) {
    const here = leader(x, y, list, t), there = leader(x, target, list, t);
    const a = Math.min(idm(v, CRUISE, here.gap, here.v), idm(v, CRUISE, there.gap, there.v));
    v = Math.max(0, v + a * STEP);
    x += v * STEP;
    y += Math.max(-STEP * 0.75, Math.min(STEP * 0.75, target - y)) * Math.min(1, v / 3);
    if (list.some(o => Math.abs(o.x + o.v * t - x) < LEN + 0.7 && Math.abs(o.y - y) < 0.68)) hit = true;
    path.push([x + LEN / 2, y]);
  }
  const progress = x - ego.x;
  return { target, path, hit, score: progress + v * 1.6 - (hit ? 1000 : 0) - Math.abs(target - ego.y) * 1.5 + (target === choice ? 2 : 0) };
}

function plan() {
  const here = Math.round(ego.y);
  plans = [here, here - 1, here + 1].filter(l => l >= 0 && l < LANES).map(imagine);
  const best = plans.reduce((a, b) => (b.score > a.score ? b : a));
  choice = best.target;
  const side = choice < ego.y - 0.15 ? 'going left' : choice > ego.y + 0.15 ? 'going right' : ego.v < 4 ? 'waiting' : 'keeping its lane';
  if (say && say.textContent !== side) say.textContent = side;
}

function reset() {
  ego = { x: 0, y: 1, v: 9 };
  choice = 1;
  cars = [];
  animals = [];
  const slots = Math.max(4, Math.round(view / 15));
  for (let i = 0; i < slots; i++) cars.push({ x: 16 + i * (view * 1.25 / slots) + rand() * 3, y: [1, 0, 2][i % 3], v: 6, v0: pace() });
  plan();
}

function step(dt) {
  think -= dt;
  if (think <= 0) { think = 0.2; plan(); }
  const list = others();
  const here = leader(ego.x, ego.y, list), there = leader(ego.x, choice, list);
  ego.v = Math.max(0, ego.v + dt * Math.min(idm(ego.v, CRUISE, here.gap, here.v), idm(ego.v, CRUISE, there.gap, there.v)));
  ego.x += ego.v * dt;
  ego.y += Math.max(-dt * 0.75, Math.min(dt * 0.75, choice - ego.y)) * Math.min(1, ego.v / 3);

  const all = list.concat(ego), left = ego.x - view * 0.24;
  for (const c of cars) {
    const l = leader(c.x, c.y, all.filter(o => o !== c));
    c.v = Math.max(0, c.v + dt * idm(c.v, c.v0, l.gap, l.v));
    c.x += c.v * dt;
    if (rand() < dt / 6) c.v0 = pace();
    if (c.x < left - 8 || c.x > left + view * 1.7) {
      const x = left + view + 6 + rand() * 14;
      const y = [0, 1, 2].sort(() => rand() - 0.5).find(y => cars.every(o => o === c || o.y !== y || Math.abs(o.x - x) > 10));
      if (y !== undefined) Object.assign(c, { x, y, v: 6, v0: pace() });
    }
  }
  animals = animals.filter(m => (m.life -= dt) > 0 && m.x > left - 6);
}

function drop(px, py) {
  const left = ego.x - view * 0.24, y = Math.max(0, Math.min(LANES - 1, Math.floor((py - lane * 0.3) / lane)));
  let x = left + px / ppm;
  // Moose are inconsiderate, but leave whoever is behind room to brake.
  for (const c of cars.concat(ego)) if (Math.abs(c.y - y) < 0.8 && c.x < x + LEN) x = Math.max(x, c.x + LEN + 3 + c.v ** 2 / 12);
  for (const c of cars) if (c.y === y && Math.abs(c.x - x) < LEN) x = c.x + LEN + 2;
  animals.push({ x, y, v: 0, life: 9 });
  if (animals.length > 4) animals.shift();
  think = 0;
}

function car(ctx, x, y, fill, glass, tilt = 0) {
  const l = LEN * ppm * 0.94, w = Math.min(lane * 0.56, WID * ppm);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(-l / 2, -w / 2, l, w, w * 0.28); ctx.fill();
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.roundRect(l * 0.08, -w * 0.38, l * 0.15, w * 0.76, w * 0.1); ctx.fill();
  ctx.beginPath(); ctx.roundRect(-l * 0.36, -w * 0.34, l * 0.1, w * 0.68, w * 0.08); ctx.fill();
  ctx.restore();
}

const s = stage(canvas, {
  resize(w, h) {
    lane = h / (LANES + 0.6);
    ppm = Math.max(10, lane / 3.7);
    view = w / ppm;
    if (!ego) reset();
  },
  frame(ctx, w, h, dt) {
    if (!paused) step(dt);
    const left = ego.x - view * 0.24;
    const X = x => (x - left) * ppm, Y = y => lane * (y + 0.8);
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5f6f6c';
    ctx.fillRect(0, lane * 0.22, w, 2);
    ctx.fillRect(0, h - lane * 0.22 - 2, w, 2);
    for (let l = 1; l < LANES; l++)
      for (let x = Math.floor(left / 9) * 9; x < left + view + 9; x += 9) ctx.fillRect(X(x), lane * (l + 0.3) - 1, 3.4 * ppm, 2);

    for (const p of plans) {
      const on = p.target === choice;
      ctx.beginPath();
      ctx.moveTo(X(ego.x + LEN / 2), Y(ego.y));
      for (const [x, y] of p.path) ctx.lineTo(X(x), Y(y));
      ctx.strokeStyle = on ? C.magenta : '#3cc3e6';
      ctx.globalAlpha = 1;
      ctx.lineWidth = on ? 4 : 2;
      ctx.setLineDash(on ? [] : [3, 6]);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    for (const c of cars) car(ctx, X(c.x), Y(c.y), '#dfe7e4', C.ink);
    for (const m of animals) {
      const a = Math.min(1, m.life);
      ctx.globalAlpha = a;
      ctx.fillStyle = C.yellow;
      ctx.beginPath(); ctx.roundRect(X(m.x) - lane * 0.62, Y(m.y) - lane * 0.27, lane * 1.24, lane * 0.54, lane * 0.27); ctx.fill();
      ctx.fillStyle = C.ink;
      ctx.font = `800 ${lane * 0.3}px Overpass, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('moose', X(m.x), Y(m.y) + lane * 0.085);
      ctx.globalAlpha = 1;
    }
    car(ctx, X(ego.x), Y(ego.y), C.magenta, '#fff', (choice - ego.y) * 0.13 * Math.min(1, ego.v / 5));
    return !paused;
  },
});

function setPaused(p) { paused = p; pauseBtn.textContent = p ? 'Play' : 'Pause'; s.wake(); }
setPaused(paused);
pauseBtn.addEventListener('click', () => setPaused(!paused));
canvas.addEventListener('click', e => {
  const r = canvas.getBoundingClientRect();
  drop(e.clientX - r.left, e.clientY - r.top);
  setPaused(false);
});
root.querySelector('[data-moose]').addEventListener('click', () => {
  drop((0.24 * view + 14 + ego.v) * ppm, lane * (Math.round(ego.y) + 0.8));
  setPaused(false);
});
