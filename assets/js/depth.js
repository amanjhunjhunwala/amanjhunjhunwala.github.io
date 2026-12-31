// The opening photo, with depth. The pointer moves the viewpoint, so the person,
// the hills and the sky slide past each other as they would through a window.
//
// Three images: the photo, the scenery with the person removed, and a map whose
// channels are the person's outline, the person's relief and the hills' depth.
// Without WebGL, or with reduced motion, the plain photo stays as it is.
import { reduced } from './stage.js';

const root = document.querySelector('[data-depth]');
const img = root.querySelector('img');
const canvas = root.querySelector('canvas');
const hero = root.closest('header');

const VERT = `#version 300 es
in vec2 p; out vec2 s;
void main() { s = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// Shifts are fractions of the photo's width. Far things follow the viewpoint,
// near things move against it.
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D photo, behind, map;
uniform vec4 crop; uniform vec3 cam; uniform float ratio;
in vec2 s; out vec4 color;
vec2 zoom(vec2 t, vec2 c, float k) { return (t - c) / k + c; }
void main() {
  vec2 t = crop.xy + s * crop.zw, move = vec2(cam.x, cam.y * 0.5 * ratio);
  vec2 far = zoom(t, vec2(0.56, 0.5), 1.0 + 0.02 * cam.z);
  float hill = texture(map, far - move * 0.014).b;
  vec3 back = texture(behind, far - move * mix(0.019, 0.010, hill)).rgb;
  vec2 near = zoom(t, vec2(0.56, 1.0), 1.0 + 0.09 * cam.z) + move * 0.015;
  near += move * 0.007 * (texture(map, near).g - 0.5);
  color = vec4(mix(back, texture(photo, near).rgb, texture(map, near).r), 1.0);
}`;

// Bitmaps decoded up front. Uploading an <img> directly can give an empty
// texture in some browsers, which would turn the person into a black shape.
const load = async src => {
  const r = await fetch(src);
  if (!r.ok) throw new Error(`${src}: ${r.status}`);
  return createImageBitmap(await r.blob());
};

async function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return;
  const sources = await Promise.all([img.decode().then(() => load(img.currentSrc)), load(root.dataset.behind), load(root.dataset.map)]);

  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(program, sh);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'shader failed');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const at = name => gl.getUniformLocation(program, name);
  const textures = sources.map(() => gl.createTexture());
  const upload = () => sources.forEach((source, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, textures[i]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.uniform1i(at(['photo', 'behind', 'map'][i]), i);
  });
  const U = { crop: at('crop'), cam: at('cam') };
  gl.uniform1f(at('ratio'), img.naturalWidth / img.naturalHeight);

  let W = 0, H = 0, crop, raf = 0, last = 0, visible = true, sway = 0;
  const cam = { x: 0, y: 0, z: 0 }, goal = { x: 0, y: 0, z: 0 };

  function size() {
    const r = root.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    // Match the img exactly: object-fit cover, its object-position and scale.
    const css = getComputedStyle(img), [px, py] = css.objectPosition.split(' ').map(v => parseFloat(v) / 100);
    const extra = new DOMMatrix(css.transform).a;
    const k = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    const inset = (1 - 1 / extra) / 2;
    crop = [((w - W) * px + W * inset) / w, ((h - H) * py + H * inset) / h, W / extra / w, H / extra / h];
    gl.uniform4f(U.crop, ...crop);
  }
  function draw() {
    gl.uniform3f(U.cam, cam.x, cam.y, cam.z);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // Seen straight on, the render must look like the photo it replaces.
  function matchesPhoto() {
    const c = document.createElement('canvas'), n = 24;
    c.width = n * 2; c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true }), w = img.naturalWidth, h = img.naturalHeight;
    g.imageSmoothingQuality = 'high';
    draw();
    // Shrink through a middle size, so both are averaged rather than sampled.
    const mid = document.createElement('canvas'), m = mid.getContext('2d');
    mid.width = mid.height = n * 8;
    m.imageSmoothingQuality = 'high';
    m.drawImage(canvas, 0, 0, n * 8, n * 8);
    g.drawImage(mid, n, 0, n, n);
    m.drawImage(img, crop[0] * w, crop[1] * h, crop[2] * w, crop[3] * h, 0, 0, n * 8, n * 8);
    g.drawImage(mid, 0, 0, n, n);
    const a = g.getImageData(0, 0, n, n).data, b = g.getImageData(n, 0, n, n).data;
    let off = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 120) off++;
    return off < n * n * 0.04;
  }
  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (sway) {
      // Once, on arrival: a slow look left and right, to show there is depth.
      const t = (now - sway) / 3200;
      goal.x = t < 1 ? Math.sin(t * Math.PI * 2) * 0.75 * Math.sin(t * Math.PI) : 0;
      if (t >= 1) sway = 0;
    }
    const k = 1 - Math.exp(-dt * 6);
    let moving = !!sway;
    for (const a of ['x', 'y', 'z']) {
      cam[a] += (goal[a] - cam[a]) * k;
      if (Math.abs(goal[a] - cam[a]) > 0.0008) moving = true; else cam[a] = goal[a];
    }
    draw();
    if (moving) wake();
  }
  function wake() {
    if (raf || !visible) return;
    if (performance.now() - last > 100) last = performance.now() - 16;
    raf = requestAnimationFrame(tick);
  }

  size();
  for (let tries = 0; ; tries++) {
    upload();
    if (matchesPhoto()) break;
    if (tries === 2) throw new Error('the 3D view did not match the photo');
    await new Promise(r => setTimeout(r, 150));
  }
  sources.forEach(s => s.close());

  const clamp = v => Math.max(-1, Math.min(1, v));
  let from = null;
  hero.addEventListener('pointerdown', e => { from = { x: e.clientX, cam: goal.x }; });
  hero.addEventListener('pointermove', e => {
    sway = 0;
    if (e.pointerType === 'touch') { if (from) goal.x = clamp(from.cam + (e.clientX - from.x) / (W * 0.4)); }
    else { goal.x = clamp((e.clientX / innerWidth) * 2 - 1); goal.y = clamp((e.clientY / Math.min(H, innerHeight)) * 2 - 1); }
    wake();
  });
  hero.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') { goal.x = goal.y = 0; wake(); } });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { from = null; });
  addEventListener('scroll', () => { goal.z = Math.max(0, Math.min(1, scrollY / hero.offsetHeight)); wake(); }, { passive: true });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(root);
  // Resizing a canvas clears it, so redraw before the browser paints.
  new ResizeObserver(() => { size(); draw(); }).observe(root);
  canvas.addEventListener('webglcontextlost', () => { visible = false; root.classList.remove('is-ready'); });

  goal.z = cam.z = Math.max(0, Math.min(1, scrollY / hero.offsetHeight));
  size(); draw();
  root.classList.add('is-ready');
  if (scrollY < 10) { sway = performance.now() + 500; setTimeout(wake, 500); }
}

if (!reduced) start().catch(e => console.warn('Showing the plain photo.', e));
