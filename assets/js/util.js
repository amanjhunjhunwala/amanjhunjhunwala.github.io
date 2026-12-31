export const C = {
  ink: '#11181b', unknown: '#b5c6c1', free: '#f4f7f5',
  magenta: '#e0047a', cyan: '#009fc4', yellow: '#ffd60a',
};

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Owns sizing, visibility and the animation loop for one canvas.
// frame(ctx, w, h, dt) returns true to keep animating; otherwise the loop
// sleeps until wake() is called or the canvas is resized.
// seen() fires once, when the canvas is properly in view.
export function stage(canvas, { resize, frame, seen, maxDpr = 2 }) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, visible = false, raf = 0, last = 0;

  const wake = () => { if (!raf && visible && w) raf = requestAnimationFrame(tick); };
  function tick(t) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
    last = t;
    if (frame(ctx, w, h, dt)) wake();
  }
  new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || (Math.abs(r.width - w) < 1 && Math.abs(r.height - h) < 1)) return;
    w = r.width; h = r.height;
    const dpr = Math.min(maxDpr, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    resize?.(w, h, dpr);
    wake();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (seen && e.intersectionRatio > 0.44) { seen(); seen = null; }
    wake();
  }, { threshold: [0, 0.45] }).observe(canvas);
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
