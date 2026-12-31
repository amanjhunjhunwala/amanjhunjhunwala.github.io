// Draw a rough diagram and it becomes a tidy slide. No model here, only
// geometry: name each stroke (box, circle, arrow, writing), then line things up
// the way a careful person would. Everything is worked out again from the
// strokes each time, so undo is just forgetting the last one.
import { C, stage, reduced, rng } from './util.js';

const root = document.querySelector('[data-sketch]');
const canvas = root.querySelector('canvas');
const say = root.querySelector('[data-status]');
const BLUE = '#2a49c9';
const FILL = { box: BLUE, circle: C.magenta, diamond: C.yellow, triangle: C.ink };
const LABELS = ['Idea', 'Draft', 'Review', 'Done', 'Share', 'Repeat'];
const YOURS = 'Your turn. Draw boxes, circles, arrows, and squiggles for text.';

// Lengths are CSS pixels. u is one percent of the slide's width.
let W = 0, H = 0, u = 8, strokes = [], things = [], live = null, demo = null, example = false, timer = 0, turn = 0;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const length = p => p.reduce((s, q, i) => s + (i ? dist(q, p[i - 1]) : 0), 0);
const near = () => Math.max(4 * u, 18);

function bounds(p) {
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
function resample(p, n) {
  const step = length(p) / (n - 1), out = [p[0]];
  if (!step) return p;
  let left = step;
  for (let i = 1; i < p.length; i++) {
    let a = p[i - 1], d = dist(a, p[i]);
    while (d >= left && out.length < n) {
      a = [mix(a[0], p[i][0], left / d), mix(a[1], p[i][1], left / d)];
      out.push(a);
      d -= left;
      left = step;
    }
    left -= d;
  }
  while (out.length < n) out.push(p[p.length - 1]);
  return out;
}
// Furthest a stroke strays from the straight line between its ends.
function stray(p) {
  const a = p[0], b = p[p.length - 1], d = dist(a, b) || 1;
  let far = 0, at = 0;
  p.forEach((q, i) => {
    const off = Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / d;
    if (off > far) { far = off; at = i; }
  });
  return { far, at };
}
// How often a stroke turns back on itself vertically, ignoring small jitters.
function swings(p, least) {
  let n = 0, way = 0, edge = p[0][1];
  for (const [, y] of p) {
    if (way >= 0 && y > edge) edge = y;
    else if (way <= 0 && y < edge) edge = y;
    else if (Math.abs(y - edge) > least) { way = y > edge ? 1 : -1; edge = y; n++; }
    if (!way && Math.abs(y - p[0][1]) > least) way = y > p[0][1] ? 1 : -1;
  }
  return n;
}

// Distance from the centre of a shape of half-size (a, b) to its edge.
function reach(kind, a, b, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  if (kind === 'box') return Math.min(a / Math.abs(c || 1e-9), b / Math.abs(s || 1e-9));
  if (kind === 'circle') return 1 / Math.hypot(c / a, s / b);
  if (kind === 'diamond') return 1 / (Math.abs(c) / a + Math.abs(s) / b);
  const side = 0.5 / Math.max(1e-9, Math.abs(c) / a - s / (2 * b));
  return s > 0 ? Math.min(side, b / s) : side;
}

function closedKind(p, box) {
  const unit = resample(p.map(q => [(q[0] - box.x) / box.w * 2 - 1, (q[1] - box.y) / box.h * 2 - 1]), 80);
  let kind = 'box', least = Infinity;
  for (const k of ['box', 'circle', 'diamond', 'triangle']) for (const size of [1, 0.95, 0.9]) {
    const miss = mean(unit.map(q => Math.abs(Math.hypot(...q) - size * reach(k, 1, 1, Math.atan2(q[1], q[0])))));
    if (miss < least) { least = miss; kind = k; }
  }
  return kind;
}

function read(p, id) {
  const len = length(p), box = bounds(p), wide = Math.hypot(box.w, box.h);
  if (len < Math.max(1.5 * u, 10)) return null;
  const ends = dist(p[0], p[p.length - 1]), even = resample(p, 64), few = 10;
  const thing = { id, raw: [p], box };
  if (box.w > 1.4 * box.h && len > 1.3 * box.w && swings(p, Math.max(box.h * 0.22, 0.5 * u)) >= 4) return { ...thing, kind: 'text' };
  // Closing a shape often overshoots, so look for the two ends passing close by.
  const gap = Math.min(ends, ...even.slice(0, few).map(q => dist(q, p[p.length - 1])), ...even.slice(-few).map(q => dist(q, p[0])));
  if (len > 1.7 * wide && gap < 0.3 * wide && Math.min(box.w, box.h) > 1.5 * u) return { ...thing, kind: closedKind(p, box) };

  // An arrow in one go: a straight shaft, then a short scribble around its tip.
  // The pen may pass the tip twice, so take the first time it gets there.
  const most = Math.max(...even.map(q => dist(q, p[0]))), tip = even.findIndex(q => dist(q, p[0]) > most * 0.96);
  const shaft = even.slice(0, tip + 1), run = dist(p[0], even[tip]), rest = len * (1 - tip / 63);
  if (tip > 8 && stray(shaft).far < 0.13 * run && rest > 0.1 * run && even.slice(tip).every(q => dist(q, even[tip]) < 0.6 * run)) return { ...thing, kind: 'line', a: p[0], b: even[tip], heads: [false, true] };
  if (stray(even).far < 0.22 * ends) return { ...thing, kind: 'line', a: p[0], b: p[p.length - 1], heads: [false, false] };
  return { ...thing, kind: 'path' };
}

// A small tick or V at the end of a line is its arrowhead.
function addHead(found, s) {
  const p = s.raw[0], size = Math.hypot(s.box.w, s.box.h), v = stray(p);
  if (size > Math.max(9 * u, 34)) return false;
  const points = s.kind === 'line' ? [s.a, s.b] : [p[v.at]];
  for (const line of found) {
    if (line.kind !== 'line' || dist(line.a, line.b) < 1.5 * size) continue;
    for (const [i, end] of [line.a, line.b].entries()) if (points.some(q => dist(q, end) < Math.max(0.6 * size, near() * 0.6))) {
      line.heads[i] = true;
      line.raw.push(p);
      return true;
    }
  }
  return false;
}

// People also draw a box one side at a time.
function joinSides(found) {
  const shapes = found.filter(t => FILL[t.kind]);
  const open = found.filter(t => t.kind === 'path' || (t.kind === 'line' && !t.heads.includes(true)
    && ![t.a, t.b].every(q => shapes.some(o => away(q, o.box) < near()))));
  for (const first of open) {
    let path = first.raw[0].slice();
    const used = [first];
    for (let grew = true; grew;) {
      grew = false;
      for (const t of open) {
        if (used.includes(t)) continue;
        const q = t.raw[0], end = path[path.length - 1];
        const next = dist(end, q[0]) < near() ? q : dist(end, q[q.length - 1]) < near() ? q.slice().reverse() : null;
        if (next) { path = path.concat(next); used.push(t); grew = true; break; }
      }
    }
    const box = bounds(path), wide = Math.hypot(box.w, box.h);
    const shut = dist(path[0], path[path.length - 1]) < (used.length > 1 ? Math.max(near(), 0.2 * wide) : 0.55 * wide);
    if (shut && length(path) > 1.6 * wide && Math.min(box.w, box.h) > 2 * u) {
      found = found.filter(t => !used.includes(t));
      found.push({ id: Math.min(...used.map(t => t.id)), raw: [path], box, kind: closedKind(path, box) });
      return joinSides(found);
    }
  }
  return found;
}

const away = (p, b) => Math.hypot(Math.max(b.x - p[0], 0, p[0] - b.x - b.w), Math.max(b.y - p[1], 0, p[1] - b.y - b.h));
const inside = (p, b) => away(p, b) === 0;

function recognise() {
  let found = [];
  strokes.forEach((p, id) => {
    const t = read(p, id);
    if (t && !((t.kind === 'line' || t.kind === 'path') && addHead(found, t))) found.push(t);
  });
  return joinSides(found).filter(t => t.kind !== 'path').sort((a, b) => a.id - b.id);
}

// --- Lining things up ---------------------------------------------------------

function groups(list, key, close) {
  const out = [];
  for (const t of [...list].sort((a, b) => key(a) - key(b))) {
    const g = out[out.length - 1];
    if (g && close(key(t), mean(g.map(key)), t, g)) g.push(t); else out.push([t]);
  }
  return out;
}
function space(row, at, size, keen) {
  if (row.length < 3) return;
  row.sort((a, b) => a.to[at] - b.to[at]);
  const gaps = row.slice(1).map((t, i) => t.to[at] - row[i].to[at] - row[i].to[size]);
  if (Math.min(...gaps) <= 0 || (!keen && Math.max(...gaps) > 3 * Math.min(...gaps) + 2 * u)) return;
  const gap = mean(gaps);
  row.forEach((t, i) => { if (i) t.to[at] = row[i - 1].to[at] + row[i - 1].to[size] + gap; });
}
const cx = t => t.to.x + t.to.w / 2, cy = t => t.to.y + t.to.h / 2;

function arrange(found) {
  const shapes = found.filter(t => FILL[t.kind]);
  for (const t of shapes) t.to = { ...t.box };

  // Boxes standing on one line, at different heights, are a bar chart.
  for (const g of groups(shapes.filter(t => t.kind === 'box'), t => t.to.y + t.to.h, (v, m) => Math.abs(v - m) < 3.5 * u)) {
    const hs = g.map(t => t.to.h), ws = g.map(t => t.to.w);
    if (g.length < 3 || Math.max(...hs) < 1.3 * Math.min(...hs) || Math.max(...ws) > 2 * Math.min(...ws)) continue;
    const w = mean(ws), base = mean(g.map(t => t.to.y + t.to.h));
    for (const t of g) { t.bar = true; t.to = { x: cx(t) - w / 2, y: base - t.to.h, w, h: t.to.h }; }
    space(g, 'x', 'w', true);
    g.reduce((a, b) => (b.to.h > a.to.h ? b : a)).top = true;
    g[0].floor = [g[0].to.x - 1.5 * u, g[g.length - 1].to.x + w + 1.5 * u];
  }
  const rest = shapes.filter(t => !t.bar);
  const resize = (t, w, h) => { t.to = { x: cx(t) - w / 2, y: cy(t) - h / 2, w, h }; };
  for (const kind in FILL) {
    const alike = rest.filter(t => t.kind === kind);
    for (const g of groups(alike, t => t.to.w, (v, m) => v < 1.4 * m)) { const w = mean(g.map(t => t.to.w)); g.forEach(t => resize(t, w, t.to.h)); }
    for (const g of groups(alike, t => t.to.h, (v, m) => v < 1.4 * m)) { const h = mean(g.map(t => t.to.h)); g.forEach(t => resize(t, t.to.w, h)); }
  }
  for (const t of rest) if (t.kind === 'circle' && Math.abs(Math.log(t.to.w / t.to.h)) < 0.3) { const d = (t.to.w + t.to.h) / 2; resize(t, d, d); }
  for (const g of groups(rest, cy, (v, m, t, g) => Math.abs(v - m) < 0.4 * Math.min(t.to.h, ...g.map(o => o.to.h)))) {
    const y = mean(g.map(cy));
    g.forEach(t => { t.to.y = y - t.to.h / 2; });
    space(g, 'x', 'w');
  }
  for (const g of groups(rest, cx, (v, m, t, g) => Math.abs(v - m) < 0.4 * Math.min(t.to.w, ...g.map(o => o.to.w)))) {
    const x = mean(g.map(cx));
    g.forEach(t => { t.to.x = x - t.to.w / 2; });
    space(g, 'y', 'h');
  }
  // Nearly in the middle of the slide means in the middle.
  if (shapes.length) {
    const lo = Math.min(...shapes.map(t => t.to.x)), hi = Math.max(...shapes.map(t => t.to.x + t.to.w)), off = W / 2 - (lo + hi) / 2;
    if (Math.abs(off) < 7 * u) for (const t of shapes) { t.to.x += off; if (t.floor) t.floor = t.floor.map(x => x + off); }
  }
  for (const t of shapes) {
    t.to.x = clamp(t.to.x, 2 * u, Math.max(2 * u, W - 2 * u - t.to.w));
    t.to.y = clamp(t.to.y, 2 * u, Math.max(2 * u, H - 2 * u - t.to.h));
  }

  const holder = p => shapes.filter(t => inside(p, t.box)).sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
  const inks = found.filter(t => t.kind === 'text');
  for (const t of inks) { t.in = holder([t.box.x + t.box.w / 2, t.box.y + t.box.h / 2]); }
  const labels = inks.filter(t => t.in).sort((a, b) => (Math.abs(cx(a.in) - cx(b.in)) > 1 ? cx(a.in) - cx(b.in) : cy(a.in) - cy(b.in)));
  labels.forEach((t, i) => { t.words = LABELS[i % LABELS.length]; });
  let titled = false;
  for (const t of inks.filter(t => !t.in).sort((a, b) => a.box.y - b.box.y)) {
    const mid = t.box.x + t.box.w / 2, title = !titled && t.box.y + t.box.h / 2 < 0.3 * H && t.box.w > 18 * u;
    if (title) titled = true;
    t.title = title;
    t.words = title ? (shapes.some(o => o.bar) ? 'The numbers' : 'The plan') : 'A little more detail';
    t.middle = Math.abs(mid - W / 2) < 8 * u;
    t.to = { x: t.middle ? W / 2 : t.box.x, y: t.box.y + t.box.h / 2 };
  }

  for (const t of found) if (t.kind === 'line') {
    const grab = p => shapes.filter(o => away(p, o.box) < near() * 1.4).sort((a, b) => away(p, a.box) - away(p, b.box) || a.box.w - b.box.w)[0];
    const A = grab(t.a), B = grab(t.b);
    let a = t.a, b = t.b;
    if (A && B && A !== B) {
      const angle = Math.atan2(cy(B) - cy(A), cx(B) - cx(A)), pad = 1.2 * u;
      const edge = (o, way) => { const r = reach(o.kind, o.to.w / 2, o.to.h / 2, way) + pad; return [cx(o) + r * Math.cos(way), cy(o) + r * Math.sin(way)]; };
      a = edge(A, angle); b = edge(B, angle + Math.PI);
    } else {
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]), right = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(angle - right) < 0.26) {
        if (Math.abs(Math.cos(right)) > 0.5) a = [a[0], (a[1] + b[1]) / 2], b = [b[0], a[1]];
        else a = [(a[0] + b[0]) / 2, a[1]], b = [a[0], b[1]];
      }
    }
    t.to = { ax: a[0], ay: a[1], bx: b[0], by: b[1] };
  }
  return found;
}

function tidy() {
  const old = new Map(things.map(t => [t.id, t]));
  things = arrange(recognise());
  for (const t of things) {
    const was = old.get(t.id), same = was && was.kind === t.kind;
    t.done = same ? was.done : 0;
    t.now = same && was.now ? { ...was.now } : t.to && { ...t.to };
    if (reduced) { t.done = 1; t.now = t.to && { ...t.to }; }
  }
  for (const t of things) t.used = t.raw;
  report();
  s.wake();
}

function report() {
  if (example) { say.textContent = YOURS; return; }
  const names = { box: ['box', 'boxes'], circle: ['circle', 'circles'], diamond: ['diamond', 'diamonds'], triangle: ['triangle', 'triangles'] };
  const list = [];
  const bars = things.filter(t => t.bar).length;
  if (bars) list.push(`a chart with ${bars} bars`);
  for (const [k, [one, many]] of Object.entries(names)) {
    const n = things.filter(t => t.kind === k && !t.bar).length;
    if (n) list.push(`${n} ${n > 1 ? many : one}`);
  }
  const lines = things.filter(t => t.kind === 'line'), arrows = lines.filter(t => t.heads.includes(true)).length;
  if (arrows) list.push(`${arrows} ${arrows > 1 ? 'arrows' : 'arrow'}`);
  if (lines.length > arrows) list.push(`${lines.length - arrows} ${lines.length - arrows > 1 ? 'lines' : 'line'}`);
  if (things.some(t => t.kind === 'text')) list.push('some text');
  say.textContent = list.length ? `It sees ${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]}.` : YOURS;
}

// --- Drawing --------------------------------------------------------------------

function ink(ctx, p, alpha = 1) {
  if (!p.length || alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  p.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q)));
  ctx.lineWidth = Math.max(2.5, 0.4 * u);
  ctx.strokeStyle = C.ink;
  ctx.stroke();
  ctx.globalAlpha = 1;
}
function outline(ctx, t) {
  const { x, y, w, h } = t.now;
  ctx.beginPath();
  if (t.kind === 'circle') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7);
  else if (t.kind === 'box') ctx.rect(x, y, w, h);
  else {
    const p = t.kind === 'diamond' ? [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] : [[0.5, 0], [1, 1], [0, 1]];
    p.forEach(([a, b], i) => (i ? ctx.lineTo(x + a * w, y + b * h) : ctx.moveTo(x + a * w, y + b * h)));
    ctx.closePath();
  }
}
function drawShape(ctx, t) {
  const k = t.done, { x, y, w, h } = t.now, mx = x + w / 2, my = y + h / 2;
  if (k < 1) {
    const rx = t.box.x + t.box.w / 2, ry = t.box.y + t.box.h / 2;
    ink(ctx, t.raw[0].map(q => {
      const way = Math.atan2((q[1] - ry) / t.box.h * h, (q[0] - rx) / t.box.w * w), r = reach(t.kind, w / 2, h / 2, way);
      return [mix(q[0], mx + r * Math.cos(way), k), mix(q[1], my + r * Math.sin(way), k)];
    }), 1 - Math.max(0, k - 0.7) / 0.3);
  }
  ctx.globalAlpha = Math.max(0, k * 1.6 - 0.6);
  ctx.fillStyle = t.bar && t.top ? C.magenta : FILL[t.kind];
  outline(ctx, t);
  ctx.fill();
  if (t.floor) { ctx.fillStyle = C.ink; ctx.fillRect(t.floor[0], t.to.y + t.to.h, t.floor[1] - t.floor[0], Math.max(2, 0.3 * u)); }
  ctx.globalAlpha = 1;
}
function drawLine(ctx, t) {
  const k = t.done, { ax, ay, bx, by } = t.now, len = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / len, dy = (by - ay) / len;
  if (k < 1) t.raw.forEach((p, i) => ink(ctx, i ? p : p.map(q => {
    const f = clamp(((q[0] - t.a[0]) * (t.b[0] - t.a[0]) + (q[1] - t.a[1]) * (t.b[1] - t.a[1])) / (dist(t.a, t.b) ** 2 || 1), 0, 1);
    return [mix(q[0], mix(ax, bx, f), k), mix(q[1], mix(ay, by, f), k)];
  }), 1 - k));
  const size = Math.min(Math.max(2.4 * u, 9), len * 0.6), [ha, hb] = t.heads.map(on => (on ? size * 0.8 : 0));
  ctx.globalAlpha = k;
  ctx.strokeStyle = ctx.fillStyle = C.ink;
  ctx.lineWidth = Math.max(2.5, 0.5 * u);
  ctx.beginPath(); ctx.moveTo(ax + dx * ha, ay + dy * ha); ctx.lineTo(bx - dx * hb, by - dy * hb); ctx.stroke();
  for (const [on, x, y, s] of [[t.heads[0], ax, ay, 1], [t.heads[1], bx, by, -1]]) if (on) {
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + s * dx * size - dy * size * 0.55, y + s * dy * size + dx * size * 0.55);
    ctx.lineTo(x + s * dx * size + dy * size * 0.55, y + s * dy * size - dx * size * 0.55);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawText(ctx, t) {
  const k = t.done, my = t.box.y + t.box.h / 2;
  if (k < 1) ink(ctx, t.raw[0].map(q => [q[0], mix(q[1], my, k * 0.8)]), 1 - k);
  let x, y, size;
  if (t.in) {
    const o = t.in;
    [x, y] = [o.now.x + o.now.w / 2, o.now.y + o.now.h * (o.kind === 'triangle' ? 0.68 : 0.5)];
    size = Math.max(3.2 * u, 13);
    ctx.font = `700 ${size}px Overpass, sans-serif`;
    size *= Math.min(1, o.now.w * (o.kind === 'box' ? 0.84 : 0.62) / ctx.measureText(t.words).width);
    ctx.fillStyle = o.kind === 'diamond' ? C.ink : '#fff';
  } else {
    ({ x, y } = t.now);
    size = t.title ? Math.max(5.6 * u, 21) : clamp(t.box.h * 0.7, Math.max(2.4 * u, 13), Math.max(3.4 * u, 16));
    ctx.fillStyle = C.ink;
  }
  ctx.font = `${t.title ? 800 : t.in ? 700 : 500} ${size}px Overpass, sans-serif`;
  ctx.textAlign = t.in || t.middle ? 'center' : 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = Math.max(0, k * 2 - 1);
  ctx.fillText(t.words, x, y + size * 0.34);
  ctx.globalAlpha = 1;
}

let s;
s = stage(canvas, {
  seen() { if (!strokes.length && !live) showExample(); },
  resize(w, h) {
    if (W && strokes.length) {
      strokes = strokes.map(p => p.map(q => [q[0] * w / W, q[1] * h / H]));
      W = w; H = h; u = w / 100;
      if (!demo) { things = []; tidy(); things.forEach(t => { t.done = 1; }); }
      return;
    }
    W = w; H = h; u = w / 100;
  },
  frame(ctx, w, h, dt) {
    let moving = false;
    if (demo) moving = playDemo(dt);
    for (const t of things) {
      if (t.done < 1) { t.done = Math.min(1, t.done + dt / 0.65); moving = true; }
      if (t.to) for (const k in t.to) {
        t.now[k] += (t.to[k] - t.now[k]) * (1 - Math.exp(-dt * 9));
        if (Math.abs(t.to[k] - t.now[k]) > 0.1) moving = true; else t.now[k] = t.to[k];
      }
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.lineJoin = ctx.lineCap = 'round';
    const known = new Set(things.flatMap(t => t.raw));
    ctx.lineCap = 'butt';
    for (const t of things) if (t.kind === 'line') drawLine(ctx, t);
    for (const t of [...things].sort((a, b) => (FILL[a.kind] && FILL[b.kind] ? b.box.w * b.box.h - a.box.w * a.box.h : 0))) if (FILL[t.kind]) drawShape(ctx, t);
    for (const t of things) if (t.kind === 'text') drawText(ctx, t);
    ctx.lineCap = 'round';
    // Strokes drawn since the last tidy-up are still just ink.
    strokes.slice(tidied()).forEach(p => { if (!known.has(p)) ink(ctx, p); });
    if (live) ink(ctx, live);
    return moving;
  },
});
let settled = 0;
const tidied = () => Math.min(settled, strokes.length);
function settle() { settled = strokes.length; tidy(); }
function later() { clearTimeout(timer); timer = setTimeout(settle, 750); }

// --- Examples, drawn with an unsteady hand ------------------------------------------

const hand = rng(8), shake = () => (hand() - 0.5) * 0.9 * u;
function wobble(points, n = 26) {
  const p = resample(points, n);
  let dx = 0, dy = 0;
  return p.map(q => { dx = dx * 0.75 + shake() * 0.6; dy = dy * 0.75 + shake() * 0.6; return [q[0] + dx, q[1] + dy]; });
}
const rect = (x, y, w, h) => {
  const a = [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([p, q]) => [p * W + shake() * 2.4, q * H + shake() * 2.4]);
  return [wobble(a, 60)];
};
const round = (x, y, r) => [wobble(Array.from({ length: 40 }, (_, i) => { const a = i / 38 * 6.283 - 1.3; return [x * W + r * W * Math.cos(a) * 1.05, y * H + r * W * Math.sin(a) * 0.94]; }), 44)];
const rhomb = (x, y, w, h) => [wobble([[x, y - h], [x + w, y], [x, y + h], [x - w, y], [x, y - h]].map(([p, q]) => [p * W + shake() * 2, q * H + shake() * 2]), 52)];
const arrow = (x1, y1, x2, y2) => {
  const a = [x1 * W, y1 * H + shake() * 2], b = [x2 * W, y2 * H + shake() * 2], way = Math.atan2(b[1] - a[1], b[0] - a[0]), r = 3 * u;
  const wing = s => [b[0] - r * Math.cos(way + s * 0.6), b[1] - r * Math.sin(way + s * 0.6)];
  return [wobble([a, b], 14), wobble([wing(1), b, wing(-1)], 9)];
};
const scrawl = (x, y, w, h = 0.05) => [Array.from({ length: 70 }, (_, i) => [(x + w * i / 69) * W + 0.6 * u * Math.sin(i * 1.4), y * H + h * H * 0.5 * Math.sin(i * 0.9) * (0.65 + 0.35 * Math.sin(i * 0.37))])];

const EXAMPLES = [
  () => [scrawl(0.33, 0.17, 0.34, 0.08), rect(0.07, 0.42, 0.2, 0.28), arrow(0.3, 0.57, 0.38, 0.55), rect(0.4, 0.45, 0.22, 0.25), arrow(0.64, 0.56, 0.72, 0.58), rect(0.74, 0.41, 0.19, 0.27),
    scrawl(0.11, 0.56, 0.12), scrawl(0.45, 0.57, 0.12), scrawl(0.78, 0.55, 0.11)],
  () => [scrawl(0.1, 0.16, 0.3, 0.08), rect(0.17, 0.64, 0.11, 0.2), rect(0.34, 0.52, 0.12, 0.33), rect(0.55, 0.58, 0.1, 0.25), rect(0.72, 0.32, 0.12, 0.53)],
  () => [round(0.16, 0.5, 0.09), arrow(0.27, 0.5, 0.37, 0.51), rhomb(0.5, 0.5, 0.12, 0.23), arrow(0.63, 0.44, 0.73, 0.3), arrow(0.63, 0.57, 0.73, 0.71), rect(0.75, 0.15, 0.18, 0.22), rect(0.74, 0.63, 0.2, 0.21),
    scrawl(0.11, 0.5, 0.1), scrawl(0.44, 0.5, 0.12), scrawl(0.79, 0.26, 0.1), scrawl(0.79, 0.73, 0.1)],
];

function wipe() {
  clearTimeout(timer);
  strokes = []; things = []; live = null; demo = null; example = false; settled = 0;
}
function showExample() {
  wipe();
  example = true;
  const plan = EXAMPLES[turn++ % EXAMPLES.length]().flat();
  if (reduced) { strokes = plan; settle(); return; }
  demo = { plan, i: 0, at: 0, rest: 0.3 };
  say.textContent = 'A rough sketch goes in…';
  s.wake();
}
function playDemo(dt) {
  if ((demo.rest -= dt) > 0) return true;
  const p = demo.plan[demo.i];
  demo.at += dt * 2.1 * W / length(p) * p.length;
  live = p.slice(0, Math.ceil(demo.at));
  if (demo.at >= p.length) {
    strokes.push(p);
    live = null;
    demo.i++; demo.at = 0; demo.rest = 0.06;
    if (demo.i === demo.plan.length) { demo = null; later(); return false; }
  }
  return true;
}

// --- Hands on ------------------------------------------------------------------------

const point = e => { const r = canvas.getBoundingClientRect(); return [clamp(e.clientX - r.left, 0, W), clamp(e.clientY - r.top, 0, H)]; };
let pen = null;
canvas.addEventListener('pointerdown', e => {
  if (e.button || pen !== null) return;
  if (example) { wipe(); say.textContent = YOURS; }
  pen = e.pointerId;
  canvas.setPointerCapture(pen);
  clearTimeout(timer);
  live = [point(e)];
  s.wake();
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId !== pen || !live) return;
  for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
    const q = point(m);
    if (dist(q, live[live.length - 1]) > 1.5) live.push(q);
  }
  s.wake();
});
function lift(e) {
  if (e.pointerId !== pen) return;
  pen = null;
  if (live && live.length > 2 && e.type === 'pointerup') strokes.push(live);
  live = null;
  later();
  s.wake();
}
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);

root.querySelector('[data-undo]').addEventListener('click', () => {
  if (demo || example) wipe(); else strokes.pop();
  settle();
});
root.querySelector('[data-clear]').addEventListener('click', () => { wipe(); settle(); });
root.querySelector('[data-example]').addEventListener('click', showExample);
