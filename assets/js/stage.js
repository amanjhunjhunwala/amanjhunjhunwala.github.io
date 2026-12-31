export const C = {
  ink: '#11181b', unknown: '#b5c6c1', free: '#f4f7f5',
  magenta: '#e0047a', cyan: '#009fc4', yellow: '#ffd60a',
};

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// True if anything at all has been painted on a canvas.
function hasInk(canvas) {
  const n = 24, c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return true;
  g.drawImage(canvas, 0, 0, n, n);
  return g.getImageData(0, 0, n, n).data.some((v, i) => i % 4 === 3 && v);
}

// Owns sizing, visibility and the animation loop for one canvas.
// frame(ctx, w, h, dt) returns true to keep animating; otherwise the loop
// sleeps until wake() is called or the canvas is resized.
// seen() fires once, when the canvas is properly in view.
//
// Browsers sometimes refuse a canvas its context, or drop it later, which
// leaves an empty box. When that happens a new canvas is laid over the old one,
// which stays underneath to keep its size and its event listeners.
export function stage(canvas, { resize, frame, seen, maxDpr = 2 }) {
  let surface = canvas, ctx = canvas.getContext('2d');
  let w = 0, h = 0, visible = false, raf = 0, last = 0, spares = 0;

  const wake = () => { if (!raf && visible && w) raf = requestAnimationFrame(tick); };
  function tick(t) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
    last = t;
    if (ctx && frame(ctx, w, h, dt)) wake();
    place();
  }
  function place() {
    if (surface !== canvas) Object.assign(surface.style, { left: `${canvas.offsetLeft}px`, top: `${canvas.offsetTop}px`, width: `${w}px`, height: `${h}px` });
  }
  function fit() {
    const dpr = Math.min(maxDpr, devicePixelRatio || 1);
    for (const c of new Set([canvas, surface])) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    place();
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    return dpr;
  }
  function redraw() {
    fit();
    if (ctx) frame(ctx, w, h, 0);
    wake();
  }
  function check() {
    if (!w || (ctx && hasInk(surface)) || spares === 3) return;
    spares++;
    if (surface !== canvas) surface.remove();
    surface = document.createElement('canvas');
    surface.setAttribute('aria-hidden', 'true');
    surface.style.cssText = 'position:absolute;pointer-events:none;outline:0';
    canvas.after(surface);
    ctx = surface.getContext('2d');
    listen(surface);
    redraw();
    if (!ctx || !hasInk(surface)) setTimeout(check, 400);
  }
  function listen(c) { c.addEventListener('contextrestored', () => { if (c === surface && w) redraw(); }); }
  listen(canvas);

  new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || (Math.abs(r.width - w) < 1 && Math.abs(r.height - h) < 1)) return;
    w = r.width; h = r.height;
    // Not every demo passes resize(), so size the canvas before calling it.
    const dpr = fit();
    resize?.(w, h, dpr);
    // Draw straight away, so there is never an empty box to scroll to.
    if (ctx) frame(ctx, w, h, 0);
    check();
    wake();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !visible) check();
    visible = e.isIntersecting;
    if (seen && e.intersectionRatio > 0.24) { seen(); seen = null; }
    wake();
  }, { threshold: [0, 0.25] }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && visible) { check(); wake(); } });
  return { wake };
}

// Small seedable generator, so the demos look the same on every visit.
export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
