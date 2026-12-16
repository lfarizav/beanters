import * as THREE from '/assets/vendor/three-0.186.1/three.module.min.js';
import { BOOK_VERT, BOOK_FRAG } from './shaders.js';
import { BOOK, project, rotMat, persp, blurSamples } from './layout.js';

const FILES = { kcna: 'kcna-kcsa-cloud-native-and-security-associate', aef: 'aef-comico' };
export const coverOf = (id) => ({ id, url: `/books/assets/covers/${FILES[id] || id + '-comico'}-es-800.webp` });
const TEX_H = 512;                                   // covers are decoded off the main thread at this height, kept for the whole session

// Covers: fetch + createImageBitmap (decode and resize off the main thread), one texture each, uploaded one per frame (renderer.initTexture) so no
// frame pays for more than one upload. Mean colour (spine, back) from the decoded bitmap, once.
export class CoverStore {
  constructor(renderer) { this.r = renderer; this.m = new Map(); this.queue = []; }
  load(id) {
    let e = this.m.get(id); if (e) return e.p;
    e = { tex: null, avg: new THREE.Vector3(0.3, 0.3, 0.3), aspect: 0.78, ready: false };
    e.p = fetch(coverOf(id).url).then((r) => { if (!r.ok) throw new Error('cover ' + id); return r.blob(); })
      .then((b) => createImageBitmap(b, { resizeHeight: TEX_H, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .then((bmp) => {
        const t = new THREE.Texture(bmp);
        t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
        t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy()); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
        e.tex = t; e.aspect = bmp.width / bmp.height; e.avg.copy(meanColour(bmp)); this.queue.push(e); return e;
      });
    this.m.set(id, e);
    return e.p;
  }
  // upload at most one waiting texture now (call once per frame); returns true if it did
  pump() { const e = this.queue.shift(); if (!e) return false; this.r.initTexture(e.tex); e.ready = true; return true; }
  flush() { while (this.queue.length) this.pump(); }
  get(id) { const e = this.m.get(id); return e && e.ready ? e : null; }
  dispose() { for (const e of this.m.values()) { if (e.tex) { e.tex.dispose(); if (e.tex.image && e.tex.image.close) e.tex.image.close(); } } this.m.clear(); }
}
// round-2 jury: bright cream covers dominated, dark ones vanished. The cover's mean luminance is brought into one band by a gain (the art is
// not edited: it is the exposure of the light on it), within 0.7..1.45; the darkness term (0..1) drives a thin light rim in the shader.
export function coverExposure(avg) {
  const Lm = 0.2126 * avg.x + 0.7152 * avg.y + 0.0722 * avg.z, lo = 0.27, hi = 0.40;
  if (!(Lm > 0.005 && Lm < 1.5)) return [1, 0];                                  // stats missing or broken: the raw cover, never black
  const g = Lm > hi ? hi / Lm : Lm < lo ? lo / Math.max(Lm, 1e-3) : 1;
  const t = Math.min(1, Math.max(0, (Lm - 0.10) / 0.22)), dark = 1 - t * t * (3 - 2 * t);
  return [Math.min(1.6, Math.max(0.7, g)), dark];
}
let _mc = null;
function meanColour(bmp) {
  _mc = _mc || document.createElement('canvas'); _mc.width = 8; _mc.height = 8;
  const g = _mc.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4 * 255; return new THREE.Vector3(r / n, gg / n, b / n);
}

// One book = one screen quad (bounding box of its swept, lensed image) and one material; every per-frame number is a uniform.
const QUAD = new THREE.PlaneGeometry(1, 1);
const NUL = new THREE.DataTexture(new Uint8Array([80, 80, 80, 255]), 1, 1); NUL.needsUpdate = true;
export class Book {
  constructor(shared) {
    this.u = {
      uBB: { value: new THREE.Vector4() }, uRes: shared.uRes, uCam: shared.uCam, uPhoto: shared.uPhoto, uView: shared.uView, uImg: shared.uImg,
      uBend: { value: new THREE.Vector4() }, uBendA: { value: new THREE.Vector4(1, 0, 0, 0) }, uDrop: shared.uDrop, uDropN: shared.uDropN, uLight: shared.uLight, uMap: { value: NUL }, uLit: { value: new THREE.Vector4() }, uHalf: { value: new THREE.Vector3(70, 90, 5) },
      uP0: { value: new THREE.Vector3() }, uP1: { value: new THREE.Vector3() }, uR0: { value: new THREE.Matrix3() }, uR1: { value: new THREE.Matrix3() },
      uN: { value: 1 }, uCs: { value: new THREE.Vector2() }, uHoleS: { value: new THREE.Vector4() }, uLens: { value: new THREE.Vector4() },
      uFx: { value: new THREE.Vector4(1, 0, 0, 0) }, uSh: { value: new THREE.Vector4() }, uPxU: { value: 1 },
      uRip: { value: [new THREE.Vector4(0, 0, 9, 0), new THREE.Vector4(0, 0, 9, 0)] }, uExpo: { value: new THREE.Vector2(1, 0) }, uLineS: { value: 0 }, uAvg: { value: new THREE.Vector3(0.3, 0.3, 0.3) },
    };
    this.mat = new THREE.ShaderMaterial({ vertexShader: BOOK_VERT, fragmentShader: BOOK_FRAG, uniforms: this.u, transparent: true, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide });   // the vertex shader flips y: the quad's winding is reversed
    this.mesh = new THREE.Mesh(QUAD, this.mat); this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.id = null; this.aspect = 0.78;
    this.R0 = new Float32Array(9); this.R1 = new Float32Array(9); this.pts = new Float32Array(32); this.quad = new Float32Array(8);
    this.ripples = [null, null]; this.ripN = 0;
    this.push = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };   // pointer field: screen offset and tilt (damped)
    this.lift = 0; this.bend = { amp: 0, ph: 0, dx: 1, dy: 0, hx: 0, hy: 0 }; this.z = 0; this.hs = 0; this.cx = 0; this.cy = 0; this.live = false;
  }
  setCover(id, e) {
    this.id = id; this.aspect = e.aspect; this.u.uMap.value = e.tex; this.u.uAvg.value.copy(e.avg); this.ripples[0] = this.ripples[1] = null;
    this.u.uExpo.value.set(...coverExposure(e.avg));
    this.push.x = this.push.y = this.push.vx = this.push.vy = 0;
  }
  // water: a touch at book-local coordinates (world units from the centre); keeps the two latest
  touch(lx, ly, t, strength) { this.ripples[this.ripN++ % 2] = { x: lx, y: ly, t0: t, k: strength }; }
  // o0 = pose now, o1 = pose one shutter ago (layout.poseAt), hs = rest screen height of this lane, hole = {x, y, R, Rd}, sc = frame constants
  update(o0, o1, hs, hole, sc, t) {
    const u = this.u, F = sc.F, W = sc.W, H = sc.H, p = this.push;
    if (o0.alpha <= 0.002) { this.mesh.visible = false; this.live = false; return; }
    // world centre and half sizes: the rest screen height belongs to the rest depth of the lane
    const sRest = persp(F, sc.zRest), hh = 0.5 * hs / sRest * o0.k, hw = hh * this.aspect, hd = hh * 2 * BOOK.depth;
    const s0 = persp(F, o0.z), s1 = persp(F, o1.z);
    const x0 = W / 2 + (o0.sx + p.x - W / 2) / s0, y0 = H / 2 + (o0.sy + p.y - H / 2) / s0;
    const x1 = W / 2 + (o1.sx + p.x - W / 2) / s1, y1 = H / 2 + (o1.sy + p.y - H / 2) / s1;
    u.uHalf.value.set(hw, hh, hd); u.uP0.value.set(x0, y0, o0.z); u.uP1.value.set(x1, y1, o1.z);
    rotMat(this.R0, o0.rx + p.ty, o0.ry + p.tx, o0.rz); rotMat(this.R1, o1.rx + p.ty, o1.ry + p.tx, o1.rz);
    u.uR0.value.fromArray(this.R0); u.uR1.value.fromArray(this.R1);
    // projected corners of both poses: screen bbox and the motion length
    const P = this.pts; let k = 0, mx = 0;
    for (let s = 0; s < 2; s++) {
      const R = s ? this.R1 : this.R0, cx = s ? x1 : x0, cy = s ? y1 : y0, cz = s ? o1.z : o0.z;
      for (let c = 0; c < 8; c++) {
        const lx = c & 1 ? hw : -hw, ly = c & 2 ? hh : -hh, lz = c & 4 ? hd : -hd;
        project(P, k, cx + R[0] * lx + R[3] * ly + R[6] * lz, cy + R[1] * lx + R[4] * ly + R[7] * lz, cz + R[2] * lx + R[5] * ly + R[8] * lz, W, H, F); k += 2;
      }
    }
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    for (let i = 0; i < 32; i += 2) { const X = P[i], Y = P[i + 1]; if (X < bx0) bx0 = X; if (X > bx1) bx1 = X; if (Y < by0) by0 = Y; if (Y > by1) by1 = Y; if (i < 16) { const d = Math.hypot(X - P[i + 16], Y - P[i + 17]); if (d > mx) mx = d; } }
    // front face quad now (picking): corners 4,5,7,6 (z = +hd)
    const Q = this.quad; Q[0] = P[8]; Q[1] = P[9]; Q[2] = P[10]; Q[3] = P[11]; Q[4] = P[14]; Q[5] = P[15]; Q[6] = P[12]; Q[7] = P[13];
    const pxu = s0, hsNow = 2 * hh * s0;
    this.z = o0.z; this.hs = hsNow; this.cx = o0.sx + p.x; this.cy = o0.sy + p.y;
    // depth of field and depth fog from the distance to this lane's rest plane: sharp at rest, soft and dim only when far (born, falling)
    const dzF = Math.abs(o0.z - sc.zRest) / F, coc = Math.min(2.5, 6 * Math.max(0, dzF - 0.10)), fog = Math.min(1, Math.max(0, (sc.zRest - o0.z) / F - 0.08) / 1.6);
    const N = Math.min(sc.nCap || 12, blurSamples(mx)), step = N > 1 ? mx / N : 0, chroma = 0.5 * Math.min(1, Math.max(0, (mx - 10) / 50));
    const tid = o0.tidal;
    const light = u.uLight.value > 0.5, near = 1 - Math.min(1, Math.max(0, -o0.z / F));
    // contact shadow on the photo. Dark: cast by the ring lamp, so it falls away from the hole (seen on hair, skin and the line only).
    // Light: soft daylight from the upper left, a wide soft shadow down and to the right on the white ground.
    const sOff = (0.05 + 0.10 * Math.max(0, o0.z / F)) * hsNow;
    let shx, shy, shb, shAmt;
    if (light) { shx = 0.45 * sOff + 0.025 * hsNow; shy = 0.9 * sOff + 0.05 * hsNow; shb = 0.16 * hsNow; shAmt = 0.34 * Math.min(1, s0) * near; }
    else { const ax = this.cx - hole.x, ay = this.cy - hole.y, al = Math.hypot(ax, ay) || 1; shx = (ax / al) * 1.2 * sOff; shy = (ay / al) * 1.2 * sOff + 0.01 * hsNow; shb = 0.07 * hsNow; shAmt = 0.55 * Math.min(1, s0) * near; }
    let m = 6 + this.bend.amp * s0 * 2.5 + coc + 0.6 * step + Math.max(Math.abs(shx), Math.abs(shy)) + shb;
    bx0 -= m; by0 -= m; bx1 += m; by1 += m;
    if (tid > 0) { const f = 1 + tid; bx0 = this.cx + (bx0 - this.cx) * f; bx1 = this.cx + (bx1 - this.cx) * f; by0 = this.cy + (by0 - this.cy) * f; by1 = this.cy + (by1 - this.cy) * f; }   // the stretched image stays inside the quad
    bx0 = Math.max(bx0, 0); by0 = Math.max(by0, 0); bx1 = Math.min(bx1, W); by1 = Math.min(by1, H);
    if (bx1 <= bx0 || by1 <= by0) { this.mesh.visible = false; this.live = false; return; }
    u.uBB.value.set(bx0, by0, bx1, by1);
    u.uN.value = N; u.uCs.value.set(this.cx, this.cy); u.uHoleS.value.set(hole.x, hole.y, hole.R, hole.Rd);
    u.uLens.value.set(o0.occ || 0, o0.lens, tid, o0.squash || 0); u.uFx.value.set(o0.alpha, o0.red, chroma, coc); u.uLit.value.set(fog, step, this.lift, 0);
    const bd = this.bend; u.uBend.value.set(bd.amp, 2 * Math.PI / (2.2 * hh), bd.ph, 0); u.uBendA.value.set(bd.dx, bd.dy, bd.hx, bd.hy);
    u.uSh.value.set(shx, shy, shb, shAmt); u.uPxU.value = pxu; u.uLineS.value = sc.lineY;
    for (let i = 0; i < 2; i++) { const r = this.ripples[i], v = u.uRip.value[i]; if (!r || t - r.t0 > 2.2 || t < r.t0) v.set(0, 0, 9, 0); else v.set(r.x, r.y, t - r.t0, r.k); }
    this.mesh.visible = true; this.live = o0.alpha > 0.5;
  }
  // screen point inside the front face now? (convex quad)
  hit(x, y) {
    if (!this.mesh.visible) return false; const Q = this.quad; let sgn = 0;
    for (let i = 0; i < 4; i++) { const ax = Q[i * 2], ay = Q[i * 2 + 1], bx = Q[((i + 1) % 4) * 2], by = Q[((i + 1) % 4) * 2 + 1]; const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax); if (Math.abs(c) < 1e-9) continue; const s = c > 0 ? 1 : -1; if (!sgn) sgn = s; else if (s !== sgn) return false; }
    return true;
  }
  // local coordinates (world units, centre 0,0) of a screen point on the front face, by the same ray cast as the shader
  local(x, y, out, sc) {
    const u = this.u, P = u.uP0.value, R = this.R0, ox = sc.W / 2 - P.x, oy = sc.H / 2 - P.y, oz = sc.F - P.z, dx = x - sc.W / 2, dy = y - sc.H / 2, dz = -sc.F;
    const lo = [ox * R[0] + oy * R[1] + oz * R[2], ox * R[3] + oy * R[4] + oz * R[5], ox * R[6] + oy * R[7] + oz * R[8]];
    const ld = [dx * R[0] + dy * R[1] + dz * R[2], dx * R[3] + dy * R[4] + dz * R[5], dx * R[6] + dy * R[7] + dz * R[8]];
    const tt = (u.uHalf.value.z - lo[2]) / (Math.abs(ld[2]) < 1e-6 ? 1e-6 : ld[2]);
    out.x = lo[0] + ld[0] * tt; out.y = lo[1] + ld[1] * tt; return out;
  }
  dispose() { this.mat.dispose(); }
}
export function disposeShared() { QUAD.dispose(); NUL.dispose(); }
