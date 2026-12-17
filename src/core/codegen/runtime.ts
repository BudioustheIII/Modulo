/**
 * The tiny interaction runtime shipped with exported sites (~2 KB). It
 * interprets the program compiled from the node graph: events trigger
 * actions, actions chain through their outputs, variables drive bindings.
 */
export const RUNTIME_JS = `(function () {
  "use strict";
  var P = window.__MODULO__ || {};
  var T = P.targets || {};
  var A = P.actions || {};
  var state = {};
  for (var k in P.vars || {}) state[k] = !!P.vars[k];

  function el(id) { return T[id] ? document.querySelector(T[id]) : null; }
  function shown(e) { return !!e && getComputedStyle(e).display !== "none"; }
  function setShown(e, v) {
    if (!e) return;
    e.classList.toggle("m-shown", !!v);
    e.classList.toggle("m-hidden", !v);
  }
  function ev(x) {
    if (!x) return false;
    switch (x.op) {
      case "const": return !!x.v;
      case "var": return !!state[x.name];
      case "not": return !ev(x.a);
      case "and": return ev(x.a) && ev(x.b);
      case "or": return ev(x.a) || ev(x.b);
      case "xor": return ev(x.a) !== ev(x.b);
      case "viewport": return x.cmp === "below" ? window.innerWidth < x.w : window.innerWidth >= x.w;
      case "visible": return shown(el(x.el));
    }
    return false;
  }
  function refresh() {
    (P.bindings || []).forEach(function (b) { setShown(el(b.el), ev(b.expr)); });
  }
  function run(ids) { (ids || []).forEach(exec); }
  function exec(id) {
    var a = A[id];
    if (!a) return;
    var t = a.el ? el(a.el) : null;
    var o = a.outs || {};
    switch (a.type) {
      case "visibility":
        if (t) setShown(t, a.mode === "show" ? true : a.mode === "hide" ? false : !shown(t));
        break;
      case "class":
        if (t) {
          if (a.mode === "add") t.classList.add(a.cls);
          else if (a.mode === "remove") t.classList.remove(a.cls);
          else t.classList.toggle(a.cls);
        }
        break;
      case "setText":
        if (t) t.textContent = a.text;
        break;
      case "openUrl":
        if (a.newTab) window.open(a.url, "_blank", "noopener");
        else window.location.href = a.url;
        break;
      case "scrollTo":
        if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      case "setVar":
        state[a.name] = a.mode === "toggle" ? !state[a.name] : a.mode === "true";
        refresh();
        break;
      case "branch":
        run(ev(a.cond) ? o["true"] : o["false"]);
        return;
      case "delay":
        setTimeout(function () { run(o.then); }, a.ms);
        return;
    }
    run(o.then);
  }
  function init() {
    refresh();
    window.addEventListener("resize", refresh);
    (P.events || []).forEach(function (e) {
      if (e.on === "load") { run(e.run); return; }
      var t = el(e.el);
      if (!t) return;
      if (e.on === "inview") {
        if (!("IntersectionObserver" in window)) { run(e.run); return; }
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (!en.isIntersecting) return;
            run(e.run);
            if (e.once) io.disconnect();
          });
        }, { threshold: 0.15 });
        io.observe(t);
        return;
      }
      t.addEventListener(e.on, function (evt) {
        if (e.on === "click" && t.tagName === "A") {
          var href = t.getAttribute("href");
          if (!href || href === "#") evt.preventDefault();
        }
        run(e.run);
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
`;
