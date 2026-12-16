// ?perf=1 self-check: GPU time per pass (EXT_disjoint_timer_query_webgl2 when the driver has it, else none), rAF frame intervals,
// JS time per frame, and switches that turn each cost off so its share can be read in the browser that matters (the director reads it in
// Luis's Chrome). "Sweep" measures every switch alone for SWEEP_N frames and prints a table: cost of X = all on - X off.
// The scene is held at one moment during a sweep (every row measures the same frame). Nothing here runs without ?perf=1.

export const SWITCHES = [
  ['photo', 'photo pass (off = clear only)'],
  ['holes', 'hole light quads (shimmer, dust, imprint)'],
  ['books', 'books'],
  ['water', 'water A (pointer ripple, height field)'],
  ['blur', 'motion blur samples (off = 1)'],
  ['light', 'book lighting terms (key, ring lamp, gloss, sheen, rim)'],
  ['fog', 'depth fog + DOF + redshift'],
  ['ring', 'ring light wrap + contact shadow'],
  ['dom', 'DOM over the canvas (nav, headline, labels)'],
];
const SWEEP_N = 90;

export class Perf {
  constructor(gl, onChange) {
    this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.on = Object.fromEntries(SWITCHES.map(([k]) => [k, true]));
    this.onChange = onChange; this.pool = []; this.pending = []; this.cur = null; this.acc = {}; this.frames = []; this.js = [];
    this.sweep = null; this.result = null; this.scale = 1;
    this.el = null;
  }
  // GPU timing of one pass (nested passes are not allowed by the extension: call begin/end in sequence)
  begin(pass) {
    if (!this.ext) return; const g = this.gl, q = this.pool.pop() || g.createQuery();
    g.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.cur = { q, pass };
  }
  end() { if (!this.cur) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push(this.cur); this.cur = null; }
  poll() {
    if (!this.ext) return; const g = this.gl, disjoint = g.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const e = this.pending[0];
      if (!g.getQueryParameter(e.q, g.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) { const ms = g.getQueryParameter(e.q, g.QUERY_RESULT) / 1e6, a = this.acc[e.pass] || (this.acc[e.pass] = []); a.push(ms); if (a.length > 120) a.shift(); }
      this.pool.push(e.q);
    }
  }
  tick(dtMs, jsMs) {
    this.frames.push(dtMs); if (this.frames.length > 240) this.frames.shift(); this.js.push(jsMs); if (this.js.length > 240) this.js.shift();
    this.poll();
    if (this.sweep) this.stepSweep();
    if (this.el && (this.n = (this.n || 0) + 1) % 15 === 0) this.draw();
  }
  gpu() { const o = {}; let tot = 0; for (const k in this.acc) { const a = this.acc[k]; if (!a.length) continue; const m = med(a); o[k] = m; tot += m; } o.total = tot; return o; }
  stats() {
    const f = this.frames.slice(-120), fps = f.length ? 1000 / med(f) : 0;
    return { fps, p95ms: pct(f, 0.95), slow25: f.filter((d) => d > 25).length + '/' + f.length, jsMs: med(this.js.slice(-120)), gpu: this.gpu(), timer: !!this.ext, scale: this.scale };
  }
  set(k, v) { this.on[k] = v; this.acc = {}; this.onChange(); }
  // sweep: all on, then each switch off alone (photo, holes, books, water, blur, light, fog, ring), SWEEP_N frames each after 20 frames to settle
  startSweep() { const list = [null, ...SWITCHES.map(([k]) => k), '*']; this.sweep = { list, i: 0, n: 0, rows: [] }; this.applySweep(); }
  applySweep() { const s = this.sweep, off = s.list[s.i]; for (const [k] of SWITCHES) this.on[k] = off !== '*' && k !== off; this.acc = {}; this.frames = []; s.n = 0; this.onChange(); }
  stepSweep() {
    const s = this.sweep; s.n++;
    if (s.n === 20) { this.acc = {}; this.frames = []; }
    if (s.n < 20 + SWEEP_N) return;
    const st = this.stats(); s.rows.push({ off: s.list[s.i] === '*' ? '(all off)' : s.list[s.i] || '(all on)', gpuMs: st.gpu.total, fps: st.fps, p95ms: st.p95ms, passes: st.gpu });
    if (++s.i < s.list.length) { this.applySweep(); return; }
    const base = s.rows[0].gpuMs; s.rows.forEach((r) => { r.costMs = base - r.gpuMs; });
    this.result = s.rows; this.sweep = null; for (const [k] of SWITCHES) this.on[k] = true; this.acc = {}; this.onChange(); this.draw();
  }
  // panel (DOM, top left, above everything)
  mount() {
    const d = this.el = document.createElement('div'); d.id = 'perf';
    d.style.cssText = 'position:fixed;z-index:99;left:10px;bottom:10px;max-width:460px;padding:10px 12px;background:rgba(0,0,0,.82);color:#eee;font:12px/1.45 ui-monospace,monospace;border:1px solid #444;border-radius:8px';
    d.innerHTML = '<div id="pf-g" style="color:#9ab"></div><div id="pf-s"></div><div id="pf-t"></div>' + SWITCHES.map(([k, l]) => `<label style="display:block"><input type="checkbox" data-k="${k}" checked> ${l}</label>`).join('') +
      '<label>render scale <select id="pf-sc"><option>1</option><option>0.85</option><option>0.7</option><option>0.5</option></select></label> <button id="pf-go">Sweep</button><pre id="pf-r" style="margin:6px 0 0;white-space:pre-wrap"></pre>';
    document.body.appendChild(d);
    d.querySelectorAll('input[data-k]').forEach((i) => i.addEventListener('change', () => this.set(i.dataset.k, i.checked)));
    d.querySelector('#pf-go').addEventListener('click', () => this.startSweep());
    d.querySelector('#pf-sc').addEventListener('change', (e) => { this.scale = parseFloat(e.target.value); this.acc = {}; this.onChange(true); });
  }
  draw() {
    if (!this.el) return; const s = this.stats(), g = s.gpu;
    this.el.querySelector('#pf-g').textContent = this.info || '';
    this.el.querySelector('#pf-s').textContent = `fps ${s.fps.toFixed(1)}  p95 ${s.p95ms.toFixed(1)} ms  >25ms ${s.slow25}  js ${s.jsMs.toFixed(2)} ms  scale ${s.scale}` + (s.timer ? '' : '  (no GPU timer on this driver)');
    this.el.querySelector('#pf-t').textContent = s.timer ? 'GPU ms: ' + Object.entries(g).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  ') : '';
    this.el.querySelectorAll('input[data-k]').forEach((i) => { i.checked = this.on[i.dataset.k]; });
    const r = this.el.querySelector('#pf-r');
    if (this.sweep) r.textContent = `sweep ${this.sweep.i + 1}/${this.sweep.list.length} (${this.sweep.list[this.sweep.i] || 'all on'} off)...`;
    else if (this.result) r.textContent = 'cost of each part (GPU ms = all on minus that part off):\n' + this.result.map((x) => `${x.off.padEnd(9)} gpu ${x.gpuMs.toFixed(2).padStart(6)}  cost ${x.costMs.toFixed(2).padStart(6)}  fps ${x.fps.toFixed(0)}`).join('\n');
  }
  dispose() { const g = this.gl; for (const q of this.pool) g.deleteQuery(q); for (const e of this.pending) g.deleteQuery(e.q); this.pool = []; this.pending = []; if (this.el) this.el.remove(); }
}
function med(a) { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; }
function pct(a, p) { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; }
