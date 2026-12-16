/* The covers on one canvas. Draws the poses it is told and knows nothing about scroll.
   createScene({canvas, covers, view, lang, theme, onUpdate, onLost})
     -> { ready, draw(poses), setView(v), setLang(l), setTheme(t), ratio(id), frames(), info(), dispose() }
   covers: [{id, ratio, base:{es,en}}]  base = URL without "-256.webp" / "-800.webp" (so "/books/assets/covers/cka-comico-es").
   ready resolves to {id: ratio} read from the decoded 256 px images (the layouts must use these).
   Needs the import map in the page ("three" -> three@0.186.1). One mesh per cover, one small shader:
   cover, 1 px rim, soft shadow plane and dim toward the ground, all in the same quad. */
import * as THREE from "three";

const PAD = 0.14;                       /* quad margin around the cover, in cover heights (holds the shadow) */
const RADIUS = 0.012;                   /* corner radius, 1.2% of the cover height */
const THEMES = {
  light: { ground: "#f3f5f8", ink: "#0d1b2a", rim: 0.10, shadow: 0.16 },
  dark: { ground: "#0a1420", ink: "#eaf0f6", rim: 0.22, shadow: 0.45 }
};

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = `
uniform sampler2D map;
uniform float uRatio, uDim, uO, uRim, uShadow, uDpr;
uniform vec3 uGround, uInk;
varying vec2 vUv;

float sdRound(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uRatio + 2.0 * ${PAD.toFixed(3)}, 1.0 + 2.0 * ${PAD.toFixed(3)});
  vec2 half_ = vec2(uRatio * 0.5, 0.5);
  float sd = sdRound(p, half_, ${RADIUS.toFixed(4)});
  float px = max(length(vec2(dFdx(p.y), dFdy(p.y))), 1e-5);          /* one device pixel, in cover heights */
  float aCover = clamp(0.5 - sd / px, 0.0, 1.0);
  vec3 tex = texture2D(map, clamp(p / vec2(uRatio, 1.0) + 0.5, 0.0, 1.0)).rgb;
  float rimMask = clamp(1.0 - (-sd) / (px * uDpr), 0.0, 1.0) * step(sd, 0.0);
  vec3 col = mix(tex, uInk, uRim * rimMask);
  float dim = clamp(uDim + (gl_FrontFacing ? 0.0 : 0.15), 0.0, 1.0);
  col = mix(col, uGround, dim);
  float sh = uShadow * (1.0 - smoothstep(-0.02, 0.08, sdRound(p - vec2(0.0, -0.04), half_, ${RADIUS.toFixed(4)})));
  float a = aCover + (1.0 - aCover) * sh;
  vec3 rgb = col * aCover / max(a, 1e-4);                              /* shadow is black: only the cover adds colour */
  gl_FragColor = vec4(rgb, a * uO);
  #include <colorspace_fragment>
}`;

function loadImage(url) {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  return img.decode().then(() => img);
}

export function createScene(opts) {
  const { canvas, covers, onUpdate, onLost } = opts;
  let view = opts.view, lang = opts.lang || "es", theme = null, disposed = false;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" });
  } catch (e) { return { ready: Promise.reject(e), draw() {}, setView() {}, setLang() {}, setTheme() {}, ratio: () => 0, frames: () => 0, info: () => ({}), dispose() {} }; }
  renderer.setClearColor(0x000000, 0);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 10, 4000);
  const geo = new THREE.PlaneGeometry(1, 1);
  const group = new THREE.Group(); scene.add(group);
  let dpr = 1, frames = 0, last = null;

  const onCtxLost = (e) => { e.preventDefault(); if (onLost) onLost(); };
  canvas.addEventListener("webglcontextlost", onCtxLost);

  const items = covers.map((c) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      uniforms: {
        map: { value: null }, uRatio: { value: c.ratio || 7 / 9 }, uDim: { value: 0 }, uO: { value: 1 }, uRim: { value: 0.1 },
        uShadow: { value: 0.16 }, uDpr: { value: 1 }, uGround: { value: new THREE.Color() }, uInk: { value: new THREE.Color() }
      }
    });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false;
    group.add(mesh);
    return { id: c.id, base: c.base, ratio: c.ratio || 7 / 9, mat, mesh, tex: null, texBig: null, bigLoading: false, big: false, gen: 0 };
  });
  const byId = new Map(items.map((it) => [it.id, it]));

  function makeTexture(img) {
    const t = new THREE.Texture(img);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = maxAniso; t.needsUpdate = true;
    return t;
  }
  function setMap(it, tex, isBig) {
    const old = isBig ? it.texBig : it.tex;
    if (isBig) it.texBig = tex; else it.tex = tex;
    it.mat.uniforms.map.value = it.texBig || it.tex;
    if (old && old !== tex) old.dispose();
  }

  /* 256 first for all covers; read each ratio from the decoded image. */
  function loadSmall(l) {
    return Promise.all(items.map((it) => loadImage(it.base[l] + "-256.webp").then((img) => {
      if (disposed || l !== lang) return;
      it.ratio = img.naturalWidth / img.naturalHeight; it.mat.uniforms.uRatio.value = it.ratio;
      const old = it.texBig; it.texBig = null; it.big = false; it.bigLoading = false; it.gen++;
      if (old) old.dispose();
      setMap(it, makeTexture(img), false);
    }))).then(() => { if (!disposed && onUpdate) onUpdate(); });
  }
  const ready = loadSmall(lang).then(() => Object.fromEntries(items.map((it) => [it.id, it.ratio])));

  /* 800 only for covers drawn wider than the 256 file, nearest to the viewer first, two at a time. */
  const queue = []; let active = 0;
  function pump() {
    while (!disposed && active < 2 && queue.length) {
      const it = queue.shift(), gen = it.gen, l = lang; active++;
      loadImage(it.base[l] + "-800.webp").then((img) => {
        if (disposed || gen !== it.gen || l !== lang) return;
        it.big = true; setMap(it, makeTexture(img), true);
        if (onUpdate) onUpdate();
      }).catch(() => {}).finally(() => { active--; it.bigLoading = false; pump(); });
    }
  }
  function wantBig(poses) {
    const need = [];
    items.forEach((it, i) => {
      const p = poses[i]; if (!p || it.big || it.bigLoading || !it.tex || p.o < 0.05) return;
      const s = view.d / (view.d - p.z), wpx = p.h * it.ratio * s * dpr;
      if (wpx > 256) need.push({ it, z: p.z });
    });
    if (!need.length) return;
    need.sort((a, b) => b.z - a.z);
    need.forEach((n) => { n.it.bigLoading = true; queue.push(n.it); });
    pump();
  }

  function setTheme(t) {
    const k = typeof t === "string" ? { dark: t === "dark" } : t || {};
    const base = k.dark ? THEMES.dark : THEMES.light;
    theme = { dark: !!k.dark, ground: k.ground || base.ground, ink: k.ink || base.ink, rim: base.rim, shadow: base.shadow };
    items.forEach((it) => {
      const u = it.mat.uniforms;
      u.uGround.value.set(theme.ground); u.uInk.value.set(theme.ink); u.uRim.value = theme.rim; u.uShadow.value = theme.shadow;
    });
    if (last) render();
  }

  function setView(v) {
    view = v;
    dpr = Math.min(window.devicePixelRatio || 1, v.wide ? 1.75 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(v.w, v.h, false);
    camera.fov = (2 * Math.atan(v.h / (2 * v.d)) * 180) / Math.PI;
    camera.aspect = v.w / v.h; camera.near = Math.max(10, v.d * 0.1); camera.far = v.d + 1500;
    camera.position.set(0, 0, v.d); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
    items.forEach((it) => { it.mat.uniforms.uDpr.value = dpr; });
    if (last) render();
  }

  function apply(poses) {
    items.forEach((it, i) => {
      const p = poses[i], m = it.mesh;
      if (!p || p.o < 0.003) { m.visible = false; return; }
      m.visible = true;
      m.position.set(p.x, p.y, p.z); m.rotation.set(p.rx, p.ry, p.rz);
      m.scale.set(p.h * (it.ratio + 2 * PAD), p.h * (1 + 2 * PAD), 1);
      it.mat.uniforms.uDim.value = p.dim; it.mat.uniforms.uO.value = p.o;
    });
  }
  function render() {
    if (disposed) return;
    apply(last); renderer.render(scene, camera); frames++;
  }
  function draw(poses) { last = poses; render(); wantBig(poses); }

  setTheme(opts.theme || "light");
  setView(view);

  return {
    ready, draw, setView, setTheme,
    setLang(l) {
      if (l === lang) return Promise.resolve();
      lang = l; queue.length = 0;
      items.forEach((it) => { it.bigLoading = false; });
      return loadSmall(l).then(() => { if (last) { render(); wantBig(last); } });
    },
    ratio: (id) => (byId.get(id) || {}).ratio || 0,
    frames: () => frames,
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, dpr }),
    dispose() {
      if (disposed) return; disposed = true;
      canvas.removeEventListener("webglcontextlost", onCtxLost);
      items.forEach((it) => { it.mat.dispose(); if (it.tex) it.tex.dispose(); if (it.texBig) it.texBig.dispose(); });
      geo.dispose(); renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* already gone */ }
    }
  };
}
