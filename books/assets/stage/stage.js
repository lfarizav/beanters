/* Stage controller for /books/ scenes 1 and 2: scroll, clock, DOM state, links, words.
   Live mode only; the still layout is plain HTML and CSS and never needs this file.
   Renders only while something changes. Spec: books-v2 storyboard sections 3 to 7. */
import {
  DAY_ORDER, WORD_ORDER, JUMP, ANCHOR_P, AREAS, timeline, posesAt, project, stillP, wordQ, idleDy,
  progress, scrollForP, rawOf, meetLabelBox, ss, topCoverId
} from "./layouts.js?v=20261215b";

const stage = document.getElementById("stage") || document.querySelector("[data-stage]");
if (stage) boot(stage);

function boot(stage) {
  const $ = (sel, root = stage) => root.querySelector(sel);
  const $$ = (sel, root = stage) => Array.from(root.querySelectorAll(sel));
  const pin = $(".stage__pin"), canvas = $(".stage__canvas"), s1 = $(".s1"), s2 = $(".s2");
  if (!pin || !canvas || !s1 || !s2) return;
  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)"), mqWide = matchMedia("(min-width: 980px)");
  const mqDark = matchMedia("(prefers-color-scheme: dark)");
  const NAV = 60, WORD_MS = 2800, FIRST_MS = 1800, CHANGE_MS = 800, SHOW_STILL_MS = 2500;

  /* ---------- data ---------- */
  const data = [].concat(window.BOOKS || [], window.GHOSTS || []).filter((b) => DAY_ORDER.includes(b.id));
  const books = new Map(data.map((b) => [b.id, b]));
  const coverPath = window.COVER_PATH || "/books/assets/covers/";
  let lang = (window.Catalog && window.Catalog.lang) || document.documentElement.lang || "es";
  if (lang !== "en") lang = "es";
  const covers = DAY_ORDER.filter((id) => books.has(id)).map((id) => {
    const b = books.get(id);
    return {
      id, ratio: 7 / 9, areas: b.areas || AREAS[id],
      base: { es: coverPath + b.cover.es, en: coverPath + b.cover.en }
    };
  });
  const index = new Map(covers.map((c, i) => [c.id, i]));

  /* ---------- refs ---------- */
  const wordBox = $(".s1__word"), wordText = $("[data-word]"), slot = $(".s1__slot");
  const front = $(".s1__front"), cap = $(".s2__cap"), stillBtn = $("[data-still]"), anchor = $(".stage__anchor");
  const titleEls = [$(".s1__title")].filter(Boolean), footEl = $(".s1__foot"), arcLine = $(".s1__arc");
  const listEls = [$(".s2__title"), ...$$(".tp__name"), cap].filter(Boolean);
  const zoneEl = (n) => $('[data-zone="' + n + '"]');
  const bks = $$(".bk").map((el) => { const tp = el.closest(".tp"); return { el, id: el.getAttribute("data-book"), topic: tp ? tp.dataset.topic : "" }; });

  /* ---------- state ---------- */
  const S = {
    Pt: 0, P: 0, n: 0, nFrom: 0, nTo: 0, nT0: -1, hover: null, hoverK: new Map(), hoverG: 0,
    frozen: false, live: false, ready: false, visible: true, overFront: false, lastNow: 0, lastDraw: 0, idleOnly: false
  };
  let view = null, scene = null, mod = null, raf = 0, wordTimer = 0, torn = false, geom = { top: 0, h: 0, pinH: 0 };
  const cache = {};   /* last values written to the DOM */
  const setAttr = (el, k, v) => { const key = k + (el === stage ? "" : "?"); if (el !== stage || cache[key] !== v) { if (el === stage) cache[key] = v; if (v === "" || v == null) el.removeAttribute(k); else el.setAttribute(k, v); } };
  const style = (el, k, v) => { if (el.style[k] !== v) el.style[k] = v; };

  try { S.frozen = localStorage.getItem("bk-still") === "1"; } catch (e) { /* storage blocked */ }

  /* ---------- measurement ---------- */
  function measure() {
    const pr = pin.getBoundingClientRect();
    const wide = mqWide.matches;
    const zones = {};
    for (const n of ["hero", "ring", "topics"]) {
      const r = (zoneEl(n) || pin).getBoundingClientRect();
      zones[n] = { x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height };
    }
    view = { w: pr.width, h: pr.height, wide, d: wide ? 2000 : 1100, zones };
    geom = { top: stage.getBoundingClientRect().top + scrollY, h: stage.offsetHeight, pinH: pin.offsetHeight };
    if (anchor) {
      style(anchor, "position", "absolute");
      style(anchor, "scrollMarginTop", "0px");
      style(anchor, "top", (rawOf(ANCHOR_P) * (geom.h - geom.pinH) - NAV) + "px");
    }
    return view.w > 0 && view.h > 0 && zones.hero.w > 0 && zones.topics.w > 0;
  }
  const readP = () => progress(scrollY, geom.top, geom.h, geom.pinH, NAV);

  /* ---------- story line: changes with the word; the original lede stays for screen readers ---------- */
  const ledeEl = $(".s1__lede");
  let story = null, storyTxt = "", storyAnim = null, storyTimer = 0;
  const SR = "position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;";
  function ledeText() { return ledeEl ? ledeEl.textContent.trim() : ""; }
  function storyOf(id) {
    if (S.frozen) return ledeText();
    const b = books.get(id), t = b && b.story && b.story[lang];
    return t || ledeText();
  }
  function setupStory() {
    if (!ledeEl || story) return;
    story = document.createElement("p");
    story.className = ledeEl.className + " s1__story"; story.setAttribute("aria-hidden", "true");
    ledeEl.parentNode.insertBefore(story, ledeEl);
    ledeEl.style.cssText = SR;
    storyTxt = storyOf(currentId()); story.textContent = storyTxt;
    measureStory();
  }
  function measureStory() {
    if (!story) return;
    const probe = story.cloneNode(false);
    probe.style.cssText = "position:absolute;visibility:hidden;left:0;top:0;min-height:0;width:" + story.offsetWidth + "px";
    story.parentNode.appendChild(probe);
    let max = 0;
    const texts = [ledeText()].concat(data.map((b) => b.story && b.story[lang]).filter(Boolean));
    texts.forEach((t) => { probe.textContent = t; max = Math.max(max, probe.offsetHeight); });
    probe.remove();
    story.style.minHeight = max ? max + "px" : "";
  }
  function showStory(id, animate) {
    if (!story) return;
    const t = storyOf(id);
    if (t === storyTxt) return;
    storyTxt = t; clearTimeout(storyTimer);
    if (storyAnim) { storyAnim.cancel(); storyAnim = null; }
    if (!animate || mqReduce.matches || !story.animate) { story.textContent = t; return; }
    storyAnim = story.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "linear", fill: "forwards" });
    storyTimer = setTimeout(() => {
      if (storyAnim) storyAnim.cancel();
      story.textContent = storyTxt;
      storyAnim = story.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "cubic-bezier(.25,1,.5,1)" });
    }, 180);
  }

  /* ---------- words ---------- */
  const norm = (s) => String(s).replace(/['’]/g, "’").replace(/\s+/g, " ").trim();
  function prefixText() { const p = $("[data-copy='hero.prefix']") || $(".s1__prefix"); return p ? norm(p.textContent) : ""; }
  function wordFor(id) {
    const b = books.get(id), full = norm(b.title[lang]), pre = prefixText();
    if (pre && full.startsWith(pre)) return full.slice(pre.length).trim();
    return b.short[lang];
  }
  const currentId = () => WORD_ORDER[((Math.round(S.n) % 21) + 21) % 21];
  let shownId = null, quickAnim = null;
  /* From P .12 the word follows the cover at the top of the arc (dawn first, then the day passes): a quick swap, no clock. */
  function followWord(P) {
    if (S.nT0 >= 0) return;
    const want = P >= 0.12 ? topCoverId(P) : currentId();
    if (want === shownId) return;
    shownId = want;
    const w = wordFor(want);
    if (wordText && wordText.textContent !== w) {
      if (quickAnim) quickAnim.cancel();
      wordText.textContent = w;
      if (wordBox) {
        wordBox.classList.toggle("is-long", lang === "en" && w.length > 26);
        if (wordBox.animate && !mqReduce.matches) quickAnim = wordBox.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 140, easing: "cubic-bezier(.25,1,.5,1)" });
      }
    }
    updateFront(want);
  }
  function showWord(animate, forId) {
    const id = forId || currentId(), w = wordFor(id);
    shownId = id;
    showStory(id, animate);
    if (!wordText || wordText.textContent === w) { updateFront(forId); return; }
    if (animate && wordBox && slot && !mqReduce.matches && wordBox.animate) {
      const ghost = wordBox.cloneNode(true);
      ghost.setAttribute("aria-hidden", "true"); ghost.removeAttribute("id");
      if (getComputedStyle(slot).position === "static") slot.style.position = "relative";
      Object.assign(ghost.style, { position: "absolute", left: "0", top: "0", width: "100%", pointerEvents: "none" });
      slot.appendChild(ghost);
      const out = ghost.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-0.25em)", opacity: 0 }], { duration: 220, easing: "cubic-bezier(.25,1,.5,1)", fill: "forwards" });
      out.onfinish = out.oncancel = () => ghost.remove();
      wordBox.style.opacity = "0";
      setTimeout(() => {
        if (torn) return;
        wordText.textContent = w; wordBox.classList.toggle("is-long", lang === "en" && w.length > 26);
        const inn = wordBox.animate([{ transform: "translateY(0.25em)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 380, easing: "cubic-bezier(.25,1,.5,1)" });
        wordBox.style.opacity = "";
        inn.onfinish = () => { wordBox.style.opacity = ""; };
      }, 180);
    } else {
      wordText.textContent = w;
      if (wordBox) wordBox.classList.toggle("is-long", lang === "en" && w.length > 26);
    }
    updateFront(forId);
  }
  function updateFront(forId) {
    if (!front) return;
    const b = books.get(forId || currentId());
    front.setAttribute("href", "#" + (b.anchor || b.id));
    positionFront();
  }
  function canRunWords() {
    return S.live && S.ready && !S.frozen && !document.hidden && S.visible && S.Pt < 0.08 && !S.overFront && !mqReduce.matches;
  }
  function scheduleWord(ms) {
    clearTimeout(wordTimer);
    wordTimer = setTimeout(() => {
      if (torn) return;
      if (canRunWords() && S.nT0 < 0) { advance(); scheduleWord(WORD_MS); } else scheduleWord(canRunWords() ? 200 : 600);
    }, ms);
  }
  function advance() {
    S.nFrom = S.n; S.nTo = Math.round(S.n) + 1; S.nT0 = performance.now();
    showWord(true, WORD_ORDER[((S.nTo % 21) + 21) % 21]); kick();
  }

  /* cubic-bezier(.32,.72,0,1): the site's --ease-spring */
  function bez(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    return (x) => {
      let t = x;
      for (let i = 0; i < 6; i++) { const f = ((ax * t + bx) * t + cx) * t - x, d = (3 * ax * t + 2 * bx) * t + cx; if (Math.abs(f) < 1e-5 || !d) break; t -= f / d; }
      return ((ay * t + by) * t + cy) * t;
    };
  }
  const spring = bez(0.32, 0.72, 0, 1);

  /* ---------- frame ---------- */
  function litTopic(t) { return t.topic; }
  function frame(now) {
    raf = 0;
    if (torn || !scene || !view || !S.ready) return;
    if (S.idleOnly && now - S.lastDraw < 30) { raf = requestAnimationFrame(frame); return; }   /* idle float runs at ~30 fps */
    const dt = Math.min(100, S.lastNow ? now - S.lastNow : 16); S.lastNow = now;
    let moving = false;

    /* progress */
    const Pt = S.frozen ? stillP(S.Pt) : S.Pt;
    if (S.frozen) S.P = Pt;
    else {
      const d = Pt - S.P;
      if (Math.abs(d) < 0.0005) S.P = Pt; else { S.P += d * (1 - Math.exp(-dt / 90)); moving = true; }
    }
    /* word step */
    if (S.nT0 >= 0) {
      const u = (now - S.nT0) / CHANGE_MS;
      if (u >= 1) { S.n = S.nTo; S.nT0 = -1; } else { S.n = S.nFrom + (S.nTo - S.nFrom) * spring(u); moving = true; }
    }
    const t = timeline(S.P);
    followWord(S.P);
    const poses = posesAt(covers, view, S.P, S.n);

    /* idle float: only the covers that wait in the procession, fades out by P .10 */
    const idle = !S.frozen && t.idle && S.visible;
    if (idle) {
      for (let i = 0; i < poses.length; i++) {
        const q = Math.abs(wordQ(covers[i].id, S.n)), w = Math.min(1, q);
        if (w > 0) poses[i].y += w * idleDy(i, now, S.P);
      }
    }
    /* hover */
    let hoverBusy = false;
    const step = dt / 180;
    S.hoverG += ((S.hover ? 1 : 0) - S.hoverG) * Math.min(1, step * 2);
    if (Math.abs((S.hover ? 1 : 0) - S.hoverG) < 0.01) S.hoverG = S.hover ? 1 : 0; else hoverBusy = true;
    covers.forEach((c, i) => {
      let k = S.hoverK.get(c.id) || 0; const want = S.hover === c.id ? 1 : 0;
      if (k !== want) { k += Math.sign(want - k) * Math.min(Math.abs(want - k), step); S.hoverK.set(c.id, k); hoverBusy = true; }
      const p = poses[i];
      if (k > 0) { p.h *= 1 + 0.06 * k; p.z += 30 * k; }
      if (S.hoverG > 0 && p.o > 0) p.dim = Math.max(p.dim, 0.25 * S.hoverG * (1 - k));
    });
    if (hoverBusy) moving = true;

    scene.draw(poses);
    S.lastDraw = now;
    applyDom(t, !moving);

    S.idleOnly = !moving && idle;
    if (moving) kick();
    else if (idle && !raf) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && S.live && S.visible && !document.hidden && !torn) raf = requestAnimationFrame(frame); }

  /* text, state attributes and cover links */
  function applyDom(t, atRest) {
    setAttr(stage, "data-scene", String(t.scene));
    setAttr(stage, "data-topic", litTopic(t));
    const hov = S.hover ? "1" : "";
    setAttr(stage, "data-hover", hov);
    const o = (el, v, y) => { style(el, "opacity", String(Math.round(v * 1000) / 1000)); style(el, "transform", y ? "translateY(" + y.toFixed(1) + "px)" : ""); style(el, "pointerEvents", v < 0.5 ? "none" : ""); };
    titleEls.forEach((el) => o(el, t.title, t.titleDy));
    if (footEl) o(footEl, t.foot, 0);
    if (arcLine) { style(arcLine, "opacity", String(Math.round(t.arcLine * 1000) / 1000)); style(arcLine, "pointerEvents", "none"); }
    listEls.forEach((el) => o(el, t.list, el === cap ? 0 : t.listDy));
    if (front) style(front, "pointerEvents", t.scene === 1 && t.foot > 0.5 && S.nT0 < 0 ? "auto" : "none");
    const rest = atRest && t.tg === 0 && Math.abs(S.Pt - S.P) < 0.01;
    const lit = rest ? t.topic : "";
    if (cache.lit !== lit) {
      cache.lit = lit;
      bks.forEach((b) => { style(b.el, "pointerEvents", b.topic === lit ? "auto" : "none"); });
    }
    setCap(t.topic);
  }
  function setCap(topic) {
    if (!cap) return;
    let text = "";
    if (S.hover) {
      const b = bks.find((x) => x.id === S.hover && x.topic === (stage.getAttribute("data-topic") || x.topic)) || bks.find((x) => x.id === S.hover);
      if (b) {
        const ti = $(".bk__t", b.el), st = $(".bk__state", b.el);
        text = (ti ? ti.textContent.trim() : "") + (st && st.textContent.trim() ? " · " + st.textContent.trim() : "");
      }
    } else if (topic) {
      const l = $('.tp[data-topic="' + topic + '"] .tp__line'); text = l ? l.textContent.trim() : "";
    }
    if (cache.cap !== text) { cache.cap = text; cap.textContent = text; }
  }

  /* the .bk hit boxes: the cover rectangle (at least 44 px), computed from each topic's rest layout */
  function layoutBoxes() {
    if (!view) return;
    const s2r = s2.getBoundingClientRect(), pr = pin.getBoundingClientRect(), ox = s2r.left - pr.left, oy = s2r.top - pr.top;
    const lab = meetLabelBox(view);
    const sets = {};
    for (const tp of Object.keys(JUMP)) sets[tp] = posesAt(covers, view, JUMP[tp], 0);
    bks.forEach((b) => {
      const i = index.get(b.id), poses = sets[b.topic];
      if (i == null || !poses) return;
      const p = poses[i], r = project(p, covers[i].ratio, view), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const w = Math.max(44, r.w), h = Math.max(44, r.h);
      const el = b.el;
      style(el, "position", "absolute");
      style(el, "left", (cx - w / 2 - ox).toFixed(1) + "px"); style(el, "top", (cy - h / 2 - oy).toFixed(1) + "px");
      style(el, "width", w.toFixed(1) + "px"); style(el, "height", h.toFixed(1) + "px");
      el.style.setProperty("--ch", r.h.toFixed(1) + "px"); el.style.setProperty("--cw", r.w.toFixed(1) + "px");
      el.style.setProperty("--lab-w", lab.w + "px"); el.style.setProperty("--lab-gap", lab.gap + "px");
    });
    positionFront(); layoutLinks();
  }
  /* four hairlines from each corner book to the centre book (scene 2, "where they meet"), under the canvas */
  let links = null;
  function setupLinks() {
    if (links) return;
    links = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    links.setAttribute("class", "s2__links"); links.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 4; i++) links.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "line"));
    pin.insertBefore(links, canvas);
  }
  const CORNERS = ["afcn-comico", "aiko-comico", "aft-comico", "canonical-telco-comico"];
  function layoutLinks() {
    if (!links || !view) return;
    const poses = posesAt(covers, view, JUMP.meet, 0), ctr = index.get("atr-comico");
    if (ctr == null) return;
    links.setAttribute("viewBox", "0 0 " + view.w + " " + view.h);
    const c = project(poses[ctr], covers[ctr].ratio, view), cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    CORNERS.forEach((id, k) => {
      const i = index.get(id), ln = links.childNodes[k]; if (i == null) return;
      const r = project(poses[i], covers[i].ratio, view);
      ln.setAttribute("x1", (r.x + r.w / 2).toFixed(1)); ln.setAttribute("y1", (r.y + r.h / 2).toFixed(1));
      ln.setAttribute("x2", cx.toFixed(1)); ln.setAttribute("y2", cy.toFixed(1));
    });
  }
  function positionFront() {
    if (!front || !view) return;
    const i = index.get(WORD_ORDER[0]); if (i == null) return;
    const p = posesAt(covers, view, 0, 0)[index.get(currentId()) ?? i];
    const r = project(p, covers[index.get(currentId()) ?? i].ratio, view);
    const par = front.offsetParent, pr = pin.getBoundingClientRect(), br = par ? par.getBoundingClientRect() : pr;
    style(front, "position", "absolute");
    style(front, "left", (r.x - (br.left - pr.left)).toFixed(1) + "px"); style(front, "top", (r.y - (br.top - pr.top)).toFixed(1) + "px");
    style(front, "width", r.w.toFixed(1) + "px"); style(front, "height", r.h.toFixed(1) + "px");
  }

  /* ---------- theme, language, links ---------- */
  function themeInfo() {
    const a = document.documentElement.getAttribute("data-theme");
    const dark = a ? a === "dark" : mqDark.matches;
    const cs = getComputedStyle(document.documentElement);
    const ground = cs.getPropertyValue("--ground").trim(), ink = cs.getPropertyValue("--ink").trim();
    return { dark, ground: ground || undefined, ink: ink || undefined };
  }
  function syncImages() {
    $$(".bk__img").forEach((img) => {
      const bk = img.closest(".bk"), b = bk && books.get(bk.getAttribute("data-book"));
      if (b) img.setAttribute("src", coverPath + b.cover[lang] + "-256.webp");
    });
    $$(".s1__still").forEach((img) => {
      const q = +img.getAttribute("data-q") || 0, b = books.get(WORD_ORDER[((q % 21) + 21) % 21]);
      if (b) img.setAttribute("src", coverPath + b.cover[lang] + "-256.webp");
    });
  }
  function onLang() {
    const l = (window.Catalog && window.Catalog.lang) === "en" ? "en" : "es";
    if (l === lang) return;
    lang = l; syncImages(); showWord(false); measureStory();
    if (scene) Promise.resolve(scene.setLang(l)).then(kick);
    cache.cap = null; kick();
  }

  /* ---------- scroll targets ---------- */
  const reduceSmooth = () => (S.frozen || mqReduce.matches ? "instant" : "smooth");
  function scrollToP(P, behavior) {
    measure();
    scrollTo({ top: scrollForP(P, geom.top, geom.h, geom.pinH, NAV), behavior: behavior || "instant" });
  }

  /* ---------- events ---------- */
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); cleanups.push(() => t.removeEventListener(e, f, o)); };
  const cleanups = [];
  function onScroll() { S.Pt = readP(); setAttr(stage, "data-scene", S.Pt >= 0.31 ? "2" : "1"); kick(); }
  function goTo(id, el) {
    const b = books.get(id); if (!b) return;
    if (window.Catalog && window.Catalog.openBook && window.Catalog.openBook(id, el)) return;
    if (window.Catalog && window.Catalog.goTo) window.Catalog.goTo(b.anchor || b.id);
  }
  function bind() {
    on(window, "scroll", onScroll, { passive: true });
    on(window, "resize", () => { measure(); layoutBoxes(); onScroll(); if (view && innerHeight < 640) toStill("small"); if (scene && view) scene.setView(view); kick(); });
    on(document, "visibilitychange", () => { if (!document.hidden) { kick(); scheduleWord(WORD_MS); } });
    on(document, "catalog:lang", onLang);
    on(front || document, "click", (e) => { if (!front) return; e.preventDefault(); goTo(currentId(), front); });
    if (front) { on(front, "pointerenter", () => { S.overFront = true; }); on(front, "pointerleave", () => { S.overFront = false; }); }
    const setHover = (id) => { if (S.hover !== id) { S.hover = id; kick(); } };
    on(s2, "click", (e) => {
      const a = e.target.closest(".bk"); if (a) { e.preventDefault(); goTo(a.getAttribute("data-book"), a); return; }
      const t = e.target.closest("[data-topic-go]"); if (t) { e.preventDefault(); scrollToP(JUMP[t.getAttribute("data-topic-go")], reduceSmooth()); }
    });
    on(s2, "pointerover", (e) => { const a = e.target.closest(".bk"); if (a && getComputedStyle(a).pointerEvents !== "none") setHover(a.getAttribute("data-book")); });
    on(s2, "pointerout", (e) => { const a = e.target.closest(".bk"); if (a && !(e.relatedTarget && a.contains(e.relatedTarget))) setHover(null); });
    on(stage, "focusin", (e) => {
      const el = e.target;
      const bk = el.closest && el.closest(".bk");
      let target = null;
      if (el.closest && el.closest(".s1")) { if (S.Pt >= 0.31) target = 0; }
      else if (el.closest && el.closest(".s2")) {
        const tp = el.closest(".tp"), t = tp && tp.dataset.topic;
        if (t && (stage.getAttribute("data-topic") !== t || S.Pt < 0.34)) target = JUMP[t];
      }
      if (target != null) scrollToP(target, "instant");
      if (bk) setHover(bk.getAttribute("data-book"));
    });
    on(stage, "focusout", (e) => { if (e.target.closest && e.target.closest(".bk")) setHover(null); });
    if (stillBtn) on(stillBtn, "click", () => setFrozen(!S.frozen));
    on(mqReduce, "change", () => { if (mqReduce.matches) toStill("reduce"); });
    on(mqWide, "change", () => { measure(); layoutBoxes(); if (scene) scene.setView(view); kick(); });
    on(mqDark, "change", themeChanged);
    const mo = new MutationObserver(themeChanged); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    cleanups.push(() => mo.disconnect());
    const io = new IntersectionObserver((en) => { S.visible = en[0].isIntersecting; if (S.visible) kick(); });
    io.observe(stage); cleanups.push(() => io.disconnect());
    const ro = new ResizeObserver(() => { if (!view) return; measure(); measureStory(); layoutBoxes(); if (scene) scene.setView(view); onScroll(); });
    ro.observe(pin); ro.observe(stage); cleanups.push(() => ro.disconnect());
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!torn) { measure(); layoutBoxes(); kick(); } });
  }
  function themeChanged() { if (scene) { scene.setTheme(themeInfo()); kick(); } }
  function setFrozen(v) {
    S.frozen = v;
    try { localStorage.setItem("bk-still", v ? "1" : "0"); } catch (e) { /* storage blocked */ }
    if (stillBtn) stillBtn.setAttribute("aria-pressed", String(v));
    setAttr(stage, "data-frozen", v ? "1" : "");
    if (v) { S.P = stillP(S.Pt); S.hoverG = 0; S.hover = null; }
    showStory(currentId(), false);
    kick();
  }

  /* ---------- live / still switch ---------- */
  function toStill(reason) {
    if (torn) return;
    torn = true;
    const wasLive = stage.getAttribute("data-mode") === "live";
    const keep = !wasLive ? null : S.Pt >= 0.31 ? $('.tp[data-topic="' + (stage.getAttribute("data-topic") || "cloud") + '"]') : s1;
    clearTimeout(slowTimer); clearTimeout(wordTimer); if (raf) cancelAnimationFrame(raf);
    cleanups.forEach((f) => f()); cleanups.length = 0;
    if (scene) { try { scene.dispose(); } catch (e) { /* ignore */ } }
    stage.setAttribute("data-mode", "still");
    ["data-scene", "data-topic", "data-ready", "data-hover", "data-frozen"].forEach((a) => stage.removeAttribute(a));
    [...titleEls, footEl, arcLine, front, ...listEls, ...bks.map((b) => b.el), anchor].forEach((el) => { if (el) el.removeAttribute("style"); });
    if (wordBox) wordBox.style.opacity = "";
    clearTimeout(storyTimer); if (story) { story.remove(); story = null; }
    if (links) { links.remove(); links = null; }
    if (ledeEl) ledeEl.removeAttribute("style");
    S.live = false;
    if (keep && keep.scrollIntoView) keep.scrollIntoView({ block: "start", behavior: "instant" });
    stage.dispatchEvent(new CustomEvent("stage:still", { detail: { reason } }));
  }

  /* Slow connection: after SHOW_STILL_MS without the library and the covers the page shows the still layout at once.
     When everything is ready it goes live, but only if the visitor is still near the top, so nothing jumps.
     Only a real error is final. */
  let waiting = false, slowTimer = 0;
  const canGoLive = () => !mqReduce.matches && innerHeight >= 640 && !document.hidden;
  async function goLive() {
    if (mqReduce.matches || innerHeight < 640 || stage.getAttribute("data-mode") !== "live") { return; }
    syncImages(); showWord(false);
    slowTimer = setTimeout(() => {
      if (torn || S.ready) return;
      waiting = true; stage.setAttribute("data-mode", "still");
    }, SHOW_STILL_MS);
    try {
      mod = await import("./scene.js");
      if (torn) return;
      measure();
      scene = mod.createScene({ canvas, covers, view, lang, theme: themeInfo(), onUpdate: kick, onLost: () => toStill("context-lost") });
      const ratios = await scene.ready;
      if (torn) return;
      clearTimeout(slowTimer);
      if (waiting) {
        if (scrollY > 0.3 * innerHeight || !canGoLive()) { giveUp("late"); return; }
        stage.setAttribute("data-mode", "live");
        waiting = false;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (torn) return;
      }
      S.live = true;
      if (!measure()) throw new Error("zones empty");
      bind();
      covers.forEach((c) => { if (ratios[c.id]) c.ratio = ratios[c.id]; });
      measure(); setupStory(); setupLinks(); layoutBoxes(); S.Pt = readP(); S.P = S.frozen ? stillP(S.Pt) : S.Pt;
      scene.setView(view);
      if (stillBtn) stillBtn.setAttribute("aria-pressed", String(S.frozen));
      setAttr(stage, "data-frozen", S.frozen ? "1" : "");
      S.ready = true; S.lastNow = 0; frame(performance.now());
      setAttr(stage, "data-ready", "1");
      scheduleWord(FIRST_MS);
    } catch (err) {
      console.warn("[stage] live mode failed, using still:", err && err.message);
      clearTimeout(slowTimer); toStill("load-failed");
    }
  }
  /* ready too late: stay in the still layout, free the GPU, no jump */
  function giveUp(reason) {
    torn = true; clearTimeout(slowTimer);
    if (scene) { try { scene.dispose(); } catch (e) { /* ignore */ } scene = null; }
    S.live = false;
    stage.dispatchEvent(new CustomEvent("stage:still", { detail: { reason } }));
  }

  window.__stage = {
    state: S, covers, frames: () => (scene ? scene.frames() : 0), scene: () => scene, view: () => view,
    info: () => (scene ? scene.info() : null), scrollToP, geom: () => geom, layoutBoxes, setFrozen
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", goLive, { once: true }); else goLive();
}
