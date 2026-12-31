// One slide, many designs. The content never changes: a title, a sentence and
// four numbers. Each design is a function that says where every piece goes, and
// the button sends the pieces flying from one design to the next.
import { C, stage, reduced } from './stage.js';

const root = document.querySelector('[data-redesign]');
const canvas = root.querySelector('canvas');

const TITLE = 'Sunlight takes eight minutes to reach Earth'.split(' ');
const SUB = 'Look up and you see the Sun as it was eight minutes ago.'.split(' ');
const ITEMS = [['Mercury', 3.2, '3 min'], ['Venus', 6, '6 min'], ['Earth', 8.3, '8 min'], ['Mars', 12.7, '13 min']];
const EARTH = 2, MOST = 12.7;
const WEIGHT = { title: 800, sub: 500, name: 600, value: 800 };

const BLUE = '#2a49c9', WHITE = '#ffffff';
// main and hot fill the shapes; hot is Earth's. onMain and onHot are text on them.
const COLORS = {
  light: { bg: WHITE, fg: C.ink, sun: C.yellow, main: BLUE, hot: C.magenta, onMain: WHITE, onHot: WHITE },
  dark: { bg: C.ink, fg: C.free, sun: C.yellow, main: '#8fa39d', hot: '#3cc3e6', onMain: C.ink, onHot: C.ink },
  yellow: { bg: C.yellow, fg: C.ink, sun: WHITE, main: C.ink, hot: C.magenta, onMain: WHITE, onHot: WHITE },
  blue: { bg: BLUE, fg: WHITE, sun: WHITE, main: '#a9b8f5', hot: C.yellow, onMain: C.ink, onHot: C.ink },
  mist: { bg: C.unknown, fg: C.ink, sun: C.yellow, main: C.free, hot: C.magenta, onMain: C.ink, onHot: WHITE },
  pink: { bg: C.magenta, fg: WHITE, sun: C.yellow, main: '#ffc4e0', hot: C.ink, onMain: C.ink, onHot: WHITE },
};

let u = 8, v = 4, W = 0, H = 0;
const pen = document.createElement('canvas').getContext('2d');
const px = size => Math.max(size * u, 11);
function wide(text, size, kind) {
  pen.font = `${WEIGHT[kind]} ${px(size)}px Overpass, sans-serif`;
  return pen.measureText(text).width;
}

// Positions are given in percent: x and sizes of the width, y of the height.
function sheet(colors) {
  const parts = { bg: { c: colors.bg } };
  const box = (key, x, y, w, h, c, r = 0) => { parts[key] = { x, y, w, h, r, c, a: 1 }; };
  return {
    parts,
    rect: (key, x, y, w, h, c) => box(key, x * u, y * v, w * u, h * v, c),
    disc: (key, x, y, r, c) => box(key, (x - r) * u, y * v - r * u, 2 * r * u, 2 * r * u, c, r * u),
    text(key, kind, words, x, y, size, c, align = 0) {
      parts[key] = { x: x * u - wide(words, size, kind) * align, y: y * v, size: px(size), c, a: 1 };
    },
    // Wraps from a first baseline at y, and returns the last baseline.
    flow(kind, words, x, y, size, max, c, lead) {
      const gap = wide(' ', size, kind);
      let at = 0, line = y * v;
      words.forEach((word, i) => {
        const w = wide(word, size, kind);
        if (at && at + w > max * u) { at = 0; line += px(size) * lead; }
        parts[kind + i] = { x: x * u + at, y: line, size: px(size), c, a: 1 };
        at += w + gap;
      });
      return line / v;
    },
  };
}
const each = f => ITEMS.forEach(([name, min, label], i) => f(i, min, name, label));

const DESIGNS = {
  journey(s, c) {
    s.disc('sun', 0, 68, 19, c.sun);
    const last = s.flow('title', TITLE, 26, 17, 5.8, 70, c.fg, 1.08);
    s.flow('sub', SUB, 26, last + 9, 2.5, 66, c.fg, 1.35);
    s.rect('line', 19, 67.7, 81, 0.6, c.fg);
    each((i, min, name, label) => {
      const x = 23 + (min / MOST) * 67;
      s.disc('shape' + i, x, 68, [1.7, 2.7, 3.2, 2.2][i], i === EARTH ? c.hot : c.main);
      s.text('name' + i, 'name', name, x, 86, 2.4, c.fg, 0.5);
      s.text('value' + i, 'value', label, x, 57, 2.9, c.fg, 0.5);
    });
  },
  bars(s, c) {
    s.disc('sun', 91, 15, 4, c.sun);
    s.flow('title', TITLE, 6, 16, 4.6, 74, c.fg, 1.1);
    s.flow('sub', SUB, 6, 93, 2.3, 88, c.fg, 1.3);
    each((i, min, name, label) => {
      const y = 36 + i * 12.6;
      s.rect('shape' + i, 20, y, (min / MOST) * 62, 9, i === EARTH ? c.hot : c.main);
      s.text('name' + i, 'name', name, 6, y + 6.4, 2.6, c.fg);
      s.text('value' + i, 'value', label, 21.6 + (min / MOST) * 62, y + 6.6, 3, c.fg);
    });
  },
  number(s, c) {
    s.disc('sun', 86, 50, 31, c.sun);
    const on = c.sun === C.yellow || c.sun === WHITE ? C.ink : c.fg;
    s.text('value2', 'value', '8 min', 5.5, 46, 17.5, c.fg);
    s.text('name2', 'name', 'Earth', 9, 15, 2.8, c.fg);
    const last = s.flow('title', TITLE, 6, 64, 4, 44, c.fg, 1.12);
    s.flow('sub', SUB, 6, last + 9, 2.2, 42, c.fg, 1.3);
    s.disc('shape2', 7, 13.2, 1, c.hot === c.sun ? c.fg : c.hot);
    [0, 1, 3].forEach((i, row) => {
      const y = 32 + row * 20;
      s.disc('shape' + i, 65.5, y - 2, 1.3, C.ink);
      s.text('name' + i, 'name', ITEMS[i][0], 69, y, 2.8, on);
      s.text('value' + i, 'value', ITEMS[i][2], 95, y, 3.4, on, 1);
    });
  },
  columns(s, c) {
    s.disc('sun', 6, 100, 11, c.sun);
    const last = s.flow('title', TITLE, 6, 18, 5.4, 36, c.fg, 1.08);
    s.flow('sub', SUB, 22, Math.max(last + 10, 74), 2.3, 21, c.fg, 1.3);
    each((i, min, name, label) => {
      const h = (min / MOST) * 78, x = 48 + i * 13;
      s.rect('shape' + i, x, 100 - h, 11.4, h, i === EARTH ? c.hot : c.main);
      s.text('name' + i, 'name', name, x + 5.7, 95, 2.3, i === EARTH ? c.onHot : c.onMain, 0.5);
      s.text('value' + i, 'value', label, x + 5.7, 97 - h, 3, c.fg, 0.5);
    });
  },
  cards(s, c) {
    s.disc('sun', 90, 17, 5, c.sun);
    s.flow('title', TITLE, 6, 17, 5, 72, c.fg, 1.1);
    s.flow('sub', SUB, 6, 93, 2.3, 88, c.fg, 1.3);
    each((i, min, name, label) => {
      const x = 6 + i * 22.4, on = i === EARTH ? c.onHot : c.onMain;
      s.rect('shape' + i, x, 41, 20.8, 41, i === EARTH ? c.hot : c.main);
      s.text('name' + i, 'name', name, x + 2, 51, 2.5, on);
      s.text('value' + i, 'value', label, x + 2, 76, 5.4, on);
    });
  },
  orbits(s, c) {
    const last = s.flow('title', TITLE, 6, 18, 5.4, 40, c.fg, 1.08);
    s.flow('sub', SUB, 6, last + 10, 2.3, 34, c.fg, 1.35);
    const reach = [18, 29, 40, 52];
    s.disc('sun', 100, 100, 7, c.sun);
    each((i, min, name, label) => {
      s.disc('shape' + i, 100, 100, reach[i], i === EARTH ? c.hot : i % 2 ? c.main : c.bg);
      const x = 100 - reach[i] + (i ? 1.4 : 2.4), on = i === EARTH ? c.onHot : i % 2 ? c.onMain : c.fg;
      s.text('name' + i, 'name', name, x, 95, 2.1, on);
      s.text('value' + i, 'value', label, x, 88.5, 2.6, on);
    });
    s.stack = ['shape3', 'shape2', 'shape1', 'shape0', 'sun'];
  },
  poster(s, c) {
    s.disc('sun', 82, 30, 15, c.sun);
    s.flow('title', TITLE, 5.6, 28, 8.1, 91, c.sun === WHITE ? C.ink : c.fg, 1.02);
    s.flow('sub', SUB, 72, 78, 2.2, 23, c.fg, 1.35);
    s.rect('line', 6, 68, 88, 0.7, c.fg);
    each((i, min, name, label) => {
      const x = 6 + i * 16;
      s.disc('shape' + i, x + 1, 77, 1, i === EARTH ? c.hot : c.main);
      s.text('name' + i, 'name', name, x + 3, 78.6, 2.4, c.fg);
      s.text('value' + i, 'value', label, x, 91, 4, c.fg);
    });
  },
  split(s, c) {
    s.rect('panel', 0, 0, 44, 100, c.hot);
    s.disc('sun', 44, 100, 13, c.sun);
    const last = s.flow('title', TITLE, 5, 18, 5.2, 36, c.onHot, 1.08);
    s.flow('sub', SUB, 5, last + 10, 2.2, 25, c.onHot, 1.3);
    each((i, min, name, label) => {
      const y = 24 + i * 19;
      s.rect('shape' + i, 60, y + 4.4, 34, 0.7, c.fg);
      s.text('name' + i, 'name', name, 60, y, 3, c.fg);
      s.text('value' + i, 'value', label, 94, y, 4.6, c.fg, 1);
    });
  },
};
// Colour schemes that suit each design.
const SUITS = {
  journey: ['dark', 'blue', 'light'], bars: ['light', 'mist', 'yellow', 'dark'], number: ['yellow', 'dark', 'pink', 'mist'],
  columns: ['blue', 'light', 'pink', 'dark'], cards: ['mist', 'blue', 'light', 'pink'], orbits: ['pink', 'dark', 'light', 'blue'],
  poster: ['light', 'mist'], split: ['light', 'mist', 'dark'],
};

const KEYS = ['panel', 'sun', 'line', ...ITEMS.map((_, i) => 'shape' + i),
  ...TITLE.map((_, i) => 'title' + i), ...SUB.map((_, i) => 'sub' + i), ...ITEMS.flatMap((_, i) => ['name' + i, 'value' + i])];
const words = key => {
  const [, kind, i] = key.match(/^([a-z]+?)(\d+)$/) || [];
  return kind === 'title' ? TITLE[i] : kind === 'sub' ? SUB[i] : kind === 'name' ? ITEMS[i][0] : kind === 'value' ? ITEMS[i][2] : null;
};

function lay(design, color) {
  const s = sheet(COLORS[color]);
  DESIGNS[design](s, COLORS[color]);
  for (const key of KEYS) if (!s.parts[key]) s.parts[key] = null;
  return { design, color, parts: s.parts, stack: s.stack || KEYS.slice(0, 7) };
}

// --- Moving from one design to the next -----------------------------------------

const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const paint = c => `rgb(${c.map(Math.round).join()})`;
const solid = p => p && { ...p, c: typeof p.c === 'string' ? rgb(p.c) : p.c };

let now = {}, moves = [], scene = null, clock = 0;

function go(next, build) {
  scene = next;
  clock = 0;
  moves = ['bg', ...KEYS].map((key, k) => {
    let to = solid(next.parts[key]), from = now[key];
    const isText = words(key) !== null;
    // Pieces a design doesn't use shrink away; new ones grow from a point.
    const dot = p => (isText || !('w' in p) ? { ...p, a: 0 } : { ...p, x: p.x + p.w / 2, y: p.y + p.h / 2, w: 0, h: 0, r: 0 });
    if (!to && !from) return null;
    if (!to) to = dot(from);
    if (!from) from = isText ? { ...to, a: 0, y: to.y + (build ? 1.5 * u : 0) } : key === 'bg' ? { c: rgb(WHITE) } : dot(to);
    // Built from nothing, a slide arrives in reading order. Redesigned, it all moves at once.
    const order = key === 'bg' ? 0 : key.startsWith('title') ? 0.35 + +key.slice(5) * 0.09 : key.startsWith('sub') ? 1.15 + +key.slice(3) * 0.035
      : isText ? 1.75 + key.slice(-1) * 0.12 : key.startsWith('shape') ? 1.6 + key.slice(-1) * 0.12 : 0.15;
    return { key, from, to, fade: !build && key.startsWith('sub'), wait: build ? order : key.startsWith('sub') ? 0 : (k % 7) * 0.025, time: build ? 0.5 : 0.85 };
  }).filter(Boolean);
  if (reduced) clock = 9;
  s.wake();
}

function step() {
  let moving = false;
  for (const m of moves) {
    const t = Math.max(0, Math.min(1, (clock - m.wait) / m.time)), e = ease(t);
    if (t < 1) moving = true;
    if (m.fade) {
      // The small sentence fades out and in again; its words flying about is a mess.
      now[m.key] = t < 0.3 ? { ...m.from, a: m.from.a * (1 - t / 0.3) } : { ...m.to, a: m.to.a * Math.max(0, (t - 0.7) / 0.3) };
      continue;
    }
    const p = {};
    for (const k in m.to) p[k] = k === 'c' ? m.from.c.map((q, i) => mix(q, m.to.c[i], e)) : mix(m.from[k] ?? m.to[k], m.to[k], e);
    now[m.key] = p;
  }
  if (!moving) {
    moves = [];
    for (const key of KEYS) if (scene && !scene.parts[key]) delete now[key];
  }
  return moving;
}

function draw(ctx, w, h) {
  ctx.fillStyle = now.bg ? paint(now.bg.c) : WHITE;
  ctx.fillRect(0, 0, w, h);
  const shapes = [...new Set([...(scene?.stack || []), ...KEYS.slice(0, 7)])];
  for (const key of shapes) {
    const p = now[key];
    if (!p || p.w <= 0 || p.h <= 0) continue;
    ctx.fillStyle = paint(p.c);
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, Math.max(0, Math.min(p.r, p.w / 2, p.h / 2)));
    ctx.fill();
  }
  ctx.textBaseline = 'alphabetic';
  for (const key of KEYS.slice(7)) {
    const p = now[key];
    if (!p || p.a <= 0) continue;
    ctx.globalAlpha = p.a;
    ctx.fillStyle = paint(p.c);
    ctx.font = `${WEIGHT[key.replace(/\d+$/, '')]} ${p.size}px Overpass, sans-serif`;
    ctx.fillText(words(key), p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

const s = stage(canvas, {
  seen() { document.fonts.load('800 20px Overpass').catch(() => {}).then(() => { if (!scene) go(lay('journey', 'dark'), true); }); },
  resize(w, h) {
    W = w; H = h; u = W / 100; v = H / 100;
    if (!scene) {
      // Until it is scrolled to, show just the sun; the rest builds around it.
      const { bg, sun } = lay('journey', 'dark').parts;
      now = { bg: solid(bg), sun: solid(sun) };
      return;
    }
    now = {};
    go(lay(scene.design, scene.color));
    clock = 9;
  },
  frame(ctx, w, h, dt) {
    clock += dt;
    const moving = step();
    draw(ctx, w, h);
    return moving;
  },
});

// Go through every design before repeating one, and always change the colours.
const names = Object.keys(DESIGNS), used = {};
let queue = ['cards', 'number', 'orbits', 'split', 'columns', 'poster', 'bars'];
root.querySelector('[data-next]').addEventListener('click', () => {
  if (!queue.length) queue = names.filter(n => n !== scene?.design).map(n => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map(n => n[1]);
  const design = queue.shift(), suits = SUITS[design];
  used[design] = used[design] ?? 0;
  if (suits[used[design] % suits.length] === scene?.color) used[design]++;
  go(lay(design, suits[used[design]++ % suits.length]));
});
