/* Beanters shared shell: theme toggle, ES/EN language, mobile menu, nav scroll edge.
   Storage keys match /books/ (bk-theme, bk-lang) so choices carry across the site.
   Translations: the page's HTML is the Spanish source. Elements carry data-i18n="key"
   (innerHTML) and/or data-i18n-attr="attr:key;attr:key". English strings come from
   window.SITE_I18N.en, defined by the page before this script loads.
   English also has real URLs: /en/... pages are built from the same strings by
   scripts/build-en.py, and the ES/EN buttons follow the hreflang alternates. */
(function () {
  "use strict";

  var root = document.documentElement;
  var DICT = (window.SITE_I18N && window.SITE_I18N.en) || {};
  var UI = {
    es: { themeToDark: "Cambiar a tema oscuro", themeToLight: "Cambiar a tema claro", menuOpen: "Abrir menú", menuClose: "Cerrar menú" },
    en: { themeToDark: "Switch to dark theme", themeToLight: "Switch to light theme", menuOpen: "Open menu", menuClose: "Close menu" }
  };

  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lang() { return root.getAttribute("lang") === "en" ? "en" : "es"; }
  /* The URL decides the language; keep the stored value in step with the page (embedded figures read it). */
  store("bk-lang", lang());

  /* Remember the Spanish source once, so switching back needs no second dictionary. */
  var nodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n]"));
  var attrNodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n-attr]"));
  nodes.forEach(function (el) { el._es = el.innerHTML; });
  attrNodes.forEach(function (el) {
    el._esAttr = {};
    el.getAttribute("data-i18n-attr").split(";").forEach(function (pair) {
      var a = pair.split(":")[0].trim();
      if (a) el._esAttr[a] = el.getAttribute(a);
    });
  });
  var esTitle = document.title;

  function applyLang(l) {
    root.setAttribute("lang", l); /* drives hyphenation and the data-only blocks */
    nodes.forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      el.innerHTML = l === "en" && DICT[k] != null ? DICT[k] : el._es;
    });
    attrNodes.forEach(function (el) {
      el.getAttribute("data-i18n-attr").split(";").forEach(function (pair) {
        var p = pair.split(":"), a = (p[0] || "").trim(), k = (p[1] || "").trim();
        if (!a || !k) return;
        var v = l === "en" && DICT[k] != null ? DICT[k] : el._esAttr[a];
        if (v != null) el.setAttribute(a, v);
      });
    });
    document.title = l === "en" && DICT._title ? DICT._title : esTitle;
    document.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-lang") === l));
    });
    syncThemeLabel();
    syncMenuLabel();
  }

  function isDark() {
    var a = root.getAttribute("data-theme");
    if (a === "dark") return true;
    if (a === "light") return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function syncThemeLabel() {
    var b = document.getElementById("theme-toggle");
    if (b) b.setAttribute("aria-label", UI[lang()][isDark() ? "themeToLight" : "themeToDark"]);
  }

  var nav = document.getElementById("nav");
  var menuBtn = document.querySelector(".nav__menu");
  function setMenu(open) {
    if (!nav || !menuBtn) return;
    nav.classList.toggle("is-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    syncMenuLabel();
  }
  function syncMenuLabel() {
    if (menuBtn) menuBtn.setAttribute("aria-label", UI[lang()][nav && nav.classList.contains("is-open") ? "menuClose" : "menuOpen"]);
  }

  document.addEventListener("click", function (e) {
    var l = e.target.closest("[data-set-lang]");
    if (l) {
      var v = l.getAttribute("data-set-lang");
      store("bk-lang", v);
      /* Pages with a real URL per language (/ and /en/) navigate; others translate in place. */
      var alt = document.querySelector('link[rel="alternate"][hreflang="' + v + '"]');
      if (alt && v !== lang()) {
        var u = new URL(alt.href, location.href);
        if (u.pathname !== location.pathname) { location.assign(u.pathname + u.search + location.hash); return; }
      }
      applyLang(v);
      return;
    }
    if (e.target.closest("#theme-toggle")) {
      var next = isDark() ? "light" : "dark";
      root.setAttribute("data-theme", next);
      store("bk-theme", next);
      syncThemeLabel();
      return;
    }
    if (menuBtn && e.target.closest(".nav__menu")) { setMenu(!nav.classList.contains("is-open")); return; }
    if (nav && nav.classList.contains("is-open") && (e.target.closest(".nav__links a") || !e.target.closest("#nav"))) setMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && nav && nav.classList.contains("is-open")) { setMenu(false); menuBtn.focus(); }
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncThemeLabel);

  if (nav) {
    var onScroll = function () { nav.classList.toggle("scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  applyLang(lang());
})();

/* Email links on computers: many have no mail app set up, so a mailto link does nothing.
   A click opens a small window: Gmail, copy the address, or the mail app.
   Phones keep the plain mailto link, and so does the page without JavaScript. */
(function () {
  "use strict";
  if (!window.HTMLDialogElement || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  var L = {
    es: { title: "Escríbanos por correo", gmail: "Abrir en Gmail", copy: "Copiar la dirección", copied: "Dirección copiada", app: "Abrir mi aplicación de correo", close: "Cerrar" },
    en: { title: "Write to us by email", gmail: "Open in Gmail", copy: "Copy the address", copied: "Address copied", app: "Open my mail app", close: "Close" }
  };
  var n = null;

  function t() { return L[document.documentElement.lang === "en" ? "en" : "es"]; }
  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  function selectAddress() {
    var r = document.createRange(), s = window.getSelection();
    r.selectNodeContents(n.addr); s.removeAllRanges(); s.addRange(r);
  }

  function build() {
    n = { box: el("dialog", "mail"), title: el("h2", "mail__title"), addr: el("p", "mail__addr"), gmail: el("a", "btn btn--primary"),
          copy: el("button", "btn btn--quiet"), app: el("a", "btn btn--quiet"), status: el("p", "mail__status"), close: el("button", "mail__close") };
    n.title.id = "mail-title";
    n.box.setAttribute("aria-labelledby", "mail-title");
    n.gmail.target = "_blank"; n.gmail.rel = "noopener";
    n.copy.type = n.close.type = "button";
    n.app.setAttribute("data-mail-direct", "");
    n.status.setAttribute("role", "status");
    ["title", "addr", "gmail", "copy", "app", "status", "close"].forEach(function (k) { n.box.appendChild(n[k]); });
    document.body.appendChild(n.box);
    n.close.addEventListener("click", function () { n.box.close(); });
    n.box.addEventListener("click", function (e) { if (e.target === n.box) n.box.close(); });
    n.copy.addEventListener("click", function () {
      if (!navigator.clipboard) { selectAddress(); return; }
      navigator.clipboard.writeText(n.addr.textContent).then(function () { n.status.textContent = t().copied; }, selectAddress);
    });
  }

  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="mailto:"]');
    if (!a || a.hasAttribute("data-mail-direct") || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (!n) build();
    var l = t(), u = new URL(a.href), q = u.searchParams, to = decodeURIComponent(u.pathname);
    ["title", "gmail", "copy", "app", "close"].forEach(function (k) { n[k].textContent = l[k]; });
    n.addr.textContent = to;
    n.status.textContent = "";
    n.app.href = a.href;
    n.gmail.href = "https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(to) +
      "&su=" + encodeURIComponent(q.get("subject") || "") + "&body=" + encodeURIComponent(q.get("body") || "");
    n.box.showModal();
  });
})();
