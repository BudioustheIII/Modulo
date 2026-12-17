(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const compact = matchMedia("(max-width: 760px)");

  /* ── Intro: the mark assembles, flies to the nav, and the page opens ──── */
  (async () => {
    const root = document.documentElement;
    if (!root.classList.contains("intro")) return;
    const finish = () => root.classList.remove("intro", "playing");
    if (scrollY > 200) return finish(); // reloaded partway down the page

    // The headline moves, so let its font arrive first, but never wait long for it.
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 700))]);
    if (!root.classList.contains("intro")) return;
    root.classList.add("playing");

    const OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
    const INOUT = "cubic-bezier(0.7, 0, 0.2, 1)";
    const all = [];
    const play = (el, frames, delay, duration, easing = OUT) =>
      all.push(el.animate(frames, { delay, duration, easing, fill: "both" }));
    const q = (s) => document.querySelector(s);

    // Each slab travels along its own slope, clipped by the edge of the mark.
    const mark = $("introMark");
    const [left, right] = mark.children;
    play(left, [{ transform: "translate(-340px, 262px)" }, { transform: "none" }], 80, 850);
    play(right, [{ transform: "translate(370px, -285px)" }, { transform: "none" }], 200, 850);

    const from = mark.getBoundingClientRect(), to = q(".brand-mark").getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    play(mark, [{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${to.width / from.width})` }], 1000, 750, INOUT);
    play(q(".curtain"), [{ opacity: 1 }, { opacity: 0 }], 1400, 350, "linear");

    play(q(".brand-mark"), [{ opacity: 0 }, { opacity: 1 }], 1749, 1, "linear");
    for (const el of [q(".brand span"), q(".nav-links"), q(".nav-github"), q(".nav-cta")])
      play(el, [{ opacity: 0 }, { opacity: 1 }], 1600, 500, "ease-out");
    document.querySelectorAll("h1 .line").forEach((line, i) =>
      play(line, [
        { transform: "translateY(105%)", clipPath: "inset(-10% -5% 105% -5%)" },
        { transform: "none", clipPath: "inset(-10% -5% -25% -5%)" },
      ], 1520 + i * 110, 950));
    play(q(".hero-side"), [{ opacity: 0 }, { opacity: 1 }], 1750, 600, "ease-out");
    play(q(".shot"), [
      { opacity: 0, transform: "perspective(1600px) translateY(160px) rotateX(24deg) scale(0.93)" },
      { opacity: 1, offset: 0.35 },
      { opacity: 1, transform: "perspective(1600px) translateY(0) rotateX(0deg) scale(1)" },
    ], 1480, 1300);

    // Anyone who starts using the page gets it straight away.
    const skip = () => all.forEach((a) => a.finish());
    const inputs = ["pointerdown", "wheel", "keydown", "touchstart"];
    inputs.forEach((t) => addEventListener(t, skip, { passive: true }));
    await Promise.allSettled(all.map((a) => a.finished));
    inputs.forEach((t) => removeEventListener(t, skip));
    finish();
    all.forEach((a) => a.cancel()); // hand every element back to the stylesheet
  })();

  /* ── Canvas: free drag, hold J to lock, switch widths ─────────────────── */
  (() => {
    const ROWS = ["top", "middle", "bottom"];
    const COLS = ["left", "centre", "right"];
    const MARGIN = 20;
    const stage = $("stage"), wrap = $("boardWrap"), board = $("board"), pin = $("pin"), guide = $("guide");
    const lockGrid = $("lockGrid"), lockState = $("lockState");
    let siteWidth = 1280;
    let anchor = [2, 2]; // [row, column], or null when placed freely
    let free = { x: 0, y: 0 };
    let drag = null;
    let jHeld = false;

    const nameOf = ([r, c]) => (r === 1 && c === 1 ? "the centre" : `${ROWS[r]} ${COLS[c]}`);
    const scale = () => {
      const s = getComputedStyle(stage);
      return (stage.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) / 1280;
    };

    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("aria-label", nameOf([r, c]));
        b.addEventListener("click", () => { anchor = [r, c]; place(); say(); });
        lockGrid.append(b);

        const dot = document.createElement("i");
        dot.style.left = `${c * 50}%`;
        dot.style.top = `${r * 50}%`;
        guide.append(dot);
      }
    const zone = document.createElement("b");
    guide.prepend(zone);

    function place() {
      if (anchor) {
        const [r, c] = anchor;
        // margin + fraction × (100% − 2 × margin), so every anchor can animate to every other.
        const pos = (i) => `calc(${MARGIN * (1 - i)}px + ${i * 50}%)`;
        pin.style.left = pos(c);
        pin.style.top = pos(r);
        pin.style.translate = `${c * -50}% ${r * -50}%`;
      } else {
        pin.style.left = `${free.x}px`;
        pin.style.top = `${free.y}px`;
        pin.style.translate = "0 0";
      }
      [...lockGrid.children].forEach((b, i) =>
        b.setAttribute("aria-pressed", String(!!anchor && i === anchor[0] * 3 + anchor[1])));
    }
    function say() {
      if (anchor) lockState.textContent = `Locked to ${nameOf(anchor)}`;
      else lockState.textContent = `Not locked, ${Math.round(free.x / scale())} px from the left`;
    }
    function showGuide(on) {
      guide.hidden = !on;
      if (!on) return;
      const k = anchor[0] * 3 + anchor[1];
      guide.querySelectorAll("i").forEach((d, i) => d.classList.toggle("on", i === k));
      zone.style.left = `${anchor[1] * 33.333}%`;
      zone.style.top = `${anchor[0] * 33.333}%`;
    }
    function dragTo() {
      const b = board.getBoundingClientRect();
      if (jHeld) {
        anchor = [
          clamp(Math.floor(((drag.y - b.top) / b.height) * 3), 0, 2),
          clamp(Math.floor(((drag.x - b.left) / b.width) * 3), 0, 2),
        ];
      } else {
        anchor = null;
        free = {
          x: clamp(drag.x - b.left - drag.dx, 0, b.width - pin.offsetWidth),
          y: clamp(drag.y - b.top - drag.dy, 0, b.height - pin.offsetHeight),
        };
      }
      place();
      const now = anchor ? `Locked to ${nameOf(anchor)}` : "Not locked";
      if (lockState.textContent !== now) lockState.textContent = now;
      showGuide(jHeld);
    }
    pin.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      const p = pin.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, dx: e.clientX - p.left, dy: e.clientY - p.top, moved: false };
      pin.setPointerCapture(e.pointerId);
    });
    pin.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
      pin.classList.add("dragging");
      dragTo();
    });
    const drop = () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      pin.classList.remove("dragging");
      showGuide(false);
      if (moved) say();
    };
    pin.addEventListener("pointerup", drop);
    pin.addEventListener("pointercancel", drop);
    pin.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const step = e.shiftKey ? 30 : 10;
      const x = anchor ? pin.offsetLeft - (anchor[1] / 2) * pin.offsetWidth : free.x;
      const y = anchor ? pin.offsetTop - (anchor[0] / 2) * pin.offsetHeight : free.y;
      anchor = null;
      free = {
        x: clamp(x + d[0] * step, 0, board.clientWidth - pin.offsetWidth),
        y: clamp(y + d[1] * step, 0, board.clientHeight - pin.offsetHeight),
      };
      place();
      say();
    });
    const setJ = (on) => (e) => {
      if (e.key && e.key.toLowerCase() !== "j") return;
      if (jHeld === on) return;
      jHeld = on;
      if (drag?.moved) dragTo();
    };
    addEventListener("keydown", setJ(true));
    addEventListener("keyup", setJ(false));
    addEventListener("blur", setJ(false));

    const sizes = [...stage.querySelectorAll(".sizes button")];
    const fit = () => { wrap.style.width = `${siteWidth * scale()}px`; };
    sizes.forEach((b) => b.addEventListener("click", () => {
      siteWidth = Number(b.dataset.w);
      sizes.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      $("boardName").textContent = b.dataset.name;
      $("boardWidth").textContent = `${siteWidth}px`;
      fit();
    }));
    addEventListener("resize", fit);
    fit();
    place();
  })();

  /* ── Nodes: a small evaluator wired to this page ──────────────────────── */
  (() => {
    const COLORS = { text: "#8fa3bf", number: "#a0a0a0", color: "#d8c065", style: "#a48be0" };
    const TINT = { text: "#324057", logic: "#383a40", styling: "#3f3757", element: "#553c28", container: "#4c4329" };
    const OWN_TEXT = "Unplugged, this heading shows its own text.";
    const PAPER = "#f3f4f8";
    const graph = $("graph"), wires = $("wires"), heading = $("liveHeading"), status = $("graphStatus");
    const root = document.documentElement.style;

    // d / m: position on wide and compact layouts. x is a share of the free width.
    const NODES = {
      text: { title: "Text", tint: "text", d: [0.03, 28], m: [0.1, 16], out: ["text", "Text"], control: "text" },
      size: { title: "Number", tint: "logic", d: [0.03, 206], m: [0.9, 16], out: ["number", "Value"], control: "size" },
      color: { title: "Color", tint: "styling", d: [0.03, 336], m: [0.1, 186], out: ["color", "Color"], control: "color" },
      type: { title: "Typography", tint: "styling", d: [0.47, 164], m: [0.9, 176], in: [["size", "number", "Size"], ["color", "color", "Color"]], out: ["style", "Style"] },
      bg: { title: "Background", tint: "styling", d: [0.47, 336], m: [0.1, 372], in: [["color", "color", "Color"]], out: ["style", "Style"] },
      heading: { title: "This heading", tint: "element", d: [0.95, 28], m: [0.9, 350], in: [["style", "style", "Style"], ["text", "text", "Text"]] },
      page: { title: "This page", tint: "container", d: [0.95, 300], m: [0.9, 500], in: [["style", "style", "Style"]] },
    };
    const START = [
      ["text", "heading", "text"],
      ["size", "type", "size"],
      ["type", "heading", "style"],
      ["color", "bg", "color"],
      ["bg", "page", "style"],
    ];
    const SWATCHES = ["#0a0a0a", "#f2a15c", "#8fd0b0", "#f0d35f", "#1b2a6b"];
    const startText = heading.textContent;

    let edges, values, pos, pending = null;
    const els = {}, sockets = {};

    const initial = () => ({ text: startText, size: compact.matches ? 34 : 72, color: "#0a0a0a" });
    const inputType = (id, sock) => NODES[id].in.find((i) => i[0] === sock)[1];

    /* Build */
    function socket(id, sock, type, dir, label) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "socket" + (type === "style" && dir === "in" ? " multi" : "");
      b.style.setProperty("--c", COLORS[type]);
      b.setAttribute("aria-label", `${NODES[id].title}, ${label} ${dir === "in" ? "input" : "output"}`);
      Object.assign(b.dataset, { node: id, sock, type, dir });
      sockets[`${id}.${dir}.${sock}`] = b;
      return b;
    }
    function row(id, sock, type, dir, label) {
      const r = document.createElement("div");
      r.className = `row ${dir}`;
      r.append(label, socket(id, sock, type, dir, label));
      return r;
    }
    function control(kind) {
      const c = document.createElement("div");
      c.className = "ctl";
      if (kind === "text") {
        c.innerHTML = '<textarea maxlength="70" aria-label="Heading text" spellcheck="false"></textarea>';
        c.firstChild.addEventListener("input", (e) => { values.text = e.target.value; apply(); });
      } else if (kind === "size") {
        c.innerHTML = '<div class="range"><input type="range" aria-label="Number value"><output></output></div>';
        const input = c.querySelector("input");
        input.min = compact.matches ? 20 : 28;
        input.max = compact.matches ? 52 : 96;
        input.addEventListener("input", () => { values.size = Number(input.value); syncControls(); apply(); });
      } else {
        c.innerHTML = '<div class="color"><input type="color" aria-label="Pick a colour"><input class="hex" aria-label="Hex colour" maxlength="7" spellcheck="false"></div><div class="swatches"></div>';
        const [pick, hex] = c.querySelectorAll("input");
        const set = (v) => { values.color = v.toLowerCase(); syncControls(); apply(); };
        pick.addEventListener("input", () => set(pick.value));
        hex.addEventListener("input", () => { if (/^#[0-9a-f]{6}$/i.test(hex.value)) set(hex.value); });
        hex.addEventListener("blur", syncControls);
        for (const s of SWATCHES) {
          const b = document.createElement("button");
          b.type = "button";
          b.style.background = s;
          b.setAttribute("aria-label", `Use ${s}`);
          b.addEventListener("click", () => set(s));
          c.lastChild.append(b);
        }
      }
      return c;
    }
    for (const [id, n] of Object.entries(NODES)) {
      const el = document.createElement("div");
      el.className = "node";
      el.style.setProperty("--tint", TINT[n.tint]);
      const title = document.createElement("div");
      title.className = "node-title";
      title.textContent = n.title;
      const body = document.createElement("div");
      body.className = "node-body";
      if (n.out) body.append(row(id, "out", n.out[0], "out", n.out[1]));
      if (n.control) body.append(control(n.control));
      for (const [sock, type, label] of n.in || []) body.append(row(id, sock, type, "in", label));
      el.append(title, body);
      graph.append(el);
      els[id] = el;
      moveable(id, title);
    }
    function syncControls() {
      const t = els.text.querySelector("textarea");
      if (t.value !== values.text) t.value = values.text;
      els.size.querySelector("input").value = values.size;
      els.size.querySelector("output").textContent = `${values.size} px`;
      const [pick, hex] = els.color.querySelectorAll("input");
      pick.value = values.color;
      if (hex.value.toLowerCase() !== values.color) hex.value = values.color;
    }

    /* Evaluate: edges are [source, target, targetSocket]; later wires win. */
    const sources = (id, sock) => edges.filter((e) => e[1] === id && e[2] === sock).map((e) => e[0]);
    function output(id) {
      if (id in values) return values[id];
      const read = (sock) => { const s = sources(id, sock).at(-1); return s && output(s); };
      return id === "type" ? { fontSize: read("size"), color: read("color") } : { background: read("color") };
    }
    function styleOf(id) {
      const merged = {};
      for (const s of sources(id, "style"))
        for (const [k, v] of Object.entries(output(s))) if (v !== undefined) merged[k] = v;
      return merged;
    }
    function inkOn(hex) {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
    }
    function apply() {
      const h = styleOf("heading"), p = styleOf("page");
      const textSource = sources("heading", "text").at(-1);
      const words = textSource ? output(textSource) : OWN_TEXT;
      if (heading.textContent !== words) heading.textContent = words;
      heading.style.fontSize = h.fontSize ? `${h.fontSize}px` : "";
      heading.style.background = h.background || "";
      heading.style.color = h.color || (h.background ? inkOn(h.background) : "");

      const field = p.background || PAPER;
      const ink = p.color || inkOn(field);
      root.setProperty("--field", field);
      root.setProperty("--on-field", ink);
      root.setProperty("--on-field-inverse", inkOn(ink === "#000" ? "#000000" : ink === "#fff" ? "#ffffff" : ink));
      document.querySelector('meta[name="theme-color"]').content = field;
    }

    /* Layout and wires */
    function layout() {
      for (const [id, n] of Object.entries(NODES)) {
        const [x, y] = pos[id] || (compact.matches ? n.m : n.d);
        const el = els[id];
        el.style.transform = `translate(${Math.round(x * (graph.clientWidth - el.offsetWidth))}px, ${y}px)`;
      }
      draw();
    }
    const centre = (el) => {
      const g = graph.getBoundingClientRect(), r = el.getBoundingClientRect();
      return [r.left + r.width / 2 - g.left, r.top + r.height / 2 - g.top];
    };
    function curve([x1, y1], [x2, y2]) {
      const k = Math.max(Math.abs(x2 - x1) * 0.5, compact.matches ? 22 : 40);
      return `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`;
    }
    function draw() {
      const parts = edges.map(([s, t, sock]) =>
        `<path stroke="${COLORS[inputType(t, sock)]}" d="${curve(centre(sockets[`${s}.out.out`]), centre(sockets[`${t}.in.${sock}`]))}"/>`);
      if (pending?.at) parts.push(`<path class="pending" d="${curve(centre(sockets[`${pending.from}.out.out`]), pending.at)}"/>`);
      wires.innerHTML = parts.join("");
    }

    /* Move nodes by their title bar */
    function moveable(id, title) {
      let start = null;
      title.addEventListener("pointerdown", (e) => {
        if (e.button) return;
        const g = graph.getBoundingClientRect(), r = els[id].getBoundingClientRect();
        start = { dx: e.clientX - r.left, dy: e.clientY - r.top, g };
        title.setPointerCapture(e.pointerId);
        els[id].classList.add("dragging");
      });
      title.addEventListener("pointermove", (e) => {
        if (!start) return;
        const el = els[id], g = graph.getBoundingClientRect();
        const w = g.width - el.offsetWidth;
        pos[id] = [
          clamp((e.clientX - g.left - start.dx) / w, 0.01, 0.99),
          clamp(e.clientY - g.top - start.dy, 8, g.height - el.offsetHeight - 8),
        ];
        layout();
      });
      const end = () => { start = null; els[id].classList.remove("dragging"); };
      title.addEventListener("pointerup", end);
      title.addEventListener("pointercancel", end);
    }

    /* Connect: drag between sockets, or press one and then the other */
    const label = (id) => NODES[id].title;
    function pickUp(from, hint) {
      pending = { from, at: null };
      const type = NODES[from].out[0];
      for (const b of Object.values(sockets)) {
        b.classList.toggle("ok", b.dataset.dir === "in" && b.dataset.type === type);
        b.classList.toggle("held", b.dataset.dir === "out" && b.dataset.node === from);
      }
      if (hint) status.textContent = `Wire picked up from ${label(from)}. Choose a highlighted input.`;
    }
    function letGo() {
      pending = null;
      Object.values(sockets).forEach((b) => b.classList.remove("ok", "held"));
      draw();
    }
    function connect(from, to, sock) {
      const type = NODES[from].out[0];
      const wanted = inputType(to, sock);
      if (type !== wanted) {
        status.textContent = `That input takes a ${wanted} wire, and ${label(from)} sends ${type}.`;
        return;
      }
      edges = edges.filter((e) => !(e[1] === to && e[2] === sock && (wanted !== "style" || e[0] === from)));
      edges.push([from, to, sock]);
      status.textContent = `${label(from)} now drives ${label(to)}.`;
      apply();
    }
    function unplug(to, sock) {
      const from = sources(to, sock).at(-1);
      if (!from) return null;
      edges = edges.filter((e) => !(e[0] === from && e[1] === to && e[2] === sock));
      status.textContent = `${label(from)} unplugged from ${label(to)}.`;
      apply();
      return from;
    }
    const socketAt = (x, y) => document.elementFromPoint(x, y)?.closest?.(".graph .socket");
    const press = (b) => {
      const { node, sock, dir } = b.dataset;
      if (dir === "out") {
        if (pending?.from === node) { letGo(); status.textContent = ""; } else pickUp(node, true);
      } else if (pending) {
        connect(pending.from, node, sock);
        letGo();
      } else if (!unplug(node, sock)) {
        status.textContent = `Nothing is plugged in here. Choose a ${b.dataset.type} output first.`;
      } else draw();
    };

    let wireDrag = null;
    graph.addEventListener("pointerdown", (e) => {
      const b = e.target.closest(".socket");
      if (!b || e.button) return;
      wireDrag = { b, x: e.clientX, y: e.clientY, live: false };
      b.setPointerCapture(e.pointerId);
    });
    graph.addEventListener("pointermove", (e) => {
      if (!wireDrag) return;
      if (!wireDrag.live) {
        if (Math.hypot(e.clientX - wireDrag.x, e.clientY - wireDrag.y) < 5) return;
        const { node, sock, dir } = wireDrag.b.dataset;
        const from = dir === "out" ? node : unplug(node, sock); // dragging an input takes its wire with it
        if (!from) { wireDrag = null; return; }
        pickUp(from, false);
        wireDrag.live = true;
      }
      const g = graph.getBoundingClientRect();
      pending.at = [e.clientX - g.left, e.clientY - g.top];
      draw();
    });
    let swallowClick = false;
    const endWire = (e) => {
      if (wireDrag?.live) {
        const over = e.type === "pointerup" && socketAt(e.clientX, e.clientY);
        if (over && over.dataset.dir === "in") connect(pending.from, over.dataset.node, over.dataset.sock);
        letGo();
        swallowClick = true;
        setTimeout(() => { swallowClick = false; });
      }
      wireDrag = null;
    };
    graph.addEventListener("pointerup", endWire);
    graph.addEventListener("pointercancel", endWire);
    graph.addEventListener("click", (e) => {
      const b = e.target.closest(".socket");
      if (b && !swallowClick) press(b);
    });
    graph.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && pending) { letGo(); status.textContent = ""; }
    });

    function reset() {
      edges = START.map((e) => [...e]);
      values = initial();
      pos = {};
      syncControls();
      apply();
      letGo();
      layout();
      status.textContent = "";
    }
    $("resetGraph").addEventListener("click", reset);
    compact.addEventListener("change", () => {
      const input = els.size.querySelector("input");
      input.min = compact.matches ? 20 : 28;
      input.max = compact.matches ? 52 : 96;
      values.size = initial().size;
      pos = {};
      syncControls();
      apply();
      layout();
    });
    new ResizeObserver(layout).observe(graph);
    document.fonts?.ready.then(layout);
    reset();
  })();

  /* ── Export: file tabs ─────────────────────────────────────────────────── */
  (() => {
    const tabs = [...document.querySelectorAll(".files [role=tab]")];
    const select = (tab) => tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    });
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => select(t));
      t.addEventListener("keydown", (e) => {
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        const next = tabs[(i + d + tabs.length) % tabs.length];
        select(next);
        next.focus();
      });
    });
  })();
})();
