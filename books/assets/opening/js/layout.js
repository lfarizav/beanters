// Pure layout and motion math for the photo opening. No DOM, no three.js: tested with node (tools/test_layout.mjs).
// Screen = CSS px, x right, y down. World = the same px at depth z = 0, z toward the viewer; the eye sits at (W/2, H/2, F).
// Photo pixels (y down) map to CSS pixels by  screen = photo * s + (ox, oy).  All geometry comes from data/photo-geom.json.
// Per-frame functions write into caller-owned objects (no allocation in the render loop).

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const easeInOutSine = (t) => -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2;

export const WIDE_MIN_ASPECT = 1.25;          // below it the three holes no longer fit: one head at a time (tall mode)
export const HEAD_TOP = 345;                  // photo y of the highest hair: the black strip above it holds the nav and the headline
export const BOOKS_OF = [                     // topic map (areas field of the catalogue): the label counts of each head
  ['kcna', 'cka', 'ckad', 'cks', 'ckne', 'capa', 'cba', 'cca', 'cgoa', 'iac', 'ica', 'kca', 'lfcs', 'otca', 'pca', 'afcn', 'aiko', 'canonical-telco', 'atr'],
  ['aef', 'afcn', 'aiko', 'aft', 'atr'],
  ['aft', 'canonical-telco', 'atr'],
];
// titles each head shows in the air: every title of the topic map, each on one head only, so the same cover is never in the air twice at once
// (titles of two or three topics fly from the head where the list is shortest). Cloud-native: its 15 single-topic titles.
export const FLY_OF = [
  ['kcna', 'cka', 'ckad', 'cks', 'ckne', 'capa', 'cba', 'cca', 'cgoa', 'iac', 'ica', 'kca', 'lfcs', 'otca', 'pca'],
  ['aef', 'afcn', 'aiko'],
  ['canonical-telco', 'aft', 'atr'],
];

// ---- photo to screen -------------------------------------------------------------------------------------------
export function isWide(W, H) { return W / H >= WIDE_MIN_ASPECT; }
// wide: the frame holds the first face (from its nose) to the nape zone of the third head (its hole + NAPE_ROOM, photo px), so every head gets
// the same room behind it. Cover scale when that already fits; otherwise the photo is scaled down and the canvas extends with the photo's own
// black (clamped edge, the background is pure black): to the right past the image, and on top (the photo is anchored to the bottom edge).
export const NAPE_ROOM = 500;                 // photo px right of a hole that must stay in frame (anchor dx 330 + half a book + margin)
export function wideView(W, H, g) {
  const [iw, ih] = g.image, hs = g.holes, x0 = hs[0].face_left_x - 30, x1 = hs[2].cx + NAPE_ROOM;
  if (g.sky) {   // light photo: a white sky of g.sky * H above the hair holds the nav, the headline and the books (the frame extends the photo's own ground)
    // the photo always covers the width (no smeared clamp columns at the sides); the sky is made by moving the photo down (shirts cropped)
    // and the chest labels stay 70 px above the bottom edge; on very wide screens that wins and the sides extend the photo's own white ground
    const cy = g.chest ? g.chest[0].y : ih, sLab = (H * (1 - g.sky) - 70) / Math.max(1, cy - g.head_top);
    const s = Math.min(sLab, Math.max(W / iw, Math.min(W / (x1 - x0), H * (1 - g.sky) / (ih - g.head_top))));
    const ox = iw * s >= W ? clamp(W / 2 - ((x0 + x1) / 2) * s, W - iw * s, 0) : (W - iw * s) / 2, oy = Math.max(H - ih * s, Math.min(g.sky * H - g.head_top * s, 0.62 * H - g.line_y * s));
    return { s, ox, oy, k: -1, u: 0 };
  }
  const s = Math.min(Math.max(W / iw, H / ih), W / (x1 - x0));
  const ox = W / 2 - ((x0 + x1) / 2) * s;
  let oy = Math.min(0, H * 0.42 - g.line_y * s); oy = Math.max(oy, H - ih * s);
  return { s, ox, oy, k: -1, u: 0 };
}
// tall: one head fills the frame, the camera slides along the line from head to head. dwell and pan in seconds.
export const TALL = { dwell: 18, pan: 3.2, holeAt: 0.56, faceMargin: 10, maxS: 0.95 };
function tallFor(k, W, H, g) {
  const h = g.holes[k], s = Math.min(TALL.maxS, (TALL.holeAt * W - TALL.faceMargin) / h.face_extent);
  return { s, cx: h.cx };
}
export function tallView(W, H, g, t) {
  const n = g.holes.length, D = TALL.dwell, a = Math.floor(t / D), local = t - a * D;
  const k0 = ((a % n) + n) % n, k1 = (k0 + 1) % n;
  const u = easeInOutSine((local - (D - TALL.pan)) / TALL.pan);
  const A = tallFor(k0, W, H, g), B = tallFor(k1, W, H, g);
  const s = A.s + (B.s - A.s) * u, cx = A.cx + (B.cx - A.cx) * u;
  let ox = W * TALL.holeAt - cx * s, oy = H * 0.46 - g.line_y * s;
  const [iw, ih] = g.image;
  ox = clamp(ox, W - iw * s, 0); oy = clamp(oy, H - ih * s, 0);
  return { s, ox, oy, k: u > 0.5 ? k1 : k0, u };
}
export function viewAt(W, H, g, t) { const v = isWide(W, H) ? wideView(W, H, g) : tallView(W, H, g, t); v.H0 = H; v.headTop = g.head_top || HEAD_TOP; v.sky = g.sky || 0; return v; }

// ---- camera ----------------------------------------------------------------------------------------------------
export const CAM_F = 1.45;                                        // focal length in frame heights (vertical field of view about 38 degrees)
export const persp = (F, z) => F / (F - z);                       // screen scale of a point at depth z
// screen position of a world point (writes o[k], o[k+1])
export function project(o, k, x, y, z, W, H, F) { const s = F / (F - z); o[k] = W / 2 + (x - W / 2) * s; o[k + 1] = H / 2 + (y - H / 2) * s; }

// ---- book size ---------------------------------------------------------------------------------------------------
export const BOOK = { k: 0.17, min: 118, max: 236, depth: 0.05 };   // screen height at rest = k * H (clamped); half thickness = depth * height
export const bookH = (H) => clamp(BOOK.k * H, BOOK.min, BOOK.max);

// ---- lanes -----------------------------------------------------------------------------------------------------
// One lane = one book at a time: OUT of its head's hole toward the viewer (3D, tumbling on all axes, strong ease-out), DRIFT (never still: float,
// slow rotation, breathing), PULL back (accelerates, then the distant-observer slow-down at the ring, tidal stretch, lensing, redshift), GAP.
// ang = degrees CCW from +x (y up) of the rest point seen from the hole; dist = rest distance in ring radii; sc = size factor; z = rest depth in F.
// Lanes of a head are listed in birth order (consecutive births go to different places). Cloud-native has 19 books: more lanes.
export const PH = { out: 2.4, pull: 5.0, gap: 0.6 };
// round 3 (jury J2: stills looked near static): drift shortened so that at any moment about half the books are bursting out or falling in
export const DRIFT = [5.6, 6.1, 6.7];                            // drift seconds per head (the three heads never fall into step)
export const periodOf = (k) => PH.out + DRIFT[k] + PH.pull + PH.gap;
// Safe zones (round 2): rest points sit in the dark behind each head (crown, nape), never on a face, a forehead or a ring; 6 books, never piled.
// One rule for the three heads (Luis 2026-12-15): the same two anchors relative to each hole (photo px; the three faces are the same size in the
// photo), the same sizes, the same depths: one book behind the crown, one behind the nape. dx, dy = anchor offset from the hole centre.
// A photo may bring its own orbit (geom.orbit, same shape): the light photo has white ground above the heads, not black behind them.
const ORBIT = [{ dx: 330, dy: -190, sc: 1.00, z: 0.10 }, { dx: 330, dy: 420, sc: 0.98, z: -0.04 }];   // round 4: lower anchor 390 -> 420 (behind the own shoulder, ownership test)
export const LANES = [ORBIT.slice(), ORBIT.slice(), ORBIT.slice()];
export function useOrbit(orbit) { const o = orbit && orbit.length === 2 ? orbit : ORBIT; for (let k = 0; k < 3; k++) { LANES[k][0] = o[0]; LANES[k][1] = o[1]; } }

// ---- body (hair, faces, necks, shoulders, the light line): a coarse grid of the photo (tools/measure_body.py) as a summed-area table
// so 'does this box touch a person' costs four reads. A book at rest never touches a body cell (round-2 jury: books clipped hair and shoulders).
export function bodyGrid(b) {
  if (!b) return null;
  const C = b.cols, R = b.rows, sat = new Int32Array((R + 1) * (C + 1));
  for (let r = 0; r < R; r++) {
    const row = new Uint8Array(C), sp = b.spans[r] || [];
    for (let j = 0; j < sp.length; j += 2) for (let x = sp[j]; x < sp[j + 1]; x++) row[x] = 1;
    let acc = 0;
    for (let c = 0; c < C; c++) { acc += row[c]; sat[(r + 1) * (C + 1) + c + 1] = sat[r * (C + 1) + c + 1] + acc; }
  }
  return { cell: b.cell, C, R, sat };
}
// body cells under the screen box centre (x, y), half sizes (hw, hh) css px, view s/ox/oy (outside the photo: no body)
export function bodyHits(G, x, y, hw, hh, s, ox, oy) {
  const k = 1 / (G.cell * s);
  const c0 = Math.max(0, Math.floor((x - hw - ox) * k)), c1 = Math.min(G.C - 1, Math.floor((x + hw - ox) * k));
  const r0 = Math.max(0, Math.floor((y - hh - oy) * k)), r1 = Math.min(G.R - 1, Math.floor((y + hh - oy) * k));
  if (c1 < c0 || r1 < r0) return 0;
  const W1 = G.C + 1, S = G.sat;
  return S[(r1 + 1) * W1 + c1 + 1] - S[r0 * W1 + c1 + 1] - S[(r1 + 1) * W1 + c0] + S[r0 * W1 + c0];
}
// slide the rest point along its ray to the nearest T (outward first, up to Tmax, then inward down to minT) where the box touches no body
// cell; when no T is clear, the T with the fewest hits (never worse than T0)
export const fitHits = { n: 0 };
export function bodyFit(G, hx, hy, ex, ey, T0, Tmax, minT, hw, hh, s, ox, oy) {
  fitHits.n = 0;
  if (!G) return T0;
  let best = T0, bh = bodyHits(G, hx + ex * T0, hy + ey * T0, hw, hh, s, ox, oy);
  if (!bh) return T0;
  const step = Math.max(2, 0.5 * G.cell * s);
  for (let T = T0 + step; T <= Tmax; T += step) { const h = bodyHits(G, hx + ex * T, hy + ey * T, hw, hh, s, ox, oy); if (!h) return T; if (h < bh) { bh = h; best = T; } }
  for (let T = T0 - step; T >= minT; T -= step) { const h = bodyHits(G, hx + ex * T, hy + ey * T, hw, hh, s, ox, oy); if (!h) return T; if (h < bh) { bh = h; best = T; } }
  fitHits.n = bh; return best;
}
// face boxes, photo px relative to each hole: from the face's left edge to just left of the hole, top of the forehead to chin
export const FACE = { left: -10, right: -0.3, top: -2.0, bottom: 430 };   // top in ring radii above the hole centre: the forehead is included (round-1 jury)
export function faceRects(o, g, v) {
  for (let k = 0; k < 3; k++) {
    const h = g.holes[k], j = 4 * k;
    o[j] = (h.face_left_x + FACE.left) * v.s + v.ox; o[j + 1] = (h.cy + FACE.top * h.ring_r) * v.s + v.oy;
    o[j + 2] = (h.cx + FACE.right * h.ring_r) * v.s + v.ox; o[j + 3] = (h.cy + FACE.bottom) * v.s + v.oy;
  }
  return o;
}
export const TALL_LANES = 3;                                       // tall mode: one head fills a narrow frame, the first three lanes of each head
export const laneCount = (k, tall) => (tall ? Math.min(TALL_LANES, LANES[k].length) : LANES[k].length);
export const INTRO = { first: 0.25, step: 0.3 };                   // first births across heads, interleaved, 300 ms apart

// first birth of lane i of head k: the intro wave interleaves the heads (0,1,2,0,1,2,...)
export function firstBirth(k, i) { return INTRO.first + INTRO.step * (i * 3 + k); }
// steady births: lane i starts its cycles c >= 1 at i/n of the period; its first cycle (born in the intro) drifts longer to reach that start
export function laneState(o, k, i, n, t) {
  const P = periodOf(k), b0 = firstBirth(k, i), s1 = (i / n) * P + P;   // start of the second cycle
  let c, start, drift;
  o.u = 0; o.v = 0; o.dp = 0; o.after = 99; o.local = 0;
  if (t < b0) { o.phase = 0; o.cycle = -1; o.birthIdx = -1; return o; }
  if (t < s1) { c = 0; start = b0; drift = s1 - b0 - PH.out - PH.pull - PH.gap; }
  else { c = 1 + Math.floor((t - s1) / P); start = s1 + (c - 1) * P; drift = DRIFT[k]; }
  const x = t - start, e1 = PH.out, e2 = e1 + drift, e3 = e2 + PH.pull;
  o.cycle = c; o.local = x; o.drift = drift; o.birthIdx = c * n + i; o.after = 0;
  if (x < e1) { o.phase = 1; o.u = x / e1; }
  else if (x < e2) { o.phase = 2; o.dp = (x - e1) / drift; }
  else if (x < e3) { o.phase = 3; o.v = (x - e2) / PH.pull; }
  else { o.phase = 0; o.after = x - e3; }
  return o;
}
// which title a lane shows: births of one head are numbered in time order, so the books on screen of one head are always distinct
export const coverIndex = (k, birthIdx, len) => (((birthIdx + 7 * k) % len) + len) % len;

// ---- motion curves -------------------------------------------------------------------------------------------------
export const OUT_POW = 3.6;
export const outE = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), OUT_POW);
export const Z_BIRTH = -2.6, Z_END = -1.7;                           // depth (in F) where a book is born (behind the hole) and where it ends its fall
// P2 distance to the hole seen by a distant observer: starts gently, accelerates, then the exponential approach (tortoise-coordinate law): it never arrives.
export const PULL_K = 5.4, PULL_E0 = 0.16;
export const pullG = (v) => { const x = clamp(v, 0, 1); return x - PULL_E0 * (1 - Math.exp(-x / PULL_E0)); };
export const pullFrac = (v) => Math.exp(-PULL_K * pullG(v));
export const TIDAL_A = 1.1;
export const SQUASH = 10.0;                                          // end of the fall: radial squash onto the horizon (shader uLens.w)
export const HORIZON = 1.0;                                         // where the centre of a falling book freezes, in ring radii (the disc hides the inner half)                                          // P1 radial stretch amplitude (shader), grows as 1/rho^3
export const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// roll that squares the card to the line of the fall (nearer of its two axes on the ray), radians, screen y down
export function alignRoll(ex, ey) {
  const q = Math.PI / 2, th = Math.atan2(ey, ex);
  return ((((th + q / 2) % q) + q) % q) - q / 2;
}

// ---- keep-out fit ------------------------------------------------------------------------------------------------
// interval [tn, tx] of the ray hole + e*t inside rect r (flat array at index j) grown by (hw, hh); null when missed
const _iv = { tn: 0, tx: 0 };
function rayRect(hx, hy, ex, ey, R, j, hw, hh) {
  const a0 = R[j] - hw, b0 = R[j + 1] - hh, a1 = R[j + 2] + hw, b1 = R[j + 3] + hh;
  let tn = -Infinity, tx = Infinity;
  if (Math.abs(ex) < 1e-9) { if (hx < a0 || hx > a1) return null; } else { const p = (a0 - hx) / ex, q = (a1 - hx) / ex; tn = Math.max(tn, Math.min(p, q)); tx = Math.min(tx, Math.max(p, q)); }
  if (Math.abs(ey) < 1e-9) { if (hy < b0 || hy > b1) return null; } else { const p = (b0 - hy) / ey, q = (b1 - hy) / ey; tn = Math.max(tn, Math.min(p, q)); tx = Math.min(tx, Math.max(p, q)); }
  if (tx < 0 || tn > tx) return null;
  _iv.tn = tn; _iv.tx = tx; return _iv;
}
// Largest T <= D such that a book of half extents (hw, hh) centred anywhere on the ray hole + e*[0..T] stays inside the frame margins and outside
// every hard keep-out rect [x0,y0,x1,y1] (the headline, the nav, the labels): the way out and the way back follow the same ray, so they are clear too.
// Soft rects (faces) only bind the rest point: a book may cross a face in flight, it never rests on it (pushed past it when there is room, else before it).
export function fitRest(hx, hy, ex, ey, D, hw, hh, W, H, rects, M, minT, soft) {
  let T = D;
  const x0 = M + hw, x1 = W - M - hw, y0 = M + hh, y1 = H - M - hh;
  if (ex > 1e-6) T = Math.min(T, (x1 - hx) / ex); else if (ex < -1e-6) T = Math.min(T, (x0 - hx) / ex);
  if (ey > 1e-6) T = Math.min(T, (y1 - hy) / ey); else if (ey < -1e-6) T = Math.min(T, (y0 - hy) / ey);
  for (let r = 0; r < rects.length; r += 4) {
    const a0 = rects[r] - hw, b0 = rects[r + 1] - hh, a1 = rects[r + 2] + hw, b1 = rects[r + 3] + hh;
    let tn = -Infinity, tx = Infinity;
    if (Math.abs(ex) < 1e-9) { if (hx < a0 || hx > a1) continue; } else { const p = (a0 - hx) / ex, q = (a1 - hx) / ex; tn = Math.max(tn, Math.min(p, q)); tx = Math.min(tx, Math.max(p, q)); }
    if (Math.abs(ey) < 1e-9) { if (hy < b0 || hy > b1) continue; } else { const p = (b0 - hy) / ey, q = (b1 - hy) / ey; tn = Math.max(tn, Math.min(p, q)); tx = Math.min(tx, Math.max(p, q)); }
    if (tx < 0 || tn > tx) continue;                     // the ray misses this rect
    T = Math.min(T, Math.max(0, tn));
  }
  const Thard = T;
  if (soft) for (let pass = 0; pass < 2; pass++) for (let j = 0; j < soft.length; j += 4) {
    const iv = rayRect(hx, hy, ex, ey, soft, j, hw, hh);
    if (!iv || T <= iv.tn || T >= iv.tx) continue;
    T = iv.tx <= Thard ? iv.tx : Math.max(0, iv.tn);
  }
  return Math.max(minT, T);
}

// ---- pose ---------------------------------------------------------------------------------------------------------
// ctx (per head, per frame): W, H, F, hx, hy (hole centre, css px), R (ring radius px), hs (book screen height at rest), rects (keep-out, flat),
// aspect (cover w/h). Writes o: sx, sy (screen centre), z (depth px), k (size factor), rx, ry, rz (radians, applied X then Y then Z),
// alpha, lens (horizon mask 0..1), tidal (A), red (redshift ramp), restX, restY, ex, ey (unit ray hole -> rest), f (pull fraction).
export const DRIFT_AMP = 0.07;
const BODY_TURNS0 = [0], BODY_TURNS = [0, 0.22, 0.44, 0.66, -0.22, -0.44];   // radians                                         // drift amplitude in book heights
// own column of head k in css px: between the midpoints to its neighbours' holes, OWN_MARGIN photo px inside them (the rest box stays inside)
export const OWN_MARGIN = 20;
export function ownColumn(g, v, k, out) {
  const hs = g.holes, n = hs.length;
  out.colLo = k > 0 ? ((hs[k - 1].cx + hs[k].cx) / 2 + OWN_MARGIN) * v.s + v.ox : -1e9;
  out.colHi = k < n - 1 ? ((hs[k].cx + hs[k + 1].cx) / 2 - OWN_MARGIN) * v.s + v.ox : 1e9;
  return out;
}
export function restPoint(o, k, i, cycle, ctx, lane) {
  const j = hash(i * 17 + cycle * 7.3), j2 = hash(i * 29 + cycle * 3.1);   // the same jitter on every head (one rule for the three)
  const dx0 = lane.dx * ctx.vs, dy0 = lane.dy * ctx.vs, D0 = Math.hypot(dx0, dy0) || 1;
  const ang0 = Math.atan2(dy0, dx0) + (j - 0.5) * 0.10;
  const hs = ctx.hs * lane.sc, hh = 0.5 * hs * 1.06 + DRIFT_AMP * hs + 4, hw = 0.5 * hs * ctx.aspect * 1.12 + DRIFT_AMP * hs + 4;
  const D = D0 * (1 + (j2 - 0.5) * 0.06);
  // the anchor's ray first; when no point of it is clear of the people, the same search on rays turned away from the line (up for the upper
  // anchor, down for the lower one), then toward it: one rule for every head, the room around each head decides
  let ex = Math.cos(ang0), ey = Math.sin(ang0), T = 0, bestH = 1e9, bx = ex, by = ey, bT = 0;
  const turn = dy0 < 0 ? -1 : 1;
  for (const da of ctx.body ? BODY_TURNS : BODY_TURNS0) {
    const a = ang0 + turn * da; ex = Math.cos(a); ey = Math.sin(a);
    // round 4 (Luis: 'a book of AI-native goes to Telco'): the rest point never leaves its own head's column (the midpoints between holes,
    // minus OWN_MARGIN photo px): a book always reads as its own head's
    const hwb = 0.5 * hs * ctx.aspect;   // the whole cover (not only its centre) stays in the column
    const Tcol = ctx.colHi === undefined ? Infinity : ex > 1e-6 ? (ctx.colHi - hwb - ctx.hx) / ex : ex < -1e-6 ? (ctx.colLo + hwb - ctx.hx) / ex : Infinity;
    T = Math.min(Tcol, fitRest(ctx.hx, ctx.hy, ex, ey, D, hw, hh, ctx.W, ctx.H, ctx.rects, 22, 1.5 * ctx.R, ctx.soft));
    if (!ctx.body) { bx = ex; by = ey; bT = T; break; }
    const Tmax = Math.min(Tcol, fitRest(ctx.hx, ctx.hy, ex, ey, 4 * D, hw, hh, ctx.W, ctx.H, ctx.rects, 22, 1.5 * ctx.R, null));
    T = bodyFit(ctx.body, ctx.hx, ctx.hy, ex, ey, T, Tmax, 1.5 * ctx.R, hw - DRIFT_AMP * hs * 0.5, hh - DRIFT_AMP * hs * 0.5, ctx.vs, ctx.vox, ctx.voy);
    if (fitHits.n < bestH) { bestH = fitHits.n; bx = ex; by = ey; bT = T; }
    if (!fitHits.n) break;
  }
  ex = bx; ey = by; T = bT;
  o.restX = ctx.hx + ex * T; o.restY = ctx.hy + ey * T; o.ex = ex; o.ey = ey; o.T = T;
  return o;
}
export function poseAt(o, k, i, lane, st, ctx, t) {
  const F = ctx.F, W = ctx.W, H = ctx.H, zr = lane.z * F;
  restPoint(o, k, i, st.cycle, ctx, lane);
  const sg = hash(k * 53 + i * 11 + st.cycle * 5.7) > 0.5 ? 1 : -1, sg2 = hash(k * 19 + i * 37 + st.cycle) > 0.5 ? 1 : -1;
  const ry0 = 0.24 * ((k + i) % 2 ? -1 : 1), rx0 = -0.07;
  // drift: a slow float in x, y and z (breathing), slow rotation; it runs on wall time so it is continuous through every phase change
  const ph = i * 1.71 + k * 2.3, a = DRIFT_AMP * ctx.hs * lane.sc;
  const dx = a * Math.sin(0.37 * t + ph), dy = a * 0.8 * Math.sin(0.29 * t + ph * 1.3), dz = 0.035 * F * Math.sin(0.23 * t + ph * 0.7);
  const drx = 0.10 * Math.sin(0.31 * t + ph), dry = 0.16 * Math.sin(0.21 * t + ph * 1.9), drz = 0.045 * Math.sin(0.17 * t + ph * 0.4);
  o.k = 1 + 0.018 * Math.sin(0.53 * t + ph); o.occ = 0; o.squash = 0; o.lens = 0; o.tidal = 0; o.red = 0; o.alpha = 1; o.f = 1;
  if (st.phase === 1) {                       // OUT: a straight 3D line from behind the hole (projects on the hole centre) to the rest point; tumbling dies with the ease-out
    const e = outE(st.u), env = e * e;
    const zb = Z_BIRTH * F, sb = persp(F, zb), zt = zr + dz * env, srt = persp(F, zt);
    const bx = W / 2 + (ctx.hx - W / 2) / sb, by = H / 2 + (ctx.hy - H / 2) / sb;                // world point behind the hole
    const tx = W / 2 + (o.restX + dx * env - W / 2) / srt, ty = H / 2 + (o.restY + dy * env - H / 2) / srt;
    const z = zb + (zt - zb) * e, wx = bx + (tx - bx) * e, wy = by + (ty - by) * e, s = persp(F, z);
    o.sx = W / 2 + (wx - W / 2) * s; o.sy = H / 2 + (wy - H / 2) * s; o.z = z;
    const k1 = Math.pow(1 - e, 1.5);
    o.rx = rx0 + drx * env + sg * 2.4 * k1; o.ry = ry0 + dry * env - sg2 * 3.1 * k1; o.rz = drz * env + sg * 1.1 * k1;
    o.alpha = smooth(0, 0.05, st.u);           // toward the viewer, never lensed; it comes out of the sphere: what is still over the disc is hidden
    o.occ = 1;
    return o;
  }
  if (st.phase === 2) {                       // DRIFT
    o.sx = o.restX + dx; o.sy = o.restY + dy; o.z = zr + dz;
    o.rx = rx0 + drx; o.ry = ry0 + dry; o.rz = drz;
    return o;
  }
  if (st.phase === 3) {                       // PULL: the source point goes to the hole centre (distance fraction f), back in depth, squares to the ray
    const f = pullFrac(st.v), q = smooth(0, 0.3, st.v);
    const cx = o.restX + dx, cy = o.restY + dy, d0 = Math.hypot(cx - ctx.hx, cy - ctx.hy) || 1, rf = HORIZON * ctx.R, g = Math.max(0, (rf + (d0 - rf) * f) / d0);
    o.sx = ctx.hx + (cx - ctx.hx) * g; o.sy = ctx.hy + (cy - ctx.hy) * g;      // seen from far away it freezes on the horizon, it never crosses
    o.z = Z_END * F + (zr + dz - Z_END * F) * f;
    const roll = alignRoll(o.ex, o.ey);
    o.rx = (rx0 + drx) * (1 - q); o.ry = (ry0 + dry) * (1 - q); o.rz = drz + (roll - drz) * q;
    o.alpha = 1 - smooth(0.62, 1.0, st.v); o.lens = smooth(0.0, 0.25, st.v); o.tidal = TIDAL_A * smooth(0.08, 0.45, st.v); o.red = smooth(0.04, 0.5, st.v);
    o.f = f; o.squash = SQUASH * smooth(0.28, 0.85, st.v); o.occ = 0;
    return o;
  }
  o.alpha = 0; o.sx = ctx.hx; o.sy = ctx.hy; o.z = Z_END * F; o.rx = o.ry = o.rz = 0;
  return o;
}

// a book let go by the hand near its hole (or after its lane moved on) falls with the same infall law from where it was released:
// r = (x0, y0, z0 px, rx, ry, rz) release pose; v = 0..1 over PH.pull. Writes the same fields as poseAt.
export const DROP_PULL_R = 2.4;                                      // released within this many ring radii of its hole: the hole takes it
export function fallFrom(o, r, v, ctx) {
  const F = ctx.F, f = pullFrac(v), q = smooth(0, 0.3, v);
  const d0 = Math.hypot(r.x - ctx.hx, r.y - ctx.hy) || 1, rf = HORIZON * ctx.R, g = Math.max(0, (rf + (d0 - rf) * f) / d0);
  o.sx = ctx.hx + (r.x - ctx.hx) * g; o.sy = ctx.hy + (r.y - ctx.hy) * g; o.z = Z_END * F + (r.z - Z_END * F) * f;
  const roll = alignRoll((r.x - ctx.hx) / d0, (r.y - ctx.hy) / d0);
  o.rx = r.rx * (1 - q); o.ry = r.ry * (1 - q); o.rz = r.rz + (roll - r.rz) * q; o.k = 1;
  o.alpha = 1 - smooth(0.62, 1.0, v); o.lens = smooth(0.0, 0.25, v); o.tidal = TIDAL_A * smooth(0.08, 0.45, v); o.red = smooth(0.04, 0.5, v); o.f = f; o.squash = SQUASH * smooth(0.28, 0.85, v); o.occ = 0;
  return o;
}

// P3: faint reddened imprint on the disc edge where the book froze; builds at the end of the fall, fades IMPRINT_S after
export const IMPRINT_S = 3.6;
export const imprintOf = (st) => (st.phase === 3 ? 0.5 * smooth(0.6, 1, st.v) : st.phase === 0 && st.cycle >= 0 && st.after < IMPRINT_S ? 0.5 * (1 - smooth(0, 1, st.after / IMPRINT_S)) : 0);

// ---- rotation --------------------------------------------------------------------------------------------------
// R = Rz * Ry * Rx, column-major 9 floats (three.js Matrix3.elements order): columns are the local axes in world
export function rotMat(m, rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  m[0] = cz * cy; m[1] = sz * cy; m[2] = -sy;
  m[3] = cz * sy * sx - sz * cx; m[4] = sz * sy * sx + cz * cx; m[5] = cy * sx;
  m[6] = cz * sy * cx + sz * sx; m[7] = sz * sy * cx - cz * sx; m[8] = cy * cx;
  return m;
}

// ---- motion blur samples --------------------------------------------------------------------------------------------
export const SHUTTER = 0.05;                                         // seconds of motion integrated per frame
export const blurSamples = (px) => (px < 1.5 ? 1 : clamp(Math.ceil(px / 3), 2, 12));   // jittered in the shader, so 3 px spacing reads as a streak; loop cap 12

// ---- scroll -----------------------------------------------------------------------------------------------------
export const SCROLL_FADE_PX = 350;
export const scrollFade = (y) => 1 - 0.95 * clamp(y / SCROLL_FADE_PX, 0, 1);

// ---- topic labels (chest) ------------------------------------------------------------------------------------------
export function labelPose(g, v, k) {
  const c = g.chest[k];
  let o = 1;
  if (v.k >= 0) { o = v.u > 0 ? (k === v.k ? smooth(0.35, 0.8, v.u) : k === ((v.k + g.holes.length - 1) % g.holes.length) ? 1 - smooth(0.0, 0.5, v.u) : 0) : (k === v.k ? 1 : 0); }
  return { x: c.x * v.s + v.ox, y: Math.min(c.y * v.s + v.oy, v.H0 ? v.H0 - 70 : 1e9), o };   // never under the bottom edge (light frame crops the shirts)
}
// the strip above the hair: where the nav and the headline live (wide); tall: the top of the frame
export function headBand(W, H, v) {
  if (v.k < 0) return { top: Math.max(0, v.oy), bottom: (v.headTop || HEAD_TOP) * v.s + v.oy, tall: false };
  return { top: 0, bottom: Math.round(H * 0.3), tall: true };
}
