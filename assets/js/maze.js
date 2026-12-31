// A robot learns to cross the page. The letters are its walls.
//
// This is model-based reinforcement learning on a grid (Dyna style). The robot
// starts with no map. It tries actions it hasn't tried, remembers which ones
// ended in a crash, and once it has touched the goal it plans by sweeping value
// updates over the transitions it has learned. It never reads `wall` except to
// find out what happened when it moved.
import { C, reduced } from './util.js';

const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];
const COST = DX.map((x, i) => Math.hypot(x, DY[i]));
const UNTRIED = 0, FREE = 1, CRASH = 2;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export function maze(root) {
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const crashOut = root.querySelector('[data-crashes]');
  const statusOut = root.querySelector('[data-status]');
  const pauseBtn = root.querySelector('[data-pause]');

  let W, H, dpr, size, cols, rows, n;
  let wall, painted, model, tries, seen, dist, next;
  let field, fieldCtx, fieldImg, marks, marksCtx;
  let robot, start, goal, phase, crashes, clock, budget, trail, pos, heading;
  let settled, dirty, raf = 0, last = 0, visible = true, paused = false;

  const at = (x, y) => y * cols + x;
  const cx = s => ((s % cols) + 0.5) * size;
  const cy = s => (Math.floor(s / cols) + 0.5) * size;

  // --- Reading the page into walls -------------------------------------

  function glyphs() {
    const box = root.getBoundingClientRect(), out = [];
    root.querySelectorAll('[data-glyphs]').forEach(el => {
      const style = getComputedStyle(el);
      const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walk.nextNode()) {
        const node = walk.currentNode;
        for (let i = 0; i < node.length; i++) {
          if (!node.data[i].trim()) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const r = range.getBoundingClientRect();
          out.push({ ch: node.data[i], font, x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height });
        }
      }
    });
    return out;
  }

  function rasterise(letters) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W); c.height = Math.ceil(H);
    const g = c.getContext('2d', { willReadFrequently: true });
    for (const l of letters) {
      g.font = l.font;
      g.fillText(l.ch, l.x, l.y + g.measureText(l.ch).fontBoundingBoxAscent);
    }
    const box = root.getBoundingClientRect();
    root.querySelectorAll('[data-wall]').forEach(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = el.matches('button, [data-wall=box]') ? [el.getBoundingClientRect()] : range.getClientRects();
      for (const r of rects) g.fillRect(r.left - box.left - 3, r.top - box.top, r.width + 6, r.height);
    });
    const px = g.getImageData(0, 0, c.width, c.height).data;
    wall = new Uint8Array(n);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let hit = 0, total = 0;
      const y1 = Math.min(c.height, (y + 1) * size), x1 = Math.min(c.width, (x + 1) * size);
      for (let py = Math.floor(y * size); py < y1; py += 2)
        for (let q = Math.floor(x * size); q < x1; q += 2) { total++; if (px[(py * c.width + q) * 4 + 3] > 100) hit++; }
      if (hit > total * 0.22) wall[at(x, y)] = 1;
    }
  }

  // What actually happens when the robot at `s` tries action `a`.
  function world(s, a) {
    const x = s % cols, y = (s - x) / cols, nx = x + DX[a], ny = y + DY[a];
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) return -1;
    if (wall[at(nx, ny)] || wall[at(nx, y)] || wall[at(x, ny)]) return -1;
    return at(nx, ny);
  }

  function reachable(from) {
    const ok = new Uint8Array(n), queue = [from];
    ok[from] = 1;
    for (let i = 0; i < queue.length; i++)
      for (let a = 0; a < 8; a++) {
        const t = world(queue[i], a);
        if (t >= 0 && !ok[t]) { ok[t] = 1; queue.push(t); }
      }
    return ok;
  }

  function nearest(px, py, ok) {
    let best = -1, bd = Infinity;
    for (let s = 0; s < n; s++) if (ok ? ok[s] : !wall[s]) {
      const d = (cx(s) - px) ** 2 + (cy(s) - py) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // --- Learning ----------------------------------------------------------

  function bump(s, a) {
    crashes++;
    const wx = (s % cols) + DX[a], wy = Math.floor(s / cols) + DY[a];
    if (wx < 0 || wy < 0 || wx >= cols || wy >= rows) return;
    marksCtx.beginPath();
    marksCtx.arc(cx(s) + DX[a] * size * 0.42, cy(s) + DY[a] * size * 0.42, Math.max(1.1, size * 0.15), 0, 7);
    marksCtx.fill();
  }

  function act(s, a) {
    const t = world(s, a), k = s * 8 + a;
    tries[k]++;
    if (t < 0) {
      const wasFree = model[k] === FREE;
      model[k] = CRASH;
      bump(s, a);
      if (wasFree) replan();
      return s;
    }
    model[k] = FREE;
    model[t * 8 + ((a + 4) & 7)] = FREE;
    if (!seen[t]) { seen[t] = 1; dirty = true; }
    return t;
  }

  // Prefer actions never tried, then the least tried, never a known crash.
  function explore(s) {
    const spin = (Math.random() * 8) | 0;
    let best = -1, least = Infinity;
    for (let i = 0; i < 8; i++) {
      const a = (i + spin) & 7, k = s * 8 + a;
      if (model[k] === CRASH) continue;
      const c = model[k] === UNTRIED ? -1 : tries[k];
      if (c < least) { least = c; best = a; }
    }
    return best;
  }

  function greedy(s) {
    let best = -1, low = Infinity;
    for (let a = 0; a < 8; a++) if (model[s * 8 + a] === FREE) {
      const d = COST[a] + dist[s + DY[a] * cols + DX[a]];
      if (d < low) { low = d; best = a; }
    }
    return best;
  }

  // One synchronous sweep of value updates; the wave moves one cell outward.
  function sweep() {
    let changed = false;
    for (let s = 0; s < n; s++) {
      let v = dist[s];
      if (seen[s]) for (let a = 0; a < 8; a++) if (model[s * 8 + a] === FREE) {
        const d = COST[a] + dist[s + DY[a] * cols + DX[a]];
        if (d < v - 1e-4) v = d;
      }
      if (v !== dist[s]) changed = true;
      next[s] = v;
    }
    [dist, next] = [next, dist];
    if (changed) dirty = true;
    return changed;
  }

  function replan() {
    dist.fill(Infinity);
    if (seen[goal]) dist[goal] = 0;
    settled = false;
    dirty = true;
  }

  // --- Phases: learn -> plan -> drive -> rest ----------------------------

  const SAY = {
    learn: 'It starts blind and finds the letters by running into them.',
    drive: 'It found a way through. Now it drives the route it learned.',
    rest: 'Arrived. Pick any spot and it will find its way there.',
    stuck: 'It’s walled in. Move the goal, or start over.',
  };
  function enter(p) {
    phase = p;
    if (statusOut && SAY[p]) statusOut.textContent = SAY[p];
  }

  function tickLearn(dt) {
    clock += dt;
    // Slow enough to watch at first, then exponentially faster.
    budget += dt * Math.min(2e6, 26 * Math.exp(0.85 * Math.max(0, clock - 2.5)));
    const stop = performance.now() + 9;
    while (budget >= 1) {
      budget--;
      robot = act(robot, explore(robot));
      trail.push(robot);
      if (robot === goal) {
        trail = [];
        replan();
        enter('plan');
        return;
      }
      if ((budget & 255) === 0 && performance.now() > stop) { budget = 0; break; }
    }
    if (trail.length > 70) trail = trail.slice(-70);
    pos = { x: cx(robot), y: cy(robot) };
  }

  let home = false, hurry = false;
  function tickPlan() {
    for (let i = hurry ? 8 : 1; i > 0 && !settled; i--) settled = !sweep();
    if (!settled) return;
    if (dist[robot] < Infinity) {
      if (robot === goal && !home) { robot = start; pos = { x: cx(robot), y: cy(robot) }; }
      home = true;
      if (!hurry) trail = [robot];
      hurry = false;
      budget = 0;
      enter('drive');
    } else {
      clock = 5;
      budget = 0;
      enter('learn');
    }
  }

  function tickDrive(dt) {
    budget += dt * 500 / size;
    while (budget >= 1) {
      budget--;
      if (robot === goal) break;
      const before = crashes, a = greedy(robot);
      if (a < 0) { enter('plan'); replan(); return; }
      robot = act(robot, a);
      if (crashes > before) { hurry = true; enter('plan'); return; }
      heading = Math.atan2(DY[a], DX[a]);
      trail.push(robot);
    }
    const k = 1 - Math.exp(-dt * 26);
    pos.x += (cx(robot) - pos.x) * k;
    pos.y += (cy(robot) - pos.y) * k;
    if (robot === goal && Math.hypot(cx(robot) - pos.x, cy(robot) - pos.y) < 0.6) enter('rest');
  }

  // Run the whole thing without showing the work.
  function solveNow() {
    for (let i = 0; robot !== goal && i < 4e7; i++) robot = act(robot, explore(robot));
    replan();
    while (sweep());
    settled = true;
    robot = start;
    trail = [robot];
    for (let i = 0; robot !== goal && i < n; i++) trail.push(robot = act(robot, greedy(robot)));
    pos = { x: cx(robot), y: cy(robot) };
    home = true;
    enter('rest');
  }

  // --- Drawing -------------------------------------------------------------

  const UNKNOWN = rgb(C.unknown), OPEN = rgb(C.free), GOLD = rgb(C.yellow), INK = rgb(C.ink);
  function paintField() {
    const d = fieldImg.data, reach = Math.max(cols, rows) * 0.42;
    for (let s = 0, i = 0; s < n; s++, i += 4) {
      let c = UNKNOWN, k = 0, base = UNKNOWN;
      if (painted[s]) base = INK;
      else if (seen[s]) {
        base = OPEN;
        if (dist[s] < Infinity) {
          k = Math.exp(-dist[s] / reach);
          c = GOLD;
          if (dist[s] % 9 < 1.05) k = Math.min(1, k * 1.25 + 0.16);
        }
      }
      d[i] = base[0] + (c[0] - base[0]) * k;
      d[i + 1] = base[1] + (c[1] - base[1]) * k;
      d[i + 2] = base[2] + (c[2] - base[2]) * k;
      d[i + 3] = 255;
    }
    fieldCtx.putImageData(fieldImg, 0, 0);
    dirty = false;
  }

  function draw() {
    if (dirty) paintField();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(field, 0, 0, cols * size, rows * size);
    ctx.drawImage(marks, 0, 0, W, H);

    if (trail.length > 1) {
      ctx.beginPath();
      trail.forEach((s, i) => i ? ctx.lineTo(cx(s), cy(s)) : ctx.moveTo(cx(s), cy(s)));
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.lineWidth = phase === 'learn' ? 1.5 : Math.max(2.5, size * 0.32);
      ctx.strokeStyle = C.magenta;
      ctx.stroke();
    }
    const gx = cx(goal), gy = cy(goal), r = Math.max(7, size * 0.95);
    ctx.fillStyle = C.ink;
    ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fill();
    ctx.fillStyle = C.yellow;
    ctx.beginPath(); ctx.arc(gx, gy, r * 0.62, 0, 7); ctx.fill();

    const b = Math.max(6, size * 0.8);
    ctx.fillStyle = C.magenta;
    ctx.strokeStyle = C.free;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(pos.x, pos.y, b, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.free;
    ctx.beginPath(); ctx.arc(pos.x + Math.cos(heading) * b * 0.45, pos.y + Math.sin(heading) * b * 0.45, b * 0.26, 0, 7); ctx.fill();
    if (crashOut) crashOut.textContent = crashes.toLocaleString('en');
  }

  function tick(t) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
    last = t;
    if (!paused) {
      if (phase === 'learn') tickLearn(dt);
      else if (phase === 'plan') tickPlan();
      else if (phase === 'drive') tickDrive(dt);
    }
    draw();
    if (!paused && phase !== 'rest' && phase !== 'stuck') wake();
  }
  function wake() { if (!raf && visible && n) raf = requestAnimationFrame(tick); }

  // --- Setup and controls ----------------------------------------------------

  // Status messages wrap to different heights. Reserve the tallest up front, so
  // the page never shifts away from the walls the robot has learned.
  function reserveStatus() {
    const box = statusOut?.parentElement;
    if (!box) return;
    box.style.minHeight = '';
    const tall = Math.max(...Object.values(SAY).map(t => { statusOut.textContent = t; return box.offsetHeight; }));
    box.style.minHeight = `${tall}px`;
    statusOut.textContent = SAY.learn;
  }

  function build(instant) {
    reserveStatus();
    const r = root.getBoundingClientRect();
    W = r.width; H = r.height;
    dpr = Math.min(2, devicePixelRatio || 1);
    size = Math.max(4.5, Math.min(12, W / 118));
    cols = Math.ceil(W / size); rows = Math.ceil(H / size); n = cols * rows;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);

    const letters = glyphs();
    rasterise(letters);
    painted = new Uint8Array(n);
    model = new Uint8Array(n * 8); tries = new Uint32Array(n * 8); seen = new Uint8Array(n);
    dist = new Float32Array(n).fill(Infinity); next = new Float32Array(n);

    field = document.createElement('canvas'); field.width = cols; field.height = rows;
    fieldCtx = field.getContext('2d'); fieldImg = fieldCtx.createImageData(cols, rows);
    marks = document.createElement('canvas'); marks.width = canvas.width; marks.height = canvas.height;
    marksCtx = marks.getContext('2d'); marksCtx.scale(dpr, dpr); marksCtx.fillStyle = C.magenta;

    const [sx, sy] = ((W < 760 && root.dataset.startNarrow) || root.dataset.start).split(',').map(Number);
    start = robot = nearest(sx * W, sy * H);
    const g = letters[+root.dataset.goalChar];
    goal = nearest(g.x + g.w / 2, g.y + g.h * +(root.dataset.goalY || 0.5), reachable(start));
    seen[start] = 1;
    crashes = 0; clock = 0; budget = 0; trail = []; heading = 0; settled = true; dirty = true; home = hurry = false;
    pos = { x: cx(robot), y: cy(robot) };
    enter('learn');
    if (instant) solveNow();
    wake();
  }

  function moveGoal(px, py) {
    const ok = reachable(robot);
    goal = nearest(px, py, ok);
    if (goal === robot) return draw();
    home = true;
    trail = [];
    replan();
    if (reduced) {
      const from = robot;
      start = from;
      solveNow();
    } else enter('plan');
    setPaused(false);
    wake();
  }

  function setPaused(p) {
    paused = p;
    if (pauseBtn) pauseBtn.textContent = p ? 'Resume' : 'Pause';
    wake();
  }

  let drag = null;
  const local = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function brush(px, py) {
    const x0 = Math.floor(px / size), y0 = Math.floor(py / size);
    for (let y = y0 - 1; y <= y0; y++) for (let x = x0 - 1; x <= x0; x++) {
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const s = at(x, y);
      if (wall[s] || s === goal || Math.hypot(x - robot % cols, y - Math.floor(robot / cols)) < 3) continue;
      wall[s] = painted[s] = 1;
    }
    dirty = true;
  }
  root.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('a, button')) return;
    const [x, y] = local(e);
    drag = { x, y, moved: false, mouse: e.pointerType !== 'touch' };
  });
  root.addEventListener('pointermove', e => {
    if (!drag?.mouse) return;
    const [x, y] = local(e);
    const d = Math.hypot(x - drag.x, y - drag.y);
    if (!drag.moved && d < 8) return;
    for (let i = 0; i <= d; i += size / 2) brush(drag.x + (x - drag.x) * i / (d || 1), drag.y + (y - drag.y) * i / (d || 1));
    drag.moved = true; drag.x = x; drag.y = y;
    wake();
  });
  addEventListener('pointercancel', () => { drag = null; });
  addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) return moveGoal(d.x, d.y);
    if (!reachable(robot)[goal]) enter('stuck');
    else if (phase === 'stuck') { replan(); enter('plan'); }
    wake();
  });

  pauseBtn?.addEventListener('click', () => setPaused(!paused));
  root.querySelector('[data-move]')?.addEventListener('click', () => {
    const ok = reachable(robot), spots = [];
    for (let s = 0; s < n; s++) if (ok[s] && Math.hypot(cx(s) - pos.x, cy(s) - pos.y) > Math.min(W, H) * 0.4) spots.push(s);
    const s = spots[(Math.random() * spots.length) | 0];
    if (s !== undefined) moveGoal(cx(s), cy(s));
  });
  root.querySelector('[data-forget]')?.addEventListener('click', () => { build(reduced); setPaused(false); });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(root);

  document.fonts.load('800 100px Overpass').catch(() => {}).then(() => document.fonts.ready).then(() => {
    build(reduced);
    root.classList.add('is-live');
    let timer;
    new ResizeObserver(() => {
      const r = root.getBoundingClientRect();
      if (Math.abs(r.width - W) < 2 && Math.abs(r.height - H) < 2) return;
      clearTimeout(timer);
      timer = setTimeout(() => build(true), 160);
    }).observe(root);
  });
}

document.querySelectorAll('[data-maze]').forEach(maze);
