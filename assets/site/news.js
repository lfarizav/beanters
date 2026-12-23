/* News page (/news/ and /en/news/): renders /news/data.json, which scripts/build-news.py
   builds from news/data/*.yaml. New items are a data edit, never an HTML edit.
   Sections: dated news with category filters and search, one labs card per book,
   and "coming soon" books. Filter and search live in the URL (?cat=...&q=...).
   Every value from the data is written with textContent; links must be https. */
(function () {
  "use strict";

  var L = document.documentElement.getAttribute("lang") === "en" ? "en" : "es";
  var T = {
    es: {
      all: "Todas", verified: "Verificado el", checked: "Revisamos cada fuente el ", source: "Fuente", more: "Puntos clave",
      count: function (n, t) { return n === t ? t + (t === 1 ? " novedad" : " novedades") : n + " de " + t + " novedades"; },
      labs: function (n) { return n + (n === 1 ? " laboratorio" : " laboratorios"); },
      updated: "Repositorio actualizado el", repo: "Laboratorios en GitHub", amazon: "Ver en Amazon",
      bookPage: "Página del libro", badgeNew: "Nuevo", badgeAmazon: "En Amazon", explorer: "Explorador interactivo",
      soonCta: "Anuncio de la CNCF", error: "No se pudieron cargar las novedades. Intente de nuevo en unos minutos.",
      empty: "Todavía no hay elementos en esta sección.", newTab: "(se abre en otra pestaña)",
      series: { "lo-que-pasa-es-que": "Serie «Lo que pasa es que…»" },
      labels: { VERIFIED: "Fuente revisada", "VENDOR CLAIM": "Dato del proveedor", SPECULATIVE: "Por confirmar" }
    },
    en: {
      all: "All", verified: "Verified on", checked: "We checked every source on ", source: "Source", more: "Key points",
      count: function (n, t) { return n === t ? t + (t === 1 ? " item" : " items") : n + " of " + t + " items"; },
      labs: function (n) { return n + (n === 1 ? " lab" : " labs"); },
      updated: "Repository updated on", repo: "Labs on GitHub", amazon: "See on Amazon",
      bookPage: "Book page", badgeNew: "New", badgeAmazon: "On Amazon", explorer: "Interactive explorer",
      soonCta: "CNCF announcement", error: "The news could not be loaded. Please try again in a few minutes.",
      empty: "There is nothing in this section yet.", newTab: "(opens in a new tab)",
      series: { "lo-que-pasa-es-que": "“Here’s What’s Actually Going On…” series" },
      labels: { VERIFIED: "Source checked", "VENDOR CLAIM": "Vendor claim", SPECULATIVE: "To be confirmed" }
    }
  }[L];

  /* Known categories, in filter order. Any other category in the data gets its own button. */
  var CATS = [
    { id: "kubernetes", es: "Kubernetes", en: "Kubernetes", alias: ["k8s"] },
    { id: "certificaciones", es: "Certificaciones", en: "Certifications", alias: ["certifications", "certificacion", "certification"] },
    { id: "proyectos-cncf", es: "Proyectos CNCF", en: "CNCF projects", alias: ["cncf", "cncf-projects"] },
    { id: "mis-proyectos", es: "Mis proyectos", en: "My projects", alias: ["my-projects", "proyectos"] }
  ];

  function slug(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }
  function fold(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function pick(v) { return v && typeof v === "object" ? (v[L] || "") : (v || ""); }
  function safe(u) { return typeof u === "string" && /^https:\/\//.test(u) ? u : null; }
  function catOf(raw) {
    var label = pick(raw), s = slug(label);
    for (var i = 0; i < CATS.length; i++) {
      if (CATS[i].id === s || CATS[i].alias.indexOf(s) >= 0) return CATS[i];
    }
    return { id: s || "otros", es: label || "Otros", en: label || "Other", extra: true };
  }
  var DF = new Intl.DateTimeFormat(L === "en" ? "en-US" : "es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  function day(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
    return m ? { iso: m[0], text: DF.format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))) } : null;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function timeEl(v, cls) {
    var d = day(v);
    if (!d) return el("span", cls, String(v || ""));
    var t = el("time", cls, d.text);
    t.setAttribute("datetime", d.iso);
    return t;
  }
  function extLink(href, text, cls) {
    var a = el("a", cls, text);
    a.href = href; a.target = "_blank"; a.rel = "noopener";
    a.appendChild(el("span", "sr-only", " " + T.newTab));
    return a;
  }
  function pill(text, mod) { return el("li", "pill" + (mod ? " " + mod : ""), text); }

  /* ---------- News feed ---------- */
  var feed = document.getElementById("nw-feed");
  var filters = document.getElementById("nw-filters");
  var q = document.getElementById("nw-q");
  var count = document.getElementById("nw-count");
  var empty = document.getElementById("nw-empty");
  var news = [], state = { cat: "", q: "" };
  var oneCheck = null; /* the check date, when every note shares it: said once at the top */

  function newsCard(it) {
    var c = catOf(it.category);
    var li = el("li", "nw-item panel");
    li.dataset.cat = c.id;
    var meta = el("p", "nw-item__meta");
    meta.appendChild(timeEl(it.date, "nw-item__date tnum"));
    meta.appendChild(el("span", "nw-tag", c[L]));
    li.appendChild(meta);
    li.appendChild(el("h3", "nw-item__title", pick(it.title)));
    li.appendChild(el("p", "nw-item__sum", pick(it.summary)));
    var hl = (it.highlights || []).filter(function (h) { return pick(h); });
    if (hl.length) {
      var det = el("details", "nw-item__more");
      det.appendChild(el("summary", null, T.more));
      var ul = el("ul");
      hl.forEach(function (h) { ul.appendChild(el("li", null, pick(h))); });
      det.appendChild(ul);
      li.appendChild(det);
    }
    var foot = el("div", "nw-item__foot");
    var src = safe(it.source_url);
    if (src) {
      var p = el("p", "nw-item__src");
      p.appendChild(document.createTextNode(T.source + ": "));
      p.appendChild(extLink(src, it.source_name || new URL(src).hostname));
      foot.appendChild(p);
    }
    var stamp = el("p", "nw-stamp");
    var lab = it.label && T.labels[String(it.label).toUpperCase()];
    stamp.appendChild(document.createTextNode((lab ? lab + " · " : "") + T.verified + " "));
    stamp.appendChild(timeEl(it.verified_on, "tnum"));
    if (!(oneCheck && String(it.label).toUpperCase() === "VERIFIED")) foot.appendChild(stamp);
    li.appendChild(foot);
    li._text = fold([pick(it.title), pick(it.summary), it.source_name, c[L], hl.map(pick).join(" ")].join(" "));
    return li;
  }

  function buildFilters() {
    var seen = {}, list = [{ id: "", label: T.all }];
    CATS.forEach(function (c) { seen[c.id] = 0; });
    news.forEach(function (it) {
      var c = catOf(it.category);
      if (!(c.id in seen)) { seen[c.id] = 0; CATS.push(c); }
      seen[c.id]++;
    });
    CATS.forEach(function (c) { if (seen[c.id]) list.push({ id: c.id, label: c[L], n: seen[c.id] }); });
    list[0].n = news.length;
    filters.textContent = "";
    list.forEach(function (f) {
      var b = el("button", "nw-filter");
      b.type = "button";
      b.dataset.cat = f.id;
      b.appendChild(el("span", null, f.label));
      b.appendChild(el("span", "nw-filter__n tnum", String(f.n)));
      filters.appendChild(b);
    });
    if (state.cat && !list.some(function (f) { return f.id === state.cat; })) state.cat = "";
  }

  function apply(push) {
    var words = fold(state.q).split(/\s+/).filter(Boolean), shown = 0;
    Array.prototype.forEach.call(feed.children, function (li) {
      var ok = (!state.cat || li.dataset.cat === state.cat) && words.every(function (w) { return li._text.indexOf(w) >= 0; });
      li.hidden = !ok;
      if (ok) shown++;
    });
    Array.prototype.forEach.call(filters.children, function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.cat === state.cat));
    });
    count.textContent = T.count(shown, news.length);
    empty.hidden = shown !== 0 || news.length === 0;
    if (push) {
      var u = new URL(location.href);
      if (state.cat) u.searchParams.set("cat", state.cat); else u.searchParams.delete("cat");
      if (state.q) u.searchParams.set("q", state.q); else u.searchParams.delete("q");
      try { history.replaceState(null, "", u.pathname + u.search + u.hash); } catch (e) {}
    }
  }

  filters.addEventListener("click", function (e) {
    var b = e.target.closest(".nw-filter");
    if (!b) return;
    state.cat = b.dataset.cat;
    apply(true);
  });
  q.addEventListener("input", function () { state.q = q.value.trim(); apply(true); });
  document.getElementById("nw-reset").addEventListener("click", function () {
    state.cat = ""; state.q = ""; q.value = ""; apply(true); q.focus();
  });

  /* ---------- Labs, one card per book ---------- */
  function siteBook(bookId) {
    var books = window.BOOKS || [];
    for (var i = 0; i < books.length; i++) {
      var b = books[i];
      if (b.anchor && (bookId === b.id || String(bookId).indexOf(b.id + "-") === 0)) return b;
    }
    return null;
  }
  function labCard(it, featured) {
    var li = el("li", "nw-card panel" + (featured ? " nw-card--featured" : ""));
    li.appendChild(el("p", "nw-card__kicker", T.series[it.series] || it.series || ""));
    li.appendChild(el("h3", "nw-card__title", pick(it.title)));
    var badges = el("ul", "pills nw-card__badges");
    if (it.is_new) badges.appendChild(pill(T.badgeNew, "pill--accent"));
    if (it.published_on_amazon === true) badges.appendChild(pill(T.badgeAmazon));
    if (badges.children.length) li.appendChild(badges);
    var facts = el("p", "nw-card__facts");
    facts.appendChild(el("span", "tnum", T.labs(+it.lab_count || 0)));
    facts.appendChild(el("span", "nw-dot", "·"));
    var up = el("span");
    up.appendChild(document.createTextNode(T.updated + " "));
    up.appendChild(timeEl(it.repo_updated_at, "tnum"));
    facts.appendChild(up);
    li.appendChild(facts);
    var row = el("div", "btn-row nw-card__links");
    var repo = safe(it.labs_repo);
    if (repo) row.appendChild(extLink(repo, T.repo, "btn btn--primary"));
    var amz = it.published_on_amazon === true ? safe(pick(it.amazon_url)) : null;
    if (amz) row.appendChild(extLink(amz, T.amazon, "btn btn--quiet"));
    var sb = siteBook(it.book_id);
    if (sb) {
      var a = el("a", "text-link", T.bookPage);
      a.href = (L === "en" ? "/en" : "") + "/books/" + sb.anchor + "/";
      row.appendChild(a);
    }
    li.appendChild(row);
    /* Slot for the interactive explorer: stays hidden until the data carries explorer_url. */
    var ex = el("p", "nw-card__explorer");
    var exu = safe(pick(it.explorer_url));
    if (exu) ex.appendChild(extLink(exu, T.explorer, "text-link"));
    else ex.hidden = true;
    ex.dataset.slot = "explorer";
    li.appendChild(ex);
    return li;
  }

  /* ---------- Coming soon ---------- */
  function soonCard(it) {
    var cert = it.certification || {};
    var amz = safe(pick(it.amazon_url));
    var li = el("li", "nw-card panel" + (amz ? "" : " nw-card--soon"));
    li.appendChild(el("p", "nw-card__kicker", cert.acronym || ""));
    /* While the book is not out, the card names the certification only (no invented title). */
    li.appendChild(el("h3", "nw-card__title", amz && pick(it.title) ? pick(it.title) : (cert.name || "") + (cert.acronym ? " (" + cert.acronym + ")" : "")));
    var badges = el("ul", "pills nw-card__badges");
    badges.appendChild(pill(amz ? T.badgeAmazon : pick(it.status), amz ? "" : "nw-pill--wip"));
    li.appendChild(badges);
    if (!amz && pick(it.release_note)) li.appendChild(el("p", "nw-card__note", pick(it.release_note)));
    var row = el("div", "btn-row nw-card__links");
    if (amz) row.appendChild(extLink(amz, T.amazon, "btn btn--primary"));
    var src = safe(it.source_url);
    if (src) row.appendChild(extLink(src, T.soonCta, amz ? "text-link" : "btn btn--quiet"));
    li.appendChild(row);
    if (it.verified_on && it.verified_on !== oneCheck) {
      var st = el("p", "nw-stamp");
      st.appendChild(document.createTextNode(T.verified + " "));
      st.appendChild(timeEl(it.verified_on, "tnum"));
      li.appendChild(st);
    }
    return li;
  }

  function fill(id, items, make) {
    var ul = document.getElementById(id);
    ul.textContent = "";
    if (!items.length) { ul.appendChild(el("li", "nw-none", T.empty)); return; }
    items.forEach(function (it, i) { ul.appendChild(make(it, i)); });
  }

  function render(data) {
    news = (data.novedades || []).slice().sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });
    var dates = news.concat(data.proximamente || []).map(function (it) { return it.verified_on; });
    oneCheck = dates.length && dates.every(function (d) { return d && d === dates[0]; }) ? dates[0] : null;
    var said = document.getElementById("nw-checked");
    if (oneCheck && said) {
      said.textContent = T.checked;
      said.appendChild(timeEl(oneCheck, "tnum"));
      said.appendChild(document.createTextNode("."));
      said.hidden = false;
    }
    feed.textContent = "";
    news.forEach(function (it) { feed.appendChild(newsCard(it)); });
    buildFilters();
    var p = new URLSearchParams(location.search);
    state.cat = slug(p.get("cat") || "");
    state.q = p.get("q") || "";
    q.value = state.q;
    buildFilters();
    apply(false);
    if (!news.length) count.textContent = T.empty;

    var labs = (data.labs || []).slice();
    var newest = null;
    labs.forEach(function (b) {
      if (b.is_new && (!newest || String(b.repo_updated_at) > String(newest.repo_updated_at))) newest = b;
    });
    labs.sort(function (a, b) {
      if (a === newest) return -1;
      if (b === newest) return 1;
      if (!!b.is_new !== !!a.is_new) return b.is_new ? 1 : -1;
      return String(b.repo_updated_at).localeCompare(String(a.repo_updated_at));
    });
    fill("nw-labs", labs, function (it) { return labCard(it, it === newest); });
    fill("nw-soon", data.proximamente || [], soonCard);
  }

  fetch("/news/data.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function () {
      count.textContent = T.error;
      ["nw-labs", "nw-soon"].forEach(function (id) { document.getElementById(id).textContent = ""; });
    });
})();
