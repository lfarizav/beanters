/* Layouts for /books/ scenes 1 and 2. Pure functions: no DOM, no three.js, no clock.
   Units are CSS px. Output space: origin at the pin centre, x right, y UP, z toward the viewer.
   Input zones are CSS px from the pin top left (y down). Spec: books-v2 storyboard, sections 4 and 5. */

const DEG = Math.PI / 180, TAU = Math.PI * 2;
const CELL = 7 / 9;           /* covers are placed by height in cells of ratio 7:9 */

export const DAY_ORDER = [
  "kcna", "cka", "ckad", "cks", "ckne", "cgoa-comico", "kca-comico",                      /* 7 light */
  "lfcs-comico", "pca-comico", "ica-comico", "cca-comico", "capa-comico", "cba-comico",
  "otca-comico", "iac-comico", "canonical-telco-comico", "afcn-comico", "aiko-comico",
  "atr-comico", "aft-comico", "aef-comico"                                               /* 14 dark */
];
export const LIGHT_COUNT = 7;

const FULL = (id) => (/^(kcna|cka|ckad|cks|ckne)$/.test(id) ? id : id + "-comico");
export const WORD_ORDER = [
  "kcna", "lfcs", "cgoa", "aiko", "capa", "cka", "cca", "aft", "kca", "pca", "cks", "ica", "iac",
  "ckad", "otca", "aef", "ckne", "cba", "canonical-telco", "atr", "afcn"
].map(FULL);

export const TOPICS = ["cloud", "ai", "telco", "meet"];

/* Topic map (areas). The data file may carry its own `areas`; this is the fallback. */
export const AREAS = {
  kcna: ["cloud"], cka: ["cloud"], ckad: ["cloud"], cks: ["cloud"], ckne: ["cloud"],
  "capa-comico": ["cloud"], "cba-comico": ["cloud"], "cca-comico": ["cloud"], "cgoa-comico": ["cloud"],
  "iac-comico": ["cloud"], "ica-comico": ["cloud"], "kca-comico": ["cloud"], "lfcs-comico": ["cloud"],
  "otca-comico": ["cloud"], "pca-comico": ["cloud"],
  "aef-comico": ["ai"],
  "afcn-comico": ["cloud", "ai"], "aiko-comico": ["cloud", "ai"],
  "aft-comico": ["ai", "telco"],
  "canonical-telco-comico": ["cloud", "telco"],
  "atr-comico": ["cloud", "ai", "telco"]
};

/* Scroll anchors (storyboard section 5). */
export const JUMP = { cloud: 0.44, ai: 0.605, telco: 0.755, meet: 0.91 };
export const ANCHOR_P = 0.40;
/* The page opens with the photo opening (outside the pin), so the pinned scroll starts at scene 2: the first scroll position is P_START (cloud wall in place, list shown). */
export const P_START = 0.36;
export const rawOf = (P) => (clamp01(P) - P_START) / (1 - P_START);
const GROUP_START = [0.34, 0.53, 0.68, 0.83];     /* lit from here; group change = start -.02 .. +.02 */

/* ---------- small helpers ---------- */
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ss = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const mod = (a, n) => ((a % n) + n) % n;
const wrapPi = (a) => { a = mod(a + Math.PI, TAU) - Math.PI; return a === -Math.PI ? Math.PI : a; };

const areasOf = (c) => (c.areas && c.areas.length ? c.areas : AREAS[c.id] || []);
const outX = (view, zx) => zx - view.w / 2;
const outY = (view, zy) => view.h / 2 - zy;

function blank(h = 0) {
  return { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, h, o: 0, dim: 0, cell: null };
}

/** Ids of the covers in a topic, in DAY_ORDER. meet = more than one area. */
export function members(covers, topic) {
  const have = new Map(covers.map((c) => [c.id, c]));
  return DAY_ORDER.filter((id) => {
    const c = have.get(id);
    if (!c) return false;
    const a = areasOf(c);
    return topic === "meet" ? a.length > 1 : a.includes(topic);
  });
}

/* ---------- floatLayout: a procession ---------- */
/* rows for |q| = 0..5: cx, cy (fractions of the zone), h/H, o, dim, z */
const FLOAT_WIDE = [
  [0.5, 0.5, 1, 1, 0, 0], [0.745, 0.58, 0.68, 1, 0.08, -10], [0.885, 0.34, 0.5, 1, 0.22, -20],
  [0.925, 0.76, 0.36, 1, 0.38, -30], [0.945, 0.15, 0.26, 1, 0.55, -40], [0.945, 0.5, 0.2, 0, 0.7, -50]
];
const FLOAT_NARROW = [
  [0.5, 0.5, 1, 1, 0, 0], [0.9, 0.58, 0.68, 1, 0.08, -10], [0.97, 0.26, 0.46, 1, 0.22, -20],
  [1.15, 0.7, 0.36, 0, 0.38, -30], [1.15, 0.3, 0.26, 0, 0.55, -40], [1.15, 0.3, 0.2, 0, 0.7, -50]
];

export function frontHeight(zone) { return Math.min(0.97 * zone.h, (0.56 * zone.w) / 0.778); }

/** q of cover id for word step n (real): index in WORD_ORDER minus n, wrapped to -10.5..10.5. */
export function wordQ(id, n) {
  const i = WORD_ORDER.indexOf(id);
  return i < 0 ? 99 : mod(i - n + 10.5, 21) - 10.5;
}

export function floatLayout(covers, view, n) {
  const z = view.zones.hero, H = frontHeight(z), T = view.wide ? FLOAT_WIDE : FLOAT_NARROW;
  return covers.map((c) => {
    const q = wordQ(c.id, n), a = Math.min(Math.abs(q), 5), f = Math.floor(a), g = Math.min(f + 1, 5);
    const r0 = T[f], r1 = T[g], k = a - f;
    const L = (j) => lerp(r0[j], r1[j], k);
    let cx = L(0), cy = L(1);
    if (q < 0) { cx = 1 - cx; cy = 1 - cy; }
    const h = H * L(2);
    const p = blank(h);
    p.x = outX(view, z.x + cx * z.w); p.y = outY(view, z.y + cy * z.h);
    p.z = L(5); p.o = L(3); p.dim = L(4);
    p.rz = -1.5 * DEG * Math.max(-2, Math.min(2, q));
    if (q === 99) p.o = 0;
    return p;
  });
}

/** Idle float offset (px, y up) for the covers that wait in the procession. Fades out by P .10. */
export function idleDy(index, tMs, P) {
  const f = 1 - ss(P / 0.10);
  return f * 5 * Math.sin((TAU * tMs) / 7000 + index * 0.97);
}

/* ---------- arcLayout: the sun path ---------- */
/* The 21 covers stand in DAY_ORDER along one wide calm arc, like the path of the sun. t is the time of day, 0..1;
   the cover at the top is index 20*t (real), the largest, in front. The series wraps: after the darkest night comes
   dawn again, so there are neighbours on both sides of the top cover at every moment and the arc is symmetric.
   Size falls off with the distance u (in covers) from the top; the x spacing follows the sizes so nothing piles up. */
export const ARC = {
  wide: { hTop: 0.66, hHorizon: 0.22, u0: 0.9, c0: 1.8, overlap: 0.86, curve: 1.7 },
  narrow: { hTop: 0.52, hHorizon: 0.17, u0: 0.9, c0: 1.8, overlap: 0.8, curve: 1.8 },
  rzK: 0.55, rzMax: 16 * DEG, dimMax: 0.15
};
export const topIndex = (t) => 20 * clamp01(t);
export function arcT(frontId) { return Math.max(0, DAY_ORDER.indexOf(frontId)) / 20; }

export function arcLayout(covers, view, t) {
  const z = view.zones.ring, A = view.wide ? ARC.wide : ARC.narrow, r = CELL;
  const hT = A.hTop * z.h, hH = A.hHorizon * z.h;
  const g = (u) => 1 / (1 + (u / A.u0) * (u / A.u0));
  const hOf = (u) => hH + (hT - hH) * g(u);
  const a = A.overlap * hH * r, d0 = A.overlap * ((hT + hOf(1)) / 2) * r, b = A.c0 * Math.max(0, d0 - a);
  const xOf = (u) => a * u + b * Math.atan(u / A.c0);
  const cx = outX(view, z.x + z.w / 2), X = 0.5 * z.w;
  const yTop = z.y + hT / 2, yBot = z.y + z.h - hH / 2;                     /* zone coordinates, y down */
  const c = topIndex(t);
  return covers.map((cv) => {
    const di = DAY_ORDER.indexOf(cv.id);
    if (di < 0) return blank(hH);
    const u = mod(di - c + 10.5, 21) - 10.5, x = xOf(u), ax = Math.min(1, Math.abs(x) / X);
    const p = blank(hOf(u));
    const yz = yTop + (yBot - yTop) * Math.pow(ax, A.curve);
    const slope = (yBot - yTop) * A.curve * Math.pow(Math.max(ax, 1e-6), A.curve - 1) / X * Math.sign(x) * (Math.abs(x) < X ? 1 : 0);
    p.x = cx + x; p.y = outY(view, yz); p.z = 60 * g(u);
    p.rz = -Math.max(-ARC.rzMax, Math.min(ARC.rzMax, ARC.rzK * Math.atan(slope)));
    p.dim = ARC.dimMax * (1 - g(u));
    p.o = (1 - ss((Math.abs(x) - 0.47 * z.w) / (0.1 * z.w))) * (1 - ss((Math.abs(u) - 8.5) / 1.6));
    return p;
  });
}

/* ---------- topicLayout ---------- */
function bestGrid(n, zw, zh, gap) {
  let best = null; const all = [];
  for (let c = 2; c <= Math.min(6, n); c++) {
    const rows = Math.ceil(n / c), w = (zw - (c - 1) * gap) / c;
    const h = Math.min(w / CELL, (zh - (rows - 1) * gap) / rows);
    all.push({ c, rows, h });
    if (!best || h > best.h + 1e-9) best = { c, rows, h };
  }
  /* prefer more columns when they cost under 10% of the height: the group then fills its zone (no uneven side gaps) */
  for (const g of all) if (g.c > best.c && g.h >= 0.9 * best.h) best = g;
  return best;
}

function parked(prev, i, zoneCenter, h0) {
  const p = prev && prev[i] ? { ...prev[i] } : { ...blank(h0), x: zoneCenter.x, y: zoneCenter.y };
  p.z = -400; p.o = 0; p.cell = null;
  return p;
}

function zoneCenter(view, z) { return { x: outX(view, z.x + z.w / 2), y: outY(view, z.y + z.h / 2) }; }

function flatPose(x, y, h) {
  const p = blank(h);
  p.x = x; p.y = y; p.o = 1; p.cell = { w: h * CELL, h, dy: 0 };
  return p;
}

/** prev (optional): Pose[] shown just before, so parked covers stay where they were. */
export function topicLayout(covers, view, topic, prev) {
  const z = view.zones.topics, zc = zoneCenter(view, z);
  const ids = members(covers, topic), out = new Array(covers.length);
  const idx = new Map(covers.map((c, i) => [c.id, i]));
  const set = (id, p) => { out[idx.get(id)] = p; };

  if (topic === "telco") {
    const gap = view.wide ? 20 : 12;
    const h = Math.min((z.h - gap) / 2, (z.w - gap) / 2 / CELL), cw = h * CELL;
    const left = zc.x - (2 * cw + gap) / 2 + cw / 2, right = left + cw + gap;
    set("aft-comico", flatPose(left, zc.y, h));
    set("canonical-telco-comico", flatPose(right, zc.y + (h + gap) / 2, h));
    set("atr-comico", flatPose(right, zc.y - (h + gap) / 2, h));
  } else {
    const gap = topic === "ai" ? (view.wide ? 20 : 14) : (view.wide ? 14 : 10);
    const g = bestGrid(ids.length, z.w, z.h, gap), cw = g.h * CELL;
    const bw = g.c * cw + (g.c - 1) * gap, bh = g.rows * g.h + (g.rows - 1) * gap;
    const x0 = zc.x - bw / 2, y0 = zc.y + bh / 2;           /* top of the block, y up */
    ids.forEach((id, i) => {
      const r = Math.floor(i / g.c), col = i % g.c, inRow = Math.min(g.c, ids.length - r * g.c);
      const shift = topic === "ai" ? ((g.c - inRow) * (cw + gap)) / 2 : 0;
      set(id, flatPose(x0 + shift + cw / 2 + col * (cw + gap), y0 - g.h / 2 - r * (g.h + gap), g.h));
    });
  }
  covers.forEach((c, i) => { if (!out[i]) out[i] = parked(prev, i, zc, 0.2 * z.h); });
  return out;
}

/* ---------- meetLayout ---------- */
const MEET = {
  "atr-comico": [0, -0.04, "all"],
  "afcn-comico": [-1, -0.35, 0], "aiko-comico": [1, -0.35, 0],
  "aft-comico": [-1, 0.24, 0], "canonical-telco-comico": [1, 0.24, 0]
};
/* wide screens: the four corner books stand closer to the centre and larger (criterion: "where they meet" is seen) */
const MEET_WIDE = { "afcn-comico": -0.31, "aiko-comico": -0.31, "aft-comico": 0.27, "canonical-telco-comico": 0.27 };
export function meetLabelBox(view) { return view.wide ? { w: 150, lh: 20, gap: 8 } : { w: 112, lh: 17, gap: 8 }; }

export function meetLayout(covers, view, prev) {
  const z = view.zones.topics, zc = zoneCenter(view, z), lab = meetLabelBox(view);
  const c = view.wide ? 0.33 : 0.345, labH = lab.gap + 2 * lab.lh;
  const idx = new Map(covers.map((cv, i) => [cv.id, i]));
  const out = new Array(covers.length);
  Object.keys(MEET).forEach((id) => {
    if (!idx.has(id)) return;
    const [kx, cy0, big] = MEET[id];
    const cy = view.wide && MEET_WIDE[id] != null ? MEET_WIDE[id] : cy0;
    const h = big ? Math.min(0.31 * z.h, (0.4 * z.w) / 0.778) : (view.wide ? 0.285 : 0.24) * z.h;
    const ratio = covers[idx.get(id)].ratio || CELL;
    const cellH = h + labH, cellW = Math.max(h * ratio, lab.w);
    const cellCx = zc.x + (big ? 0 : kx * c * z.w);
    /* y up; the cell is kept inside the zone (the table puts the top corners within about 1 px of its edge) */
    const zTop = outY(view, z.y), zBot = outY(view, z.y + z.h);
    const cellCy = Math.max(zBot + cellH / 2, Math.min(zTop - cellH / 2, zc.y - cy * z.h));
    const p = blank(h);
    p.x = cellCx; p.y = cellCy + cellH / 2 - h / 2; p.o = 1;
    p.cell = { w: cellW, h: cellH, dy: -(cellH - h) / 2 };
    out[idx.get(id)] = p;
  });
  covers.forEach((cv, i) => { if (!out[i]) out[i] = parked(prev, i, zc, 0.2 * z.h); });
  return out;
}

/* ---------- mixing and timeline ---------- */
export function mixPose(a, b, k) {
  const m = (f) => a[f] + (b[f] - a[f]) * k;
  const cell = a.cell && b.cell
    ? { w: lerp(a.cell.w, b.cell.w, k), h: lerp(a.cell.h, b.cell.h, k), dy: lerp(a.cell.dy || 0, b.cell.dy || 0, k) }
    : null;
  return { x: m("x"), y: m("y"), z: m("z"), rx: m("rx"), ry: m("ry"), rz: m("rz"), h: m("h"), o: m("o"), dim: m("dim"), cell };
}

/** What is going on at scroll progress P (0..1). Pure. */
export function timeline(P) {
  P = clamp01(P);
  let topic = "";
  if (P >= GROUP_START[3]) topic = "meet"; else if (P >= GROUP_START[2]) topic = "telco";
  else if (P >= GROUP_START[1]) topic = "ai"; else if (P >= GROUP_START[0]) topic = "cloud";
  /* group change between lit topics: from .. to, t 0..1 */
  let from = 0, to = 0, tg = 0;
  for (let j = 1; j < 4; j++) {
    const t = clamp01((P - (GROUP_START[j] - 0.02)) / 0.04);
    if (t >= 1) { from = to = j; tg = 0; } else if (t > 0) { from = j - 1; to = j; tg = t; break; }
  }
  const titleF = clamp01((P - 0.26) / 0.02), listF = clamp01((P - 0.34) / 0.02);
  return {
    P, scene: P >= 0.31 ? 2 : 1, topic,
    arc: clamp01((P - 0.12) / 0.05),                     /* float -> arc, the current book at the top (after the foot has faded) */
    day: clamp01((P - 0.17) / 0.11),                     /* the day passes: top of the arc goes to night */
    arcLine: clamp01((P - 0.17) / 0.02) * (1 - clamp01((P - 0.25) / 0.02)),   /* the one line in the lede place */
    wall: clamp01((P - 0.28) / 0.06),                    /* arc -> cloud wall */
    from, to, tg,
    foot: 1 - clamp01((P - 0.08) / 0.04),
    title: 1 - titleF, titleDy: -24 * ss(titleF),        /* px, up */
    list: listF, listDy: 16 * (1 - ss(listF)),           /* px, starts 16 below */
    words: P < 0.08, idle: P < 0.10
  };
}

/* per-cover delay: rank/21 of the first 30% of the range */
function staggered(t, rank, lead = 0) { return ss((t - lead - 0.3 * (rank / 21)) / (0.7 - lead)); }

/** Poses of every cover at progress P and word step n (real). */
export function posesAt(covers, view, P, n) {
  const t = timeline(P);
  const frontId = WORD_ORDER[mod(Math.round(n), 21)];
  const iF = Math.max(0, DAY_ORDER.indexOf(frontId));
  const rank = (c) => mod(DAY_ORDER.indexOf(c.id) - iF, 21);
  if (P < 0.12) return floatLayout(covers, view, n);
  const arc = arcLayout(covers, view, t.day);                 /* the day always begins at dawn: t = 0 until P .17 */
  if (P < 0.17) {
    const f = floatLayout(covers, view, n);
    return covers.map((c, i) => mixPose(f[i], arc[i], staggered(t.arc, rank(c))));
  }
  if (P < 0.28) return arc;
  const arcEnd = arcLayout(covers, view, 1);
  const cloud = topicLayout(covers, view, "cloud", arcEnd);
  if (P < 0.34) {
    /* row by row in day order; the covers that do not belong to the cloud wall fade where they stand */
    const mem = members(covers, "cloud"), nm = mem.length;
    return covers.map((c, i) => {
      const r = mem.indexOf(c.id);
      const k = r < 0 ? ss(t.wall / 0.3) : ss((t.wall - 0.5 * (r / nm)) / 0.5);
      return mixPose(arcEnd[i], cloud[i], k);
    });
  }
  if (t.tg === 0 && t.from === 0) return cloud;
  const ai = topicLayout(covers, view, "ai", cloud);
  const telco = topicLayout(covers, view, "telco", ai);
  const meet = meetLayout(covers, view, telco);
  const L = [cloud, ai, telco, meet];
  if (t.tg === 0) return L[t.from];
  return covers.map((c, i) => mixPose(L[t.from][i], L[t.to][i], staggered(t.tg, mod(DAY_ORDER.indexOf(c.id), 21))));
}

/** Id of the cover at the top of the arc (the word follows it from P .12, when the day begins at dawn). */
export function topCoverId(P) {
  return DAY_ORDER[Math.round(topIndex(timeline(P).day)) % 21];
}

/** Cover rectangle (and its hit cell) in CSS px from the pin top left. Rotation is ignored (used at rest). */
export function project(pose, ratio, view) {
  const s = view.d / (view.d - pose.z);
  const cx = view.w / 2 + pose.x * s, cy = view.h / 2 - pose.y * s;
  const w = pose.h * ratio * s, h = pose.h * s;
  const r = { x: cx - w / 2, y: cy - h / 2, w, h, s };
  if (pose.cell) {
    const ccx = cx, ccy = cy - (pose.cell.dy || 0) * s;
    r.cell = { x: ccx - (pose.cell.w * s) / 2, y: ccy - (pose.cell.h * s) / 2, w: pose.cell.w * s, h: pose.cell.h * s };
  }
  return r;
}

/** The frames Still cuts between: scroll progress -> fixed P. */
export function stillP(P) {
  if (P < 0.31) return 0;
  const t = timeline(P).topic || "cloud";
  return JUMP[t];
}

/** Scroll progress. stageTop = page y of the stage top; the pin sticks navH below the viewport top. */
export function progress(scrollY, stageTop, stageH, pinH, navH = 60) {
  const range = stageH - pinH;
  return range > 0 ? P_START + (1 - P_START) * clamp01((scrollY - (stageTop - navH)) / range) : P_START;
}
/** Inverse of progress: the scrollY that shows P. */
export function scrollForP(P, stageTop, stageH, pinH, navH = 60) {
  return stageTop - navH + clamp01(rawOf(P)) * (stageH - pinH);
}
