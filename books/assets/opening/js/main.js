import * as THREE from '/assets/vendor/three-0.186.1/three.module.min.js';
import { FS_VERT, BG_FRAG, HOLE_VERT, HOLE_FRAG } from './shaders.js';
import * as L from './layout.js';
import { Book, CoverStore, disposeShared } from './books.js';
import { Perf } from './perf.js';

const Q = new URLSearchParams(location.search);
const STILL_T = 7.4;
const HOLE_QUAD = new THREE.PlaneGeometry(1, 1);                                   // composed moment for the still image and ?still=1 without ?t
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const forceStill = Q.get('still') === '1';             // test aid: one frame at ?t=, no loop, still the live renderer
const STILL_ONLY = reduced && !forceStill;             // reduced motion: the still picture, no WebGL
let T0 = Q.has('t') ? parseFloat(Q.get('t')) : (forceStill || reduced ? STILL_T : 0);
const SHIM = Q.has('shim') ? parseFloat(Q.get('shim')) : 0.06;
const DUST = Q.has('dust') ? parseFloat(Q.get('dust')) : 0.32;
const DPR_CAP = 1.5;
// theme: set by the inline script in <head> (?theme=, then the site's stored choice 'bk-theme', then the system); each theme has its own photo,
// its own measured geometry (same tools) and its own book light
const LIGHT = document.documentElement.dataset.theme === 'light';
// ?fullphoto=1 (still renderer only): the frame is exactly the whole photo, so the still image can be placed with the live layer's own map
const FULL = new URLSearchParams(location.search).get('fullphoto') === '1';
const viewAt = (W, H, g, t) => { if (!FULL || !L.isWide(W, H)) return L.viewAt(W, H, g, t); const s = W / g.image[0]; return { s, ox: 0, oy: H - g.image[1] * s, k: -1, u: 0, H0: H, headTop: g.head_top || L.HEAD_TOP, sky: g.sky || 0 }; };
// round 4 (Luis): the light page is the SAME page as the dark one in light colours. Layout (view, holes, line, orbits, rest points, labels,
// headline) always comes from the dark geometry; the light photo is registered to it (its holes measure within 0.25 photo px of the dark ones,
// tools/measure_photo.py --light), so the same affine map places both. Only the photo, the ground past its edges and the lighting differ.
const GEOM_URL = 'data/photo-geom.json', BASE = LIGHT ? 'img/base-light-' : 'img/base-';

const root = document.documentElement, stage = document.getElementById('stage'), canvas = document.getElementById('live');
const headline = document.getElementById('headline'), nav = document.getElementById('nav');
const LABELS = [0, 1, 2].map((k) => document.getElementById('topic-' + k));
let renderer, scene, sceneHoles, sceneBooks, perf = null, camera, bg, holeFx = [], covers, photo, geom, raf = 0, running = false, visible = true, faded = false, disposed = false;
let W = 0, H = 0, DPR = 1, quality = 1, t = T0, last = 0, view = null, tall = false, NOBOOKS = Q.get('nobooks') === '1';
const lanes = [];                                       // { k, i, n, lane, book, st, st1, o0, o1 }
const holes = [0, 1, 2].map(() => ({ x: 0, y: 0, R: 0, Rd: 0 }));
const ctxs = [0, 1, 2].map(() => ({ W: 0, H: 0, F: 1, hx: 0, hy: 0, R: 1, hs: 1, rects: null, soft: null, aspect: 0.78, vs: 1, vox: 0, voy: 0 }));
const faces = new Float64Array(12);
const sc = { W: 0, H: 0, F: 1, dpr: 1, zRest: 0, zFocus: 0, lineY: 0, nCap: 12 };
let rects = new Float64Array(0), labelSize = [], bodyG = null;
const ptr = { x: -1e4, y: -1e4, in: false, hover: null, lastRip: 0, lx: 0, ly: 0 };
const tmpLocal = { x: 0, y: 0 };
// (A) water drops along the pointer path (scene time), newest last; (B) is the per-book ripple + lift in books.js / the loop below
const drops = []; let lastDrop = { x: -1e4, y: -1e4, t: -9 };
function addDrop(x, y, tt, k) { drops.push({ x, y, t0: tt, k }); if (drops.length > 6) drops.shift(); lastDrop = { x, y, t: tt }; }
const prof = { n: 0, cpu: 0, gpuCall: 0, frames: new Float32Array(240), fi: 0, lastDrop: 0 };
const U = {
  uPhoto: { value: null }, uRes: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uView: { value: new THREE.Vector3() }, uImg: { value: new THREE.Vector2() },
  uHole: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uTime: { value: 0 }, uShim: { value: SHIM }, uLineY: { value: 0 },
  uImp: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uDust: { value: DUST }, uCam: { value: new THREE.Vector3() }, uBuf: { value: new THREE.Vector2(1, 1) },
  uDrop: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4()) }, uDropN: { value: 0 }, uLight: { value: LIGHT ? 1 : 0 },
  uGc: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3()) },
};

// ---------------------------------------------------------------- DOM: language, counts, headline reveal, placement, keep-out boxes
function setLang() {
  if (Q.get('lang') !== 'en') return;
  root.lang = 'en';
  document.querySelectorAll('[data-en]').forEach((el) => { el.textContent = el.classList.contains('c') ? el.textContent.replace(/ libros$/, ' ' + el.dataset.en) : el.dataset.en; });
  markDot();
}
// the headline's full stop is drawn as a small hole (css .dot); the character stays in the text
function markDot() {
  const k = headline.querySelector('.k'); if (!k || k.querySelector('.dot')) return;
  const tn = k.lastChild; if (!tn || tn.nodeType !== 3 || !/\.$/.test(tn.data)) return;
  tn.data = tn.data.slice(0, -1); const d = document.createElement('span'); d.className = 'dot'; d.textContent = '.'; k.appendChild(d);
}
LABELS.forEach((el, k) => { const c = el && el.querySelector('.c'); if (c) c.textContent = L.BOOKS_OF[k].length + ' libros'; el.setAttribute('aria-label', el.querySelector('.n').textContent + ', ' + c.textContent); });
setLang();
// the headline writes itself per character while the first books are born (live path only); plain text everywhere else
function revealHeadline() {
  if (!root.classList.contains('intro') || forceStill || Q.has('t')) return;
  let i = 0;
  headline.setAttribute('aria-label', headline.textContent.replace(/\s+/g, ' ').trim());
  const plain = [...headline.querySelectorAll('.a, .k')].map((el) => el.textContent);
  for (const part of headline.querySelectorAll('.a, .k')) {
    const frag = document.createDocumentFragment();
    part.textContent.split(/(\s+)/).forEach((tok) => {
      if (!tok || /^\s+$/.test(tok)) { frag.appendChild(document.createTextNode(' ')); return; }
      const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true');
      for (const ch of tok) { const c = document.createElement('span'); c.className = 'ch'; c.textContent = ch; c.style.setProperty('--i', i++); w.appendChild(c); }
      if (part.classList.contains('k') && /\.$/.test(tok)) w.lastChild.classList.add('dot');
      frag.appendChild(w);
    });
    part.textContent = ''; part.appendChild(frag);
  }
  headline.style.setProperty('--d', '0.55s'); headline.classList.add('rv');
  // when the last character is in, the per-character spans go away (plain text again: no layers left over the canvas)
  setTimeout(() => {
    if (disposed) return;
    headline.querySelectorAll('.a, .k').forEach((el, j) => { el.textContent = plain[j]; });
    root.classList.remove('intro'); headline.classList.remove('rv'); headline.removeAttribute('aria-label'); markDot();
  }, 550 + i * 18 + 750);
}
// nav at the top, the headline centred in the band between the nav and the hair, sized to fill it; labels on the chests
function placeDom(v) {
  const band = L.headBand(W, H, v), st = stage.style, navTop = v.k < 0 ? Math.max(14, Math.min(24, band.top + 18)) : 14;
  st.setProperty('--nav-top', navTop + 'px');
  const navB = navTop + 54, room = Math.max(60, (band.bottom - navB - 10) * (v.sky ? 0.40 : 1));
  let fs = Math.max(26, Math.min(v.sky ? 60 : 76, (room - 18) / 2.1));
  st.setProperty('--hl-fs', fs + 'px');
  // each line at most 64 percent of the measure (line 1 left, line 2 right: they overlap a little in x, never in y)
  const lines = [headline.querySelector('.a'), headline.querySelector('.k')], wide = v.k < 0;
  const lineW = () => Math.max(...lines.map((el) => el.getBoundingClientRect().width));
  const maxW = (wide ? 0.64 : 0.92) * (W - 2 * parseFloat(getComputedStyle(headline).left));
  let lw = lineW(); if (lw > maxW) { fs = Math.max(22, fs * maxW / lw); st.setProperty('--hl-fs', fs + 'px'); }
  let r = headline.getBoundingClientRect();
  for (let k = 0; k < 4 && r.height > room * 1.02 && fs > 20; k++) { fs = Math.max(20, fs * Math.sqrt(room / r.height) * 0.98); st.setProperty('--hl-fs', fs + 'px'); r = headline.getBoundingClientRect(); }   // narrow frames wrap: fit the height too
  st.setProperty('--hl-top', Math.round(navB + (v.sky ? Math.max(18, 0.06 * H) : Math.max(10, (band.bottom - navB - r.height) / 2 - 2))) + 'px');   // light: right under the nav, the rest of the sky is the books'
  placeLabels(v);
  measureKeepOut(v);
}
function placeLabels(v) {
  LABELS.forEach((el, k) => {
    const p = L.labelPose(geom, v, k);
    el.style.setProperty('--tx', p.x.toFixed(1) + 'px'); el.style.setProperty('--ty', p.y.toFixed(1) + 'px'); el.style.setProperty('--to', p.o.toFixed(3));
    el.style.pointerEvents = p.o > 0.5 ? '' : 'none'; el.tabIndex = p.o > 0.5 ? 0 : -1;
  });
}
// keep-out: the nav, the headline and the labels (with a pad for the drift and the pointer push). Read from the DOM on resize only.
const PAD = 18;
function measureKeepOut(v) {
  const sr = stage.getBoundingClientRect(), out = [];
  const add = (r) => out.push(r.left - sr.left - PAD, r.top - sr.top - PAD, r.right - sr.left + PAD, r.bottom - sr.top + PAD);
  add(nav.getBoundingClientRect());
  // the headline box is the union of its two lines' real ink boxes
  for (const el of headline.querySelectorAll('.a, .k')) { const rg = document.createRange(); rg.selectNodeContents(el); add(rg.getBoundingClientRect()); }
  labelSize = LABELS.map((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height]; });
  rects = new Float64Array(out.length + 12); rects.set(out);
  labelRects(v);
}
function labelRects(v) {   // filled in place (tall mode moves the labels every frame; a hidden label frees its box)
  const base = rects.length - 12;
  for (let k = 0; k < 3; k++) {
    const p = L.labelPose(geom, v, k), [w, h] = labelSize[k] || [0, 0], j = base + 4 * k;
    if (p.o > 0.5) { rects[j] = p.x - w / 2 - PAD; rects[j + 1] = p.y - h / 2 - PAD; rects[j + 2] = p.x + w / 2 + PAD; rects[j + 3] = p.y + h / 2 + PAD; }
    else { rects[j] = rects[j + 1] = rects[j + 2] = rects[j + 3] = -1e5; }
  }
}
// the still (a plain <img>, object-fit: cover) is moved to exactly the crop the live layer uses, so the swap cannot jump
function alignStill(v) {
  const img = document.querySelector('#still img'); if (!img) return;
  if (v.k >= 0) { img.style.left = img.style.top = img.style.width = img.style.height = img.style.objectFit = img.style.inset = ''; return; }
  // the wide still is the whole photo: placed exactly where the live layer maps it (the frame may extend past the photo with black)
  // the light still also holds the white sky above the photo (geom.still_top photo px), rendered with the books resting in it
  const top = geom.still_top || 0;
  img.style.inset = 'auto';   // first: inset is a shorthand and would reset left/top set before it
  Object.assign(img.style, { left: v.ox + 'px', top: v.oy - top * v.s + 'px', width: geom.image[0] * v.s + 'px', height: (geom.image[1] + top) * v.s + 'px', objectFit: 'fill' });
}

// ---------------------------------------------------------------- init
function webglOk() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } }
const pickSize = (need) => [1280, 1920, 2720].find((w) => w >= need) || 2720;
function supportsAvif() {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i.width === 1); i.onerror = () => res(false);
    i.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIABoAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A='; });
}
async function init() {
  geom = await fetch(GEOM_URL).then((r) => r.json());
  if (LIGHT) { const gl = await fetch('data/photo-geom-light.json').then((r) => r.json()); (gl.ground || []).forEach((c, i) => U.uGc.value[i].set(c[0], c[1], c[2])); }
  L.useOrbit(geom.orbit); bodyG = L.bodyGrid(geom.body);
  if (Q.get('scroll') === '1') {   // test aid: a tall page under the opening, to check the scroll fade (the real page provides its own content)
    document.body.style.overflow = 'auto'; document.body.style.height = 'auto'; stage.style.position = 'sticky'; stage.style.top = '0';
    const sp = document.createElement('div'); sp.style.height = '3000px'; sp.setAttribute('aria-hidden', 'true'); document.body.appendChild(sp);
  }
  W = Math.max(1, stage.clientWidth); H = Math.max(1, stage.clientHeight); tall = !L.isWide(W, H);
  const v0 = viewAt(W, H, geom, T0);
  alignStill(v0); placeDom(v0);
  if (document.fonts) document.fonts.ready.then(() => { if (!disposed) placeDom(view || viewAt(W, H, geom, t)); });
  window.addEventListener('resize', onResize);
  if (STILL_ONLY || !webglOk()) { root.classList.remove('intro'); return; }   // the still stays, aligned to the same crop; text is plain
  revealHeadline();
  DPR = Math.min(window.devicePixelRatio || 1, DPR_CAP);
  photo = await new THREE.TextureLoader().loadAsync(`${BASE}${pickSize(geom.image[0] * v0.s * DPR)}.${(await supportsAvif()) ? 'avif' : 'webp'}`);
  photo.flipY = false; photo.colorSpace = THREE.NoColorSpace; photo.generateMipmaps = true; photo.minFilter = THREE.LinearMipmapLinearFilter;
  photo.magFilter = THREE.LinearFilter; photo.wrapS = photo.wrapT = THREE.ClampToEdgeWrapping; photo.needsUpdate = true;
  U.uPhoto.value = photo; U.uImg.value.set(geom.image[0], geom.image[1]); U.uLineY.value = geom.line_y;
  geom.holes.forEach((h, i) => U.uHole.value[i].set(h.cx, h.cy, h.ring_r, h.inner_r));

  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, alpha: false, preserveDrawingBuffer: Q.get('pdb') === '1', powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 1); renderer.sortObjects = true; renderer.autoClear = false;   // the photo pass is opaque and covers every pixel: no clear (one full-screen write less per frame)
  scene = new THREE.Scene(); sceneHoles = new THREE.Scene(); sceneBooks = new THREE.Scene(); camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: BG_FRAG, uniforms: U, depthTest: false, depthWrite: false }));
  bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);
  // the light that moves (shimmer, dust, imprint) only around the holes: three small opaque quads over the plain photo pass
  geom.holes.forEach((h, i) => {
    const u = { uGc: U.uGc, uPhoto: U.uPhoto, uRes: U.uRes, uDpr: U.uDpr, uView: U.uView, uImg: U.uImg, uHole: U.uHole, uTime: U.uTime, uShim: U.uShim, uLineY: U.uLineY, uBuf: U.uBuf, uDust: U.uDust, uDrop: U.uDrop, uDropN: U.uDropN, uLight: U.uLight,
      uBox: { value: new THREE.Vector4() }, uH: { value: new THREE.Vector4(h.cx, h.cy, h.ring_r, h.inner_r) }, uImpK: { value: U.uImp.value[i] }, uIdx: { value: i } };
    const m = new THREE.Mesh(HOLE_QUAD, new THREE.ShaderMaterial({ vertexShader: HOLE_VERT, fragmentShader: HOLE_FRAG, uniforms: u, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; m.renderOrder = -9; sceneHoles.add(m); holeFx.push(m);
  });
  covers = new CoverStore(renderer);
  if (Q.get('perf') === '1') { perf = new Perf(renderer.getContext(), (r) => perfChanged(r)); perf.mount(); }
  for (let k = 0; k < 3; k++) for (let i = 0; i < L.LANES[k].length; i++) {
    const b = new Book(U); sceneBooks.add(b.mesh);
    lanes.push({ k, i, lane: L.LANES[k][i], book: b, st: {}, st1: {}, o0: {}, o1: {} });
  }
  resize();
  photo.needsUpdate = true; renderer.initTexture(photo);
  await ensureCovers(t, true);
  frame(t);
  root.dataset.mode = forceStill ? 'still-frame' : 'live'; root.dataset.ready = '1';
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  new ResizeObserver(onResize).observe(stage);
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; sync(); }).observe(stage);
  document.addEventListener('visibilitychange', sync);
  if (!forceStill) { sync(); ensureCovers(t + 6, false); L.FLY_OF.flat().forEach((id) => covers.load(id).catch(() => {})); }
}
// covers needed at time tt (and the next title of every lane), uploaded now if `now`
async function ensureCovers(tt, now) {
  const jobs = [];
  for (const ln of lanes) {
    if (!active(ln)) continue;
    const st = L.laneState(ln.st, ln.k, ln.i, L.laneCount(ln.k, tall), tt), list = L.FLY_OF[ln.k];
    const bi = Math.max(0, st.birthIdx);
    jobs.push(covers.load(list[L.coverIndex(ln.k, bi, list.length)]).catch(() => null), covers.load(list[L.coverIndex(ln.k, bi + L.laneCount(ln.k, tall), list.length)]).catch(() => null));
  }
  await Promise.all(jobs);
  if (now) covers.flush();
}
const active = (ln) => ln.i < L.laneCount(ln.k, tall);

function resize() {
  W = Math.max(1, stage.clientWidth); H = Math.max(1, stage.clientHeight); tall = !L.isWide(W, H);
  DPR = Math.min(window.devicePixelRatio || 1, DPR_CAP) * quality;
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false); canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  U.uRes.value.set(W, H); U.uDpr.value = DPR; U.uBuf.value.set(canvas.width, canvas.height);
  sc.W = W; sc.H = H; sc.F = L.CAM_F * H; sc.dpr = DPR; U.uCam.value.set(W / 2, H / 2, sc.F);
  const v = viewAt(W, H, geom, t); alignStill(v); placeDom(v);
  if (perf) perf.info = `${window.__live.gl()}  canvas ${canvas.width}x${canvas.height}  css ${W}x${H}  dpr ${(window.devicePixelRatio || 1).toFixed(2)}`;
}
let rz = 0;
function onResize() {
  cancelAnimationFrame(rz);
  rz = requestAnimationFrame(() => {
    if (disposed) return;
    if (!renderer) { W = stage.clientWidth; H = stage.clientHeight; const v = viewAt(W, H, geom, T0); alignStill(v); placeDom(v); return; }
    resize(); ensureCovers(t, true).then(() => frame(t));
  });
}

// ---------------------------------------------------------------- frame
// drag flutter: amplitude follows the hand's speed (fast attack, slow damping when the hand stops), the wave runs faster when the hand is fast,
// the bend axis is the drag direction in the book's own axes. Reduced motion: no flutter.
function stepBend(b, dt, speed, vx = 0, vy = 0) {
  const bd = b.bend, hh = b.u.uHalf.value.y;
  const target = reduced ? 0 : Math.min(0.16 * hh, speed * 0.011);
  bd.amp += (target - bd.amp) * (1 - Math.exp(-dt * (target > bd.amp ? 14 : 3)));
  if (bd.amp < 0.02) bd.amp = target > 0 ? bd.amp : 0;
  bd.ph -= dt * (7 + speed / 140);
  if (speed > 40) {
    const R = b.R0, lx = R[0] * vx + R[1] * vy, ly = R[3] * vx + R[4] * vy, l = Math.hypot(lx, ly) || 1, k = 1 - Math.exp(-dt * 8);
    bd.dx += (lx / l - bd.dx) * k; bd.dy += (ly / l - bd.dy) * k; const m = Math.hypot(bd.dx, bd.dy) || 1; bd.dx /= m; bd.dy /= m;
  }
}
function frame(tt) {
  const c0 = performance.now();
  const dt = Math.min(0.05, Math.max(0, tt - t)); t = tt;
  view = viewAt(W, H, geom, tt);
  let nd = 0;
  for (const d of drops) { if (tt - d.t0 > 1.3 || tt < d.t0) continue; U.uDrop.value[nd++].set(d.x, d.y, tt - d.t0, d.k); }
  U.uDropN.value = nd;
  U.uView.value.set(view.s, view.ox, view.oy); U.uTime.value = tt;
  if (tall) { placeLabels(view); labelRects(view); }
  const hs = L.bookH(H);
  L.faceRects(faces, geom, view);
  sc.lineY = geom.line_y * view.s + view.oy;
  for (let k = 0; k < 3; k++) {
    const h = geom.holes[k], o = holes[k], c = ctxs[k];
    o.x = h.cx * view.s + view.ox; o.y = h.cy * view.s + view.oy; o.R = h.ring_r * view.s; o.Rd = h.inner_r * view.s;
    L.ownColumn(geom, view, k, c); c.W = W; c.H = H; c.F = sc.F; c.hx = o.x; c.hy = o.y; c.R = o.R; c.hs = hs; c.rects = rects; c.soft = faces; c.vs = view.s; c.vox = view.ox; c.voy = view.oy; c.body = bodyG;
    U.uImp.value[k].set(0, 0, 0, 0);
    if (holeFx[k]) { const e = 3.35 * o.R + 2; holeFx[k].material.uniforms.uBox.value.set(o.x - e, o.y - e, o.x + e, o.y + e); }
  }
  const F = sc.F, wPush = 9, pull = 1 - Math.exp(-dt * 6);
  for (const ln of lanes) {
    const b = ln.book;
    if (NOBOOKS || !active(ln)) { b.mesh.visible = false; b.live = false; continue; }
    const n = L.laneCount(ln.k, tall), st = L.laneState(ln.st, ln.k, ln.i, n, tt);
    const HD = ln.hold;
    if (HD && HD.mode === 'fall') {                                // let go near the hole: the hand-released infall, then the lane waits for its next birth
      const v = (tt - HD.tf) / L.PH.pull, e = covers.get(HD.id);
      if (v >= 1 || !e) HD.mode = 'blocked';
      else {
        const cx = ctxs[ln.k]; if (b.id !== HD.id) b.setCover(HD.id, e);
        const o0 = L.fallFrom(ln.o0, HD.r, v, cx), o1 = L.fallFrom(ln.o1, HD.r, Math.max(0, v - L.SHUTTER / L.PH.pull), cx);
        stepBend(b, dt, 0); sc.zRest = ln.lane.z * F; b.update(o0, o1, hs * ln.lane.sc, holes[ln.k], sc, tt); continue;
      }
    }
    if (HD && HD.mode === 'blocked') {
      if ((st.cycle > HD.cycle && st.phase === 1 && st.u < 0.1) || st.cycle > HD.cycle + 1) ln.hold = null;
      else { b.mesh.visible = false; b.live = false; continue; }
    }
    const imp = L.imprintOf(st);
    if (imp > U.uImp.value[ln.k].y) { const r = L.restPoint(ln.o0, ln.k, ln.i, st.cycle, ctxs[ln.k], ln.lane); U.uImp.value[ln.k].set(Math.atan2(r.ey, r.ex), imp, 0, 0); }
    const held = ln.hold && ln.hold.mode === 'drag';
    if (st.phase === 0 && !held) { b.mesh.visible = false; b.live = false; continue; }
    const list = L.FLY_OF[ln.k], id = held ? ln.hold.id : list[L.coverIndex(ln.k, st.birthIdx, list.length)], e = covers.get(id);
    if (!e) { covers.load(id).catch(() => {}); b.mesh.visible = false; b.live = false; continue; }
    if (b.id !== id) b.setCover(id, e);
    const cx = ctxs[ln.k]; cx.aspect = e.aspect;
    let o0, o1;
    if (held) {                                                    // in the hand: its lane is paused (drift pose of the held cycle), the book follows the pointer
      const hs0 = ln.hst || (ln.hst = { phase: 2, u: 0, v: 0, dp: 0 }); hs0.cycle = ln.hold.cycle;
      o0 = L.poseAt(ln.o0, ln.k, ln.i, ln.lane, hs0, cx, tt); o1 = L.poseAt(ln.o1, ln.k, ln.i, ln.lane, hs0, cx, tt - L.SHUTTER);
    } else {
      o0 = L.poseAt(ln.o0, ln.k, ln.i, ln.lane, st, cx, tt);
      const st1 = L.laneState(ln.st1, ln.k, ln.i, n, tt - L.SHUTTER);
      o1 = (st1.cycle === st.cycle && st1.phase !== 0) ? L.poseAt(ln.o1, ln.k, ln.i, ln.lane, st1, cx, tt - L.SHUTTER) : L.poseAt(ln.o1, ln.k, ln.i, ln.lane, st, cx, tt);
    }
    // pointer field: books near the pointer are pushed away a little and tilt toward it (critically damped spring, only while drifting)
    const p = b.push;
    let gx = 0, gy = 0, gtx = 0, gty = 0;
    if (ptr.in && st.phase === 2 && b.hs > 0 && !held) {
      const dx = o0.sx - ptr.x, dy = o0.sy - ptr.y, d = Math.hypot(dx, dy), reach = 1.15 * b.hs;
      if (d < reach) { const f = (1 - d / reach) ** 2; gx = (dx / (d || 1)) * 14 * f; gy = (dy / (d || 1)) * 14 * f; gtx = -0.30 * f * (dx / reach); gty = 0.30 * f * (dy / reach); }
    }
    // round 4 (jury: books collided and stacked): a drifting book makes room for every other book on screen (born, drifting or falling),
    // pushed apart by the overlap of their screen discs (last frame's positions; the same damped spring as the pointer field)
    if (st.phase === 2 && b.hs > 0 && !held) {
      for (const om of lanes) {
        const ob = om.book; if (om === ln || !ob.mesh.visible || ob.hs <= 0) continue;
        const dx = o0.sx + p.x - ob.cx, dy = o0.sy + p.y - ob.cy, d = Math.hypot(dx, dy), reach = 0.62 * (b.hs + ob.hs) + 18;
        if (d < reach) { const f = 1 - d / reach; gx += (dx / (d || 1)) * 110 * f; gy += (dy / (d || 1)) * 110 * f; }
      }
    }
    const DL = drag && drag.active ? drag.ln : null;
    if (DL && DL !== ln && st.phase === 2 && b.hs > 0) {          // the others make room for the book in the hand
      const dx = o0.sx + p.x - DL.book.cx, dy = o0.sy + p.y - DL.book.cy, d = Math.hypot(dx, dy), reach = 0.75 * (b.hs + DL.book.hs) + 30;
      if (d < reach) { const f = 1 - d / reach; gx += (dx / (d || 1)) * 90 * f; gy += (dy / (d || 1)) * 90 * f; }
    }
    if (held) {
      if (drag && drag.active && drag.ln === ln && dt > 0) { const k = 1 - Math.exp(-dt * 12); drag.vx += ((ptr.x - drag.lastX) / dt - drag.vx) * k; drag.vy += ((ptr.y - drag.lastY) / dt - drag.vy) * k; drag.lastX = ptr.x; drag.lastY = ptr.y; }
      const vx = drag && drag.ln === ln ? drag.vx : 0, vy = drag && drag.ln === ln ? drag.vy : 0, gX = drag && drag.ln === ln ? drag.gx : 0, gY = drag && drag.ln === ln ? drag.gy : 0;
      p.x = ptr.x - gX - o0.sx; p.y = ptr.y - gY - o0.sy; p.vx = p.vy = 0;
      p.tx += (Math.max(-0.5, Math.min(0.5, vx / 2600)) - p.tx) * pull; p.ty += (Math.max(-0.5, Math.min(0.5, -vy / 2600)) - p.ty) * pull;
      o1.sx -= 0.4 * vx * L.SHUTTER; o1.sy -= 0.4 * vy * L.SHUTTER;   // a short motion blur from the hand speed (the sheet must stay readable)
      o0.z += 0.06 * F; o1.z += 0.06 * F;
      stepBend(b, dt, Math.hypot(vx, vy), vx, vy);
    } else if (dt > 0) {
      const w = wPush, ax = w * w * (gx - p.x) - 2 * w * p.vx, ay = w * w * (gy - p.y) - 2 * w * p.vy;
      p.vx += ax * dt; p.vy += ay * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.tx += (gtx - p.tx) * pull; p.ty += (gty - p.ty) * pull;
      stepBend(b, dt, 0);
    }
    sc.zRest = ln.lane.z * F;
    // (B) hover: the touched book lifts toward the viewer a little (and gets a warm rim in the shader)
    b.lift += ((ptr.hover === b ? 1 : 0) - b.lift) * (1 - Math.exp(-dt * 10));
    if (b.lift > 0.001) { o0.z += b.lift * 0.05 * F; o1.z += b.lift * 0.05 * F; }
    b.update(o0, o1, hs * ln.lane.sc, holes[ln.k], sc, tt);
  }
  // far to near
  let order = 0;
  for (let pass = 0; pass < lanes.length; pass++) {
    let best = null;
    for (const ln of lanes) if (ln.book.mesh.visible && ln._o !== frameNo && (!best || ln.book.z < best.book.z)) best = ln;
    if (!best) break; best._o = frameNo; best.book.mesh.renderOrder = order++;
  }
  frameNo++;
  covers.pump();
  const c1 = performance.now();
  renderAll();
  const c2 = performance.now();
  prof.n++; prof.cpu += c1 - c0; prof.gpuCall += c2 - c1;
}
let frameNo = 1;
// three passes in order: the photo (opaque, every pixel), the light around the holes, the books (premultiplied, far to near)
function renderAll() {
  if (!perf) { renderer.render(scene, camera); renderer.render(sceneHoles, camera); renderer.render(sceneBooks, camera); return; }
  const on = perf.on;
  perf.begin('photo'); if (on.photo) renderer.render(scene, camera); else { renderer.clear(); } perf.end();
  if (on.holes) { perf.begin('holes'); renderer.render(sceneHoles, camera); perf.end(); }
  if (on.books) { perf.begin('books'); renderer.render(sceneBooks, camera); perf.end(); }
}
// ?perf=1: switches compile the shaders without a part (defines), so its real cost can be read; see js/perf.js
function perfChanged(rescale) {
  const on = perf.on, defs = {};
  if (!on.water) defs.NO_WATER = ''; if (!on.light) defs.NO_LIGHT = ''; if (!on.fog) defs.NO_FOG = ''; if (!on.ring) defs.NO_RING = '';
  const mats = [bg.material, ...holeFx.map((m) => m.material), ...lanes.map((l) => l.book.mat)];
  for (const m of mats) { m.defines = { ...defs }; m.needsUpdate = true; }
  sc.nCap = on.blur ? 12 : 1;
  for (const el of [nav, headline, ...LABELS]) el.style.display = on.dom ? '' : 'none';
  if (rescale) { quality = perf.scale; resize(); }
}

// adaptive resolution: if the median frame of the last 4 s is slower than 50 fps, render 15 percent fewer pixels (at most 3 steps, never below 0.6)
function adapt(now) {
  const d = now - last;
  prof.frames[prof.fi++ % prof.frames.length] = d;
  if (prof.fi < prof.frames.length || now - prof.lastDrop < 4000 || quality <= 0.62) return;
  const a = Array.from(prof.frames).sort((x, y) => x - y), med = a[a.length >> 1];
  if (med > 20) { quality = Math.max(0.6, quality * 0.85); prof.lastDrop = now; prof.fi = 0; resize(); }
}
function loop(now) {
  raf = 0;
  if (!running) return;
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
  if (last && Q.get('adapt') !== '0' && !perf) adapt(now);
  const j0 = performance.now();
  frame(t + (perf && perf.sweep ? 0 : dt));   // the sweep holds the scene still, so every row measures the same frame
  if (perf && last) perf.tick(now - last, performance.now() - j0);
  last = now;
  raf = requestAnimationFrame(loop);
}
function sync() {
  const want = !forceStill && visible && !faded && !document.hidden && !disposed;
  if (want && !running) { running = true; last = 0; raf = requestAnimationFrame(loop); }
  else if (!want && running) { running = false; cancelAnimationFrame(raf); raf = 0; }
}
function onScroll() {   // the opening only fades while the page scrolls (native scroll); it stops rendering once it is nearly gone
  const f = L.scrollFade(window.scrollY); stage.style.opacity = f.toFixed(3);
  const was = faded; faded = f <= 0.051; if (was !== faded) sync();
}

// ---------------------------------------------------------------- pointer
function pick(x, y) {   // nearest book under the point
  let best = null;
  for (const ln of lanes) if (ln.book.live && ln.book.hit(x, y) && (!best || ln.book.z > best.book.z)) best = ln;
  return best;
}
function onMove(ev) {
  const r = canvas.getBoundingClientRect(); ptr.x = ev.clientX - r.left; ptr.y = ev.clientY - r.top; ptr.in = true;
  if (Math.hypot(ptr.x - lastDrop.x, ptr.y - lastDrop.y) > 28 || t - lastDrop.t > 0.25) addDrop(ptr.x, ptr.y, t, 0.6);
  if (drag && ev.pointerId === drag.id) {
    drag.moved = Math.max(drag.moved, Math.hypot(ptr.x - drag.x0, ptr.y - drag.y0));
    if (!drag.active && drag.type !== 'touch' && drag.moved > CLICK_PX) beginDrag();
    if (drag && drag.active) { ptr.hover = drag.ln.book; if (!running && !forceStill) frame(t); return; }
  }
  const ln = pick(ptr.x, ptr.y); canvas.style.cursor = ln ? 'pointer' : '';
  if (!ln || ln.st.phase !== 2) { ptr.hover = null; return; }
  const b = ln.book, q = b.local(ptr.x, ptr.y, tmpLocal, sc), entering = ptr.hover !== b;
  if (entering || (t - ptr.lastRip > 0.11 && Math.hypot(q.x - ptr.lx, q.y - ptr.ly) * b.u.uPxU.value > 6)) { b.touch(q.x, q.y, t, entering ? 1 : 0.55); ptr.lastRip = t; ptr.lx = q.x; ptr.ly = q.y; }
  ptr.hover = b;
  if (!running && !forceStill) frame(t);
}
function onLeave() { ptr.in = false; if (!(drag && drag.active)) { ptr.hover = null; canvas.style.cursor = ''; } }
// press: a click (released within CLICK_PX and CLICK_MS) opens the book; mouse and pen drag after CLICK_PX of travel, touch after a long press
// (so a swipe still scrolls the page). The pointer is captured, so the drag keeps working outside the canvas.
const CLICK_PX = 6, CLICK_MS = 300, LONG_MS = 380;
let drag = null;
function onDown(ev) {
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  const r = canvas.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, ln = pick(x, y); if (!ln) return;
  ptr.x = x; ptr.y = y;
  drag = { ln, id: ev.pointerId, type: ev.pointerType, x0: x, y0: y, t0: performance.now(), moved: 0, active: false, timer: 0 };
  try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic events have no capture */ }
  if (ev.pointerType === 'touch') drag.timer = setTimeout(() => { if (drag && !drag.active && drag.moved < 8) beginDrag(); }, LONG_MS);
}
function beginDrag() {
  const ln = drag.ln, b = ln.book;
  if (ln.st.phase !== 2 || !b.live) return;                       // only a drifting book is taken (not one being born or falling)
  const q = b.local(drag.x0, drag.y0, tmpLocal, sc);
  Object.assign(drag, { active: true, gx: drag.x0 - b.cx, gy: drag.y0 - b.cy, lastX: ptr.x, lastY: ptr.y, vx: 0, vy: 0 });
  b.bend.hx = q.x; b.bend.hy = q.y;
  ln.hold = { mode: 'drag', cycle: ln.st.cycle, id: b.id };
  ptr.hover = b; canvas.style.cursor = 'grabbing';
}
function endDrag() {   // let go: back into its lane on a spring, or into the hole with the normal infall law (near the hole, or its lane moved on)
  const ln = drag.ln, b = ln.book, H = ln.hold, h = holes[ln.k];
  const near = Math.hypot(b.cx - h.x, b.cy - h.y) < L.DROP_PULL_R * h.R, laneOk = ln.st.cycle === H.cycle && ln.st.phase === 2;
  if (near || !laneOk) {
    const p = b.push, o = ln.o0;
    H.mode = 'fall'; H.tf = t; H.r = { x: b.cx, y: b.cy, z: b.z, rx: o.rx + p.ty, ry: o.ry + p.tx, rz: o.rz };
    p.x = p.y = p.vx = p.vy = p.tx = p.ty = 0;
  } else ln.hold = null;                                           // the push spring carries the offset back to the lane (no snap)
  canvas.style.cursor = '';
}
function onUp(ev) {
  if (!drag || ev.pointerId !== drag.id) return;
  clearTimeout(drag.timer);
  const d = drag; drag = null;
  try { canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* not captured */ }
  if (d.active) { drag = d; endDrag(); drag = null; return; }       // a drag never opens the book
  if (ev.type === 'pointerup' && d.moved < CLICK_PX && performance.now() - d.t0 < CLICK_MS) openBook(d.ln);
}
function onTouchMove(e) { if (drag && drag.active) e.preventDefault(); }   // once a long press took the book, the finger moves the book, not the page
// click: books with a sample open the page-turning reader, the others the "Próximamente" spread (the site's own reader, see js/reader-bridge.js)
function openBook(ln) {
  const r = canvas.getBoundingClientRect(), b = ln.book, id = b.id, Qd = b.quad;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < 8; i += 2) { x0 = Math.min(x0, Qd[i]); x1 = Math.max(x1, Qd[i]); y0 = Math.min(y0, Qd[i + 1]); y1 = Math.max(y1, Qd[i + 1]); }
  document.dispatchEvent(new CustomEvent('live:book', { detail: { id } }));
  import('./reader-bridge.js').then((m) => m.openBook(id, { left: x0 + r.left, top: y0 + r.top, width: x1 - x0, height: y1 - y0 })).catch((e) => console.error('[photo] reader', e));
}

function dispose() {
  disposed = true; running = false; cancelAnimationFrame(raf);
  window.removeEventListener('resize', onResize); window.removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', sync);
  canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerleave', onLeave);
  canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp); canvas.removeEventListener('touchmove', onTouchMove);
  for (const ln of lanes) { sceneBooks.remove(ln.book.mesh); ln.book.dispose(); }
  perf && perf.dispose();
  disposeShared(); covers && covers.dispose();
  bg && (bg.material.dispose(), bg.geometry.dispose()); holeFx.forEach((m) => m.material.dispose()); HOLE_QUAD.dispose(); photo && photo.dispose(); renderer && renderer.dispose();
}

// ---------------------------------------------------------------- test hooks
window.__live = {
  dispose,
  state: () => ({ t, W, H, DPR, quality, tall, view, mode: root.dataset.mode, visible: lanes.filter((l) => l.book.mesh.visible).length }),
  async setTime(tt) { await ensureCovers(tt, true); for (const ln of lanes) { if (ln.hold) continue; const p = ln.book.push; p.x = p.y = p.vx = p.vy = p.tx = p.ty = 0; } t = tt; frame(tt); },
  step(tt) { frame(tt); },
  dragBegin(k, i) { const ln = lanes.find((l) => l.k === k && l.i === i); if (!ln || !ln.book.live) return false; ptr.x = ln.book.cx; ptr.y = ln.book.cy; ptr.in = true; drag = { ln, id: -1, type: 'mouse', x0: ptr.x, y0: ptr.y, t0: performance.now(), moved: 99, active: false }; beginDrag(); return drag.active; },
  dragTo(x, y) { ptr.x = x; ptr.y = y; },
  dragEnd() { if (drag && drag.active) endDrag(); drag = null; return lanes.map((l) => l.hold && l.hold.mode); },
  booksOff(v) { NOBOOKS = !!v; frame(t); },
  books: () => lanes.filter((l) => l.book.mesh.visible).map((l) => ({ k: l.k, i: l.i, id: l.book.id, phase: l.st.phase, live: l.book.live, x: l.book.cx, y: l.book.cy, h: l.book.hs, z: l.book.z, quad: Array.from(l.book.quad), bb: l.book.u.uBB.value.toArray(), N: l.book.u.uN.value })),
  keepOut: () => Array.from(rects),
  holes: () => holes.map((h) => ({ ...h })),
  // hold a lane's book at one phase point (strips): k, i, phase 1..3, u or v, at time tt
  poseOf(k, i, tt) { const ln = lanes.find((l) => l.k === k && l.i === i); const st = L.laneState({}, k, i, L.laneCount(k, tall), tt); return { st, o: L.poseAt({}, k, i, ln.lane, st, ctxs[k], tt) }; },
  only(k, i) { for (const ln of lanes) if (!(ln.k === k && ln.i === i)) ln.book.mesh.visible = false; renderAll(); },
  drop(x, y, t0, k = 0.6) { addDrop(x, y, t0, k); },
  hover(k, i) { const ln = lanes.find((l) => l.k === k && l.i === i); ptr.hover = ln ? ln.book : null; if (ln) ln.book.lift = 1; },
  ripple(k, i, lx, ly, str = 1) { const ln = lanes.find((l) => l.k === k && l.i === i); ln.book.touch(lx, ly, t, str); },
  profile(n = 120) { prof.n = 0; prof.cpu = 0; prof.gpuCall = 0; const g = renderer.getContext(), px = new Uint8Array(4); const t1 = performance.now(); for (let i = 0; i < n; i++) { frame(t + 1 / 60); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); } const wall = (performance.now() - t1) / n; return { cpuMs: prof.cpu / prof.n, renderCallMs: prof.gpuCall / prof.n, wallMsSoftware: wall }; },
  stats: () => ({ frames: prof.n, cpuMs: prof.cpu / Math.max(1, prof.n), renderCallMs: prof.gpuCall / Math.max(1, prof.n) }),
  resetStats() { prof.n = 0; prof.cpu = 0; prof.gpuCall = 0; },
  info: () => renderer && renderer.info.render,
  perf: () => perf && { stats: perf.stats(), sweep: perf.result, running: !!perf.sweep },
  perfSweep: () => perf && perf.startSweep(),
  perfSet: (k, v) => perf && perf.set(k, v),
  gl: () => { const g = renderer.getContext(); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; },
};
init().catch((e) => { console.error('[photo] init failed, the still stays', e); });
