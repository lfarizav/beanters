// Shaders of the photo opening (dark theme only: the photo is the base).
// 1) BG: the photo, its light breathing (halo shimmer), warm dust drawn into the three rings, the faint imprints of fallen books.
// 2) BOOK: one screen quad per book. The fragment ray-casts a real slab (cover, back, spine, page edges) through N sub-frame poses (motion blur
//    with RGB split), bends the view ray through the point-mass lens of its hole, stretches it along the radial axis (tide), reddens and dims it
//    near the ring (redshift), wraps the ring light over it, softens it with depth (DOF) and throws a soft shadow. Output is premultiplied.
// Photo px  p = (css - (ox,oy)) / s.   uHole[i] = (cx, cy, ring_r, inner_r) in photo px.

const COMMON = `
precision highp float;
uniform sampler2D uPhoto;
uniform vec2 uRes; uniform float uDpr; uniform vec3 uView; uniform vec2 uImg;
uniform vec4 uHole[3]; uniform float uTime, uShim, uLineY, uLight;
uniform vec3 uGc[6];      // light photo: smooth model of its white ground (quadratic in photo uv, fitted by tools/fit_ground.py), used past the photo's edges
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float lumaOf(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float sstep(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }   // smoothstep that also runs downhill (a > b); GLSL leaves a >= b undefined

// (A) water over the whole opening: damped concentric waves from the pointer path (up to 6 drops: css x, y, age s, strength). Analytic, in the
// passes that already exist (photo, holes, books): no extra pass, no render target. Returns the css offset; slope feeds a faint glint.
uniform vec4 uDrop[6]; uniform int uDropN;
vec2 water(vec2 css, out float slope){
  slope = 0.0; vec2 off = vec2(0.0);
#ifdef NO_WATER
  return off;
#endif
  for (int i = 0; i < 6; i++) {
    if (i >= uDropN) break;
    vec4 q = uDrop[i]; float age = q.z; if (age < 0.0 || age > 1.3) continue;
    vec2 d = css - q.xy; float rp = length(d), lam = 34.0, fr = 230.0 * age;
    if (rp > fr + lam) continue;
    float ph = 6.2831853 * (rp - fr) / lam;
    float env = exp(-age / 0.33) * exp(-(fr - rp) / 90.0) * clamp((fr + lam - rp) / (1.5 * lam), 0.0, 1.0) * clamp(age / 0.06, 0.0, 1.0) / (1.0 + fr / 260.0);
    float amp = 4.5 * q.w * env;
    off += (rp > 1e-3 ? d / rp : vec2(0.0)) * amp * sin(ph); slope += amp * cos(ph) * 6.2831853 / lam;
  }
  return off;
}
vec3 waterLight(vec3 c, float slope){ return c * (1.0 + 0.09 * clamp(slope, -1.5, 1.5)) + vec3(1.0, 0.92, 0.82) * 0.045 * max(slope, 0.0); }
vec3 ground(vec2 p){ vec2 q = p / uImg; return uGc[0] + uGc[1] * q.x + uGc[2] * q.y + uGc[3] * q.x * q.x + uGc[4] * q.y * q.y + uGc[5] * q.x * q.y; }
const vec3 GOLD = vec3(0.66, 0.47, 0.22);
// the photo at photo px p. Dark: the texture (its ground is black, the clamped edge is black too).
// Light: past the edges the fitted white ground (the edge's own detail fades out over 60 px, no smeared columns), and the light line restyled for
// white: the photo's cream line is replaced by what lies behind it (rows above and below) with a soft shadow and a fine gold core.
vec3 photoAt(vec2 p){
  if (uLight < 0.5) return texture2D(uPhoto, p / uImg).rgb;
  vec2 pc = clamp(p, vec2(0.5), uImg - 0.5); vec3 col = texture2D(uPhoto, pc / uImg).rgb;
  float de = length(p - pc);
  if (de > 0.0) col = ground(p) + (col - ground(pc)) * exp(-de / 60.0);
  float dy = p.y - uLineY;
  if (abs(dy) < 9.0) {
    float nearHole = 0.0;
    for (int i = 0; i < 3; i++) { float rr = length(p - uHole[i].xy) / uHole[i].z; nearHole = max(nearHole, 1.0 - sstep(1.9, 2.4, rr)); }
    if (nearHole < 1.0) {
      vec2 qa = vec2(p.x, uLineY - 9.0), qb = vec2(p.x, uLineY + 9.0);
      vec3 a = texture2D(uPhoto, clamp(qa, vec2(0.5), uImg - 0.5) / uImg).rgb, b = texture2D(uPhoto, clamp(qb, vec2(0.5), uImg - 0.5) / uImg).rgb;
      if (p.x < 0.0 || p.x > uImg.x) { a = ground(qa); b = ground(qb); }
      vec3 behind = mix(a, b, (dy + 9.0) / 18.0);
      vec3 l = mix(col, behind, 1.0 - sstep(3.5, 7.0, abs(dy)));
      l *= 1.0 - 0.10 * exp(-pow((dy - 1.6) / 4.5, 2.0));                                           // soft shadow, a little below the line
      float glint = uShim > 0.0 ? 0.5 + 0.5 * sin(p.x * 0.006 - uTime * 0.9) * sin(p.x * 0.0023 + uTime * 0.37) : 0.5;
      l = mix(l, GOLD * (0.86 + 0.28 * glint), 0.92 * exp(-dy * dy / 1.1));                         // the fine gold core (live: a slow travelling glint)
      col = mix(l, col, nearHole);
    }
  }
  return col;
}
`;

export const FS_VERT = `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const BG_FRAG = COMMON + `
uniform vec2 uBuf;         // real drawing-buffer size (device px): W * dpr is rounded down by the browser
float gSlope;
vec2 photoPx(){ vec2 css = vec2(gl_FragCoord.x, uBuf.y - gl_FragCoord.y) * uRes / uBuf; css += water(css, gSlope); return (css - uView.yz) / uView.x; }
// the full-screen pass is only the photo (one fetch); the moving light lives in three small quads around the holes (HOLE_*), so most pixels cost one texel
void main(){
  vec2 p = photoPx();
  vec3 col = waterLight(photoAt(p), gSlope);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 7.0) + hash(gl_FragCoord.yx + 3.7 + fract(uTime) * 5.0) - 1.0) / 255.0;   // triangular dither: no banding on the smooth grounds
  gl_FragColor = vec4(col, 1.0);
}`;

// one quad per hole (screen box uBox, css px): the same photo texel plus its shimmer, the dust drawn in and the imprint; opaque, drawn after BG
export const HOLE_VERT = `
uniform vec4 uBox; uniform vec2 uRes;
void main(){ vec2 px = mix(uBox.xy, uBox.zw, position.xy + 0.5); gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0); }`;
export const HOLE_FRAG = COMMON + `
uniform vec2 uBuf; uniform float uDust; uniform vec4 uH; uniform vec4 uImpK; uniform float uIdx;
float gSlope;
vec2 photoPx(){ vec2 css = vec2(gl_FragCoord.x, uBuf.y - gl_FragCoord.y) * uRes / uBuf; css += water(css, gSlope); return (css - uView.yz) / uView.x; }
void main(){
  vec2 p = photoPx();
  vec3 col = waterLight(photoAt(p), gSlope);
  vec2 d = p - uH.xy; float best = length(d) / uH.z, idx = uIdx;
  float ang = atan(d.y, d.x), breath = 0.5 + 0.5 * sin(uTime * 0.7 + idx * 1.9), shimOn = uShim > 0.0 ? 1.0 : 0.0;
  float nA = 0.6 * sin(ang * 3.0 + uTime * 0.55 + 1.7 * sin(ang * 2.0 - uTime * 0.31 + idx)) + 0.4 * sin(ang * 5.0 - uTime * 0.8 + idx * 2.1);
  if (uLight > 0.5) {
    // white ground: a glow cannot glow. A crisp dark sphere, a fine gold photon ring and swoosh with a soft contact shadow, the halo the
    // photo painted on the hair taken back (never brighter than the hair just outside it), a soft gold reflection on the skin and hair near it
    float dyr = abs(d.y) / uH.z, L0 = lumaOf(col), warm = col.r - col.b;
    if (best > 1.06 && best < 1.75 && dyr > 0.16) {
      // the hair's own level just outside the halo (four taps around 1.85 R, spread in angle): the halo is scaled down to it, keeping its texture
      vec2 u = d / max(length(d), 1e-3), v = vec2(-u.y, u.x);
      float Lo = 0.25 * (lumaOf(texture2D(uPhoto, (uH.xy + (u * 1.85 + v * 0.18) * uH.z) / uImg).rgb) + lumaOf(texture2D(uPhoto, (uH.xy + (u * 1.85 - v * 0.18) * uH.z) / uImg).rgb)
                       + lumaOf(texture2D(uPhoto, (uH.xy + (u * 2.05 + v * 0.30) * uH.z) / uImg).rgb) + lumaOf(texture2D(uPhoto, (uH.xy + (u * 2.05 - v * 0.30) * uH.z) / uImg).rgb));
      float w = sstep(1.06, 1.14, best) * (1.0 - sstep(1.45, 1.75, best)) * sstep(0.16, 0.26, dyr), Lc = lumaOf(col);
      float g = min(1.0, (Lo + 0.03) / max(Lc, 1e-3));
      col *= mix(1.0, g, 0.9 * w);
    }
    float wR = exp(-pow((best - 1.025) / 0.055, 2.0)) * sstep(0.03, 0.10, warm) * sstep(0.30, 0.55, L0);
    float wS = exp(-pow(dyr / 0.10, 2.0)) * sstep(0.97, 1.05, best) * (1.0 - sstep(1.6, 2.4, best)) * sstep(0.03, 0.09, warm) * sstep(0.35, 0.6, L0);
    float wG = max(wR, wS);
    vec3 gold = mix(vec3(0.40, 0.25, 0.09), vec3(0.95, 0.80, 0.52), sstep(0.35, 1.0, L0)) * (1.0 + 0.16 * shimOn * nA);
    col = mix(col, gold, 0.8 * wG);
    col *= 1.0 - 0.17 * exp(-pow((best - 1.11) / 0.07, 2.0)) * (1.0 - wS);                        // contact shadow just outside the ring
    col = mix(col, vec3(0.012, 0.010, 0.009), 0.7 * sstep(0.97, 0.93, best));                     // the sphere: crisp and deep
    float fall = sstep(1.06, 1.18, best) * exp(-max(best - 1.15, 0.0) / 0.55), body = 1.0 - sstep(0.72, 0.86, lumaOf(col));
    col *= mix(vec3(1.0), vec3(1.10, 1.02, 0.86), fall * body * (0.55 + 0.25 * breath + 0.20 * shimOn * nA));
  } else if (best < 2.6 && uShim > 0.0) {
    // dark: the warm light of the ring touches the skin and hair near it (a bounce that breathes with the ring), never the black ground
    float Lb = lumaOf(col), skin = sstep(0.015, 0.06, Lb) * (1.0 - sstep(0.40, 0.65, Lb));
    float fall = sstep(1.06, 1.20, best) * exp(-max(best - 1.15, 0.0) / 0.5);
    col *= 1.0 + vec3(0.42, 0.24, 0.08) * fall * skin * (0.75 + 0.25 * breath + 0.2 * nA);
  }
  // shimmer: the photo's own light, a gain only (never a colour of its own)
  if (best < 2.6 && uShim > 0.0 && uLight < 0.5) {
    float L = lumaOf(col);
    float n = 0.6 * sin(ang * 3.0 + uTime * 0.55 + 1.7 * sin(ang * 2.0 - uTime * 0.31 + idx)) + 0.4 * sin(ang * 5.0 - uTime * 0.8 + idx * 2.1);
    float ring = exp(-pow((best - 1.0) / 0.16, 2.0)) * smoothstep(0.30, 0.62, L);
    float lineBand = exp(-pow((p.y - uLineY) / 9.0, 2.0)) * (1.0 - smoothstep(1.0, 2.6, best)) * smoothstep(0.25, 0.6, L);
    float glow = (1.0 - smoothstep(1.0, 2.4, best)) * smoothstep(0.012, 0.06, L) * (1.0 - smoothstep(0.10, 0.20, L));
    col *= 1.0 + uShim * (n * (ring + 0.7 * lineBand) + 0.8 * glow * n + 0.35 * (breath - 0.5) * (ring + lineBand));
  }
  // warm dust falling into the ring along a slow spiral (particle id = row of the inward flow, column of the swirl)
  if (best > 1.06 && best < 3.3 && uDust > 0.0 && uLight < 0.5) {
    float lr = log(best);
    float flow = lr * 7.0 + uTime * (0.50 + 0.07 * idx), row = floor(flow), cols = 30.0;
    float u = (atan(d.y, d.x) / 6.2831853 + 0.5 + uTime * 0.018 + lr * 0.30) * cols + hash(vec2(row, idx)) * 9.0;
    vec2 cell = vec2(floor(u), row); float hh = hash(cell + idx * 17.0);
    if (hh >= 0.80) {
      vec2 f = vec2(fract(u), fract(flow)) - 0.5 + (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.5;
      vec2 px = f * vec2(best * uH.z * 6.2831853 / cols, best * uH.z / 7.0) * uView.x;
      col += vec3(1.0, 0.80, 0.58) * exp(-dot(px, px) / 1.4) * sstep(3.3, 2.3, best) * smoothstep(1.06, 1.45, best) * (0.45 + 0.55 * hh) * uDust;
    }
  }
  // the faint reddened imprint where the last book froze on the disc edge
  if (uImpK.y > 0.002) {
    float r = length(d) / uH.w;
    if (r > 1.0 && r < 1.4) { float a = atan(d.y, d.x) - uImpK.x, da = atan(sin(a), cos(a)); col += vec3(1.0, 0.30, 0.12) * exp(-pow((r - 1.035) / 0.03, 2.0)) * exp(-pow(da / 0.5, 2.0)) * uImpK.y; }
  }
  col += (hash(gl_FragCoord.xy + fract(uTime) * 7.0) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ------------------------------------------------------------------------------------------------ books
export const BOOK_VERT = `
uniform vec4 uBB; uniform vec2 uRes;
varying vec2 vPx;
void main(){ vec2 px = mix(uBB.xy, uBB.zw, position.xy + 0.5); vPx = px; gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0); }`;

export const BOOK_FRAG = `
precision highp float;
varying vec2 vPx;
uniform vec3 uCam;                  // eye: W/2, H/2, F (css px)
uniform sampler2D uMap;
uniform vec3 uHalf;                 // half width, half height, half thickness (world px)
uniform vec3 uP0, uP1; uniform mat3 uR0, uR1;   // centre and axes now and one shutter ago
uniform int uN;                     // motion samples
uniform vec2 uCs;                   // screen centre now
uniform vec4 uHoleS;                // hole: x, y, ring radius, disc radius (css px)
uniform vec4 uLens;                 // birth occlusion by the sphere (0..1), horizon mask (0..1), tidal A, radial squash onto the horizon (0..)
uniform vec4 uFx;                   // alpha, redshift ramp, chroma (0..1), coc (px)
uniform vec4 uSh;                   // shadow offset x, y (px), blur (px), amount
uniform vec4 uLit;                  // depth fog (0..1), sample spacing (px), hover lift (0..1), -
uniform float uPxU;                 // px per world unit at the book centre
uniform vec4 uRip[2];               // ripple: local centre (world units), age (s), strength
uniform float uLineS;               // y of the light line (css px)
uniform sampler2D uPhoto; uniform vec3 uView; uniform vec2 uImg;
uniform vec3 uAvg;                  // mean colour of the cover (spine and back)
uniform vec4 uBend;                 // drag flutter: amplitude (world px), wavenumber (1/world px), phase, -
uniform vec4 uBendA;                // drag direction (local unit x, y), held point (local x, y)
uniform float uLight;               // 0 dark photo (a dark room lit by the rings), 1 light photo (white ground, soft daylight, no glow)
uniform vec2 uExpo;                 // per-cover exposure gain (mean luminance brought into one band) and darkness (0..1) of the cover

float sstep(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// (A) water over the whole opening: damped concentric waves from the pointer path (up to 6 drops: css x, y, age s, strength). Analytic, in the
// passes that already exist (photo, holes, books): no extra pass, no render target. Returns the css offset; slope feeds a faint glint.
uniform vec4 uDrop[6]; uniform int uDropN;
vec2 water(vec2 css, out float slope){
  slope = 0.0; vec2 off = vec2(0.0);
#ifdef NO_WATER
  return off;
#endif
  for (int i = 0; i < 6; i++) {
    if (i >= uDropN) break;
    vec4 q = uDrop[i]; float age = q.z; if (age < 0.0 || age > 1.3) continue;
    vec2 d = css - q.xy; float rp = length(d), lam = 34.0, fr = 230.0 * age;
    if (rp > fr + lam) continue;
    float ph = 6.2831853 * (rp - fr) / lam;
    float env = exp(-age / 0.33) * exp(-(fr - rp) / 90.0) * clamp((fr + lam - rp) / (1.5 * lam), 0.0, 1.0) * clamp(age / 0.06, 0.0, 1.0) / (1.0 + fr / 260.0);
    float amp = 4.5 * q.w * env;
    off += (rp > 1e-3 ? d / rp : vec2(0.0)) * amp * sin(ph); slope += amp * cos(ph) * 6.2831853 / lam;
  }
  return off;
}
vec3 waterLight(vec3 c, float slope){ return c * (1.0 + 0.09 * clamp(slope, -1.5, 1.5)) + vec3(1.0, 0.92, 0.82) * 0.045 * max(slope, 0.0); }
float sdBox(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
// the cover as a sheet in moving air: a bend wave travels from the held point to the trailing edge (it grows with the distance to the hand,
// the trailing side flutters more). Returns the height above the cover plane; g = its gradient (for the normal).
float bendH(vec2 q, out vec2 g){
  vec2 dir = uBendA.xy; float x = dot(q - uBendA.zw, dir), L = 1.6 * max(uHalf.x, uHalf.y);
  float s = sstep(0.0, L, -x) + 0.35 * sstep(0.0, L, x), ph = uBend.y * x + uBend.z;
  g = dir * uBend.x * s * uBend.y * cos(ph);
  return uBend.x * s * sin(ph);
}
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
const vec3 WARM = vec3(1.0, 0.78, 0.55);

vec2 ripple(vec2 q, out float slope){
  slope = 0.0; vec2 off = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    vec4 r = uRip[i]; if (r.w <= 0.0) continue;
    vec2 d = (q - r.xy) * uPxU; float rp = length(d), age = r.z, lam = 26.0, fr = 160.0 * age;
    float ph = 6.2831853 * (rp - fr) / lam;
    float env = exp(-age / 0.5) * exp(-rp / 150.0) * sstep(fr + 0.5 * lam, fr - lam, rp) * smoothstep(0.0, 0.05, age);
    float amp = 4.5 * r.w * env;
    vec2 dir = rp > 1e-3 ? d / rp : vec2(0.0);
    off += dir * amp * sin(ph) / uPxU; slope += amp * cos(ph) * 6.2831853 / lam;
  }
  return off;
}
// cover texel with explicit gradients: mipmaps and anisotropic filtering stay on inside the motion loop (derivatives taken once, outside it)
vec2 gU, gV;
vec3 frontTex(vec2 q){ return textureGrad(uMap, q / (2.0 * uHalf.xy) + 0.5, gU, gV).rgb; }
// print on a laminated board seen in a dark room: whites are capped to the scene exposure with a soft shoulder, darks keep their colour
vec3 expose(vec3 c){ float L = luma(c); return c * (1.0 + L / 2.2) / (1.0 + L) + 0.012; }

// gravitational redshift seen from far away, as the image point nears the ring: warmer, dimmer as (1+z)^-1.8; never a hard line
// highlights roll off above the photo's own brightest skin (about 0.7): a lit cover never glares past the scene exposure
vec3 shoulder(vec3 c){ float L = luma(c); if (L <= 0.68) return c; float Lc = 0.68 + (L - 0.68) / (1.0 + (L - 0.68) / 0.16); return c * (Lc / L); }
vec3 observe(vec3 c, float rho){
  if (uFx.y <= 0.0) return c;
  float x = 1.0 + max(rho - 1.0, 1e-4) * 2.4;
  float z = (1.0 / sqrt(max(1.0 - 1.0 / x, 1e-4)) - 1.0) * uFx.y;
  float k = 1.0 - exp(-z * 0.9);
  vec3 warm = vec3(c.r + 0.30 * c.g, 0.74 * c.g + 0.08 * c.b, 0.42 * c.b);
  c = mix(c, warm, 0.85 * k);
  c = mix(c, vec3(dot(c, vec3(0.30, 0.59, 0.11))) * vec3(1.0, 0.78, 0.58), 0.35 * k);
  return c * pow(1.0 / (1.0 + z), 1.8);
}

void main(){
  float wSlope; vec2 p = vPx + water(vPx, wSlope);
  vec2 th = p - uHoleS.xy; float r = max(length(th), 1e-3);
  // 0) end of the fall: seen from far away the image flattens onto the horizon. A pixel at radius r shows the book at Rd + (r - Rd)(1 + squash),
  //    so what is left outside the disc becomes a thin arc hugging it, then fades: no blurred card left over hair or ears.
  if (uLens.w > 0.0 && r > uHoleS.w) p = uHoleS.xy + th / r * (uHoleS.w + (r - uHoleS.w) * (1.0 + uLens.w));   // r keeps the screen radius (mask below)
  // 1) tide: radial stretch about the book centre, grown with 1/rho^3 (rho in disc radii), squeezed across. No lensed arcs (not in the sources).
  vec2 ps = p;
  if (uLens.z > 0.0) {
    vec2 e = uCs - uHoleS.xy; float le = length(e); e = le > 1e-3 ? e / le : vec2(1.0, 0.0);
    vec2 n = vec2(-e.y, e.x), rel = ps - uCs;
    float rho = max(length(ps - uHoleS.xy) / uHoleS.w, 1.0), rc = max(le / uHoleS.w, 1.0);
    float a = uLens.z / (rho * rho * rho), ac = uLens.z / (rc * rc * rc);
    ps = uCs + e * (dot(rel, e) / (1.0 + a)) + n * (dot(rel, n) * sqrt(1.0 + ac));
  }
  vec3 O = vec3(uCam.xy, uCam.z), D = vec3(ps - uCam.xy, -uCam.z);
  // texel footprint of the newest pose (uniform control flow), widened by the depth of field
  { vec3 o = (O - uP0) * uR0, d = D * uR0; float tt = (uHalf.z * sign(-d.z) - o.z) / (abs(d.z) < 1e-5 ? -1e-5 : d.z); vec2 uv = (o.xy + d.xy * tt) / (2.0 * uHalf.xy);
    float wide = 1.0 + uFx.w * 0.5; gU = dFdx(uv) * wide; gV = dFdy(uv) * wide; }
  // 2) motion: N poses between one shutter ago (k = 0) and now (k = N-1). Chromatic smear: red leans on the newest poses, blue on the oldest.
  float soft = max(0.75, max(uFx.w, 0.6 * uLit.y)) / uPxU;
  vec3 accC = vec3(0.0), accA = vec3(0.0), wsum = vec3(0.0);
  vec3 hole3 = vec3(uHoleS.xy, 0.9 * uHoleS.z);
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // interleaved gradient noise: per-pixel shutter offset
  for (int k = 0; k < 12; k++) {
    if (k >= uN) break;
    float m = uN > 1 ? (float(k) + ign) / float(uN) : 1.0;
    float w0 = mix(0.45, 1.0, m), ch = uFx.z;
    vec3 w = w0 * vec3(1.0 + ch * (m - 0.5) * 1.3, 1.0, 1.0 - ch * (m - 0.5) * 1.3);
    wsum += w;
    vec3 P = mix(uP1, uP0, m);
    mat3 R = mat3(mix(uR1[0], uR0[0], m), mix(uR1[1], uR0[1], m), mix(uR1[2], uR0[2], m));
    vec3 o = (O - P) * R, d = D * R;
    d.z = abs(d.z) < 1e-5 ? 1e-5 : d.z;
    float tf = (uHalf.z - o.z) / d.z, tb = (-uHalf.z - o.z) / d.z;
    bool frontSeen = d.z < 0.0;
    vec2 qv = o.xy + d.xy * (frontSeen ? tf : tb), qo = o.xy + d.xy * (frontSeen ? tb : tf);
    float sv = sdBox(qv, uHalf.xy), so = sdBox(qo, uHalf.xy);
    vec3 dd = vec3(abs(d.x) < 1e-5 ? 1e-5 : d.x, abs(d.y) < 1e-5 ? 1e-5 : d.y, d.z), inv = 1.0 / dd;
    vec3 t1 = (-uHalf - o) * inv, t2 = (uHalf - o) * inv, tn = min(t1, t2), tx = max(t1, t2);
    float tN = max(max(tn.x, tn.y), tn.z), tX = min(min(tx.x, tx.y), tx.z);
    float hit = tX >= tN ? 1.0 : 0.0;
    float cov = max(max(sstep(soft, -soft, sv), sstep(soft, -soft, so)), hit);
    if (cov <= 0.0) continue;
    vec3 nL, col, hp; bool cover = false; float gloss = 0.0, edge = 1.0;
    if (hit > 0.5 && tN != tn.z) {
      hp = o + d * tN;
      if (tN == tn.x && hp.x < 0.0) { nL = vec3(-1.0, 0.0, 0.0); col = uAvg * 0.80 + 0.03; gloss = 0.5; }              // spine: the cover's colour, laminated
      else {                                                                                                               // page block
        nL = tN == tn.x ? vec3(1.0, 0.0, 0.0) : vec3(0.0, sign(hp.y), 0.0);
        float along = tN == tn.x ? hp.y : hp.x, s = 0.5 + 0.5 * sin(hp.z / uHalf.z * 9.0 + along * 0.02);
        col = mix(vec3(0.62, 0.58, 0.51), vec3(0.80, 0.77, 0.70), s);
      }
    } else {
      float hb = 0.0;
      nL = vec3(0.0, 0.0, frontSeen ? 1.0 : -1.0);
      if (frontSeen && uBend.x > 0.0) {            // ray against the bent sheet: two fixed-point steps from the flat hit
        vec2 g;
        for (int it = 0; it < 2; it++) { hb = bendH(qv, g); qv = o.xy + d.xy * ((uHalf.z + hb - o.z) / d.z); }
        hb = bendH(qv, g); nL = normalize(vec3(-g, 1.0)); sv = sdBox(qv, uHalf.xy);
      }
      hp = vec3(qv, (frontSeen ? uHalf.z : -uHalf.z) + hb);
      cover = frontSeen; gloss = 1.0;
      if (cover) { float sl; vec2 rq = qv + ripple(qv, sl); col = (uLight > 0.5 ? frontTex(rq) : expose(frontTex(rq))) * clamp(uExpo.x, 0.7, 1.6) * (1.0 + 0.6 * sl); edge = 0.90 + 0.10 * sstep(0.0, 0.10 * uHalf.x, -sv); }
      else col = uAvg * 0.45 + 0.03;
    }
    // one light model for every face: ambient + the photo's key (cool white, upper left) + the ring as a warm lamp that grows near the hole
    //   + glossy highlights of both (Blinn) + a grazing sheen; all of it on the same exposure as the photo
    vec3 Pw = P + R * hp, nW = R * nL, V = normalize(O - Pw);
    // the key is a near softbox (upper left, in front): its direction and its inverse-square falloff change across the cover, normalised at the centre
    vec3 Kp = vec3(uCam.xy, 0.0) + vec3(-0.62, -0.55, 0.78) * uCam.z * 0.95, toK = Kp - Pw, toK0 = Kp - P;
    float kfall = clamp(dot(toK0, toK0) / dot(toK, toK), 0.6, 1.5);
    vec3 Lk = normalize(toK);
    vec3 toH = hole3 - Pw; float dist = length(toH), near = exp(-max(length(Pw.xy - uHoleS.xy) / uHoleS.z - 1.0, 0.0) / 2.2);
    vec3 Lh = toH / dist;
    float dk = max(dot(nW, Lk), 0.0), dh = max(dot(nW, Lh), 0.0);
    vec3 lit = uLight > 0.5 ? vec3(0.66 + 0.42 * dk * kfall) * vec3(1.0, 0.995, 0.985) + WARM * (0.42 * dh + 0.04) * near
                            : vec3(0.44 + 0.56 * dk * kfall * kfall) * vec3(0.97, 0.98, 1.0) + WARM * (1.05 * dh + 0.10) * near;
    // glossy laminate: the softbox reflected (broad lobe that slides across the cover as it turns), the ring lamp's warm highlight, grazing sheen
    vec3 Rv = reflect(-V, nW), Hh = normalize(Lh + V);
    float sk = pow(max(dot(Rv, Lk), 0.0), 22.0) * kfall, sh2 = pow(max(dot(nW, Hh), 0.0), 28.0);
    float fres = pow(1.0 - max(dot(nW, V), 0.0), 4.0);
    vec3 spec = gloss * (vec3(0.95, 0.96, 1.0) * 0.30 * sk + (1.0 - 0.7 * uLight) * (WARM * 0.55 * sh2 * near + WARM * fres * (0.10 + 0.35 * near)));
    // rim: a thin warm edge on the side that faces the hole
    vec2 hl = ((hole3 - P) * R).xy; float fac = clamp(0.25 + 0.75 * dot(normalize(qv + 1e-4), normalize(hl + 1e-4)), 0.0, 1.0);
    float e1 = exp(min(sv, 0.0) * uPxU / 1.6);
    // dark: a warm rim toward the hole, plus a thin cool-white rim that grows on dark covers so they never sink into the black ground
    // light: no glow; a thin graphite edge keeps pale covers off the white ground. (B) hover: a warm rim all round says 'clickable'.
    vec3 rim = uLight > 0.5 ? vec3(0.80, 0.58, 0.28) * e1 * fac * (0.05 + 0.30 * near) : WARM * e1 * (fac * (0.10 + 0.55 * near) + 0.55 * uLit.z) + vec3(0.80, 0.84, 0.90) * e1 * 0.30 * uExpo.y;
    float ink = uLight > 0.5 ? exp(min(sv, 0.0) * uPxU / 1.1) * (0.22 - 0.18 * uLit.z) : 0.0;
#ifdef NO_LIGHT
    vec3 cc = col * edge * cov;
#else
    vec3 cc = (uLight > 0.5 ? min(col * lit * edge + spec, vec3(0.97)) * (1.0 - ink) + rim + WARM * 0.35 * e1 * uLit.z : shoulder(col * lit * edge + spec + rim)) * cov;
#endif
    accC += w * cc; accA += w * cov;
  }
  vec3 a3 = accA / max(wsum, vec3(1e-4)); float a = dot(a3, vec3(1.0 / 3.0));
  vec3 c = accC / max(wsum, vec3(1e-4));
  // 3) depth: far books sink into the room (dimmer, flatter); redshift and dimming near the ring
#ifndef NO_FOG
  float fog = uLit.x;
  if (uLight > 0.5) c = mix(c, vec3(luma(c)) * a, 0.25 * fog) * (1.0 - 0.15 * fog);                                                  // far books fade into the bright room
  else c = mix(c, vec3(luma(c)) * vec3(1.0, 0.94, 0.86), 0.35 * fog) * (1.0 - 0.55 * fog);
  c = observe(c, r / uHoleS.w);
#endif
  // 4) horizon: while falling, what lies over the black disc is hidden by a clean antialiased edge (1 px), the ring light wraps over the rest
  // the book is behind the sphere AND its photon ring (the ring's outer edge, 1.10 R): born, it comes out from behind the ring; falling, what the
  // squash packs onto the horizon slips under the ring, so no dark arc ever bites the ring or lies on the hair
  float edgeR = max(uHoleS.w, 1.10 * uHoleS.z);
  float mask = mix(1.0, sstep(edgeR - 0.8, edgeR + 0.8, r), max(uLens.x, uLens.y));
  a3 *= mask; a *= mask; c *= mask;
  // light wrap only on the silhouette (where coverage is partial): the ring is never seen through a solid cover
  float sh = 0.0;
#ifndef NO_RING
  float wrap = (1.0 - 0.6 * uLight) * (0.18 + 0.30 * uLens.y) * exp(-pow((r - uHoleS.z) / (0.18 * uHoleS.z), 2.0)) * (uLens.y + (1.0 - uLens.y) * 4.0 * (1.0 - a));
  vec3 ringLight = texture2D(uPhoto, ((p - uView.yz) / uView.x) / uImg).rgb;
  c += ringLight * wrap * a;
  // 5) soft shadow on what is behind (only lit skin, hair rims and the line show it)
  if (uSh.w > 0.0) {
    vec3 o = (O - uP0) * uR0, d = vec3(p - uSh.xy - uCam.xy, -uCam.z) * uR0;
    vec2 q = o.xy + d.xy * (-o.z / (abs(d.z) < 1e-5 ? 1e-5 : d.z));
    float sd = sdBox(q, uHalf.xy) * uPxU;
    sh = uSh.w * (uLight > 0.5 ? 0.62 * sstep(uSh.z, -uSh.z, sd) + 0.38 * sstep(0.25 * uSh.z, -0.6 * uSh.z, sdBox(q + uSh.xy * 0.7 / uPxU, uHalf.xy) * uPxU) : sstep(uSh.z, -uSh.z, sd));
  }
#endif
  c = waterLight(c, wSlope);
  float A = uFx.x;
  a *= A; c *= A; sh *= A * (1.0 - uLens.y) * (1.0 - uLens.x);
  // light: the shadow keeps a little of the ground's own colour (warm paper, a touch of the cover's colour), it only darkens what it falls on
  vec3 shTint = uLight > 0.5 ? texture2D(uPhoto, ((p - uView.yz) / uView.x) / uImg).rgb * mix(vec3(0.34, 0.31, 0.29), uAvg, 0.25) : vec3(0.0);
  gl_FragColor = vec4(c + (1.0 - a) * sh * shTint, a + (1.0 - a) * sh);
}`;
