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
