/**
 * HTML / CSS / JS generation. Produces either a multi-file website for export
 * or a single self-contained document for the live preview.
 */
import { EMPTY_OVERRIDE, type GraphResult } from "../graph/evaluate";
import type { Asset, Breakpoint, ElementNode, Project } from "../model/types";
import { RUNTIME_JS } from "./runtime";
import {
  FONTS,
  computeDecls,
  declsToCss,
  diffDecls,
  displayOf,
  fontStack,
  hasPositionedChildren,
  mergeStyles,
  naturalDisplay,
  styleAt,
  type Decls,
  type StyleLayers,
} from "./style";

export interface ExportFile {
  path: string;
  text?: string;
  base64?: string;
}

export interface SiteBundle {
  html: string;
  css: string;
  js: string | null;
  files: ExportFile[];
}

export type SiteMode = "export" | "inline";

const BASE_RULES: [string, string][] = [
  ["*, *::before, *::after", "box-sizing: border-box;"],
  ["body, h1, h2, h3, h4, h5, h6, p, figure, hr", "margin: 0;"],
  ["h1, h2, h3, h4, h5, h6, p", "overflow-wrap: break-word;"],
  ["img, video, iframe", "display: block; max-width: 100%;"],
  ["iframe", "border: 0;"],
  ["a", "color: inherit;"],
  ["hr", "border: none; height: 1px;"],
  [
    "button, a.m-btn",
    "font: inherit; color: inherit; background: none; border: none; padding: 0; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; text-align: center; text-decoration: none;",
  ],
  [".m-hidden", "display: none !important;"],
];

/** Base stylesheet, optionally scoped under a selector (used by the editor canvas). */
export function baseCss(scope?: string): string {
  return BASE_RULES.map(([sel, body]) => {
    const selector = scope
      ? sel
          .split(",")
          .map((s) => {
            const t = s.trim();
            if (t === "body") return scope;
            if (t.startsWith("*")) return `${scope} ${t}`;
            return `${scope} ${t}`;
          })
          .join(", ")
      : sel;
    return `${selector} { ${body} }`;
  }).join("\n");
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const textHtml = (s: string) => escapeHtml(s).replace(/\n/g, "<br>");

function slugify(s: string): string {
  const slug = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
  return /^[a-z]/.test(slug) ? slug : `m-${slug || "el"}`;
}

/** Stable, readable, unique class names for every element. */
export function classNames(project: Project): Record<string, string> {
  const used = new Set(["m-hidden", "m-shown", "m-btn"]);
  const out: Record<string, string> = {};
  const walk = (id: string) => {
    const el = project.elements[id];
    if (!el) return;
    const base = el.type === "page" ? "page" : slugify(el.name);
    let name = base;
    let i = 2;
    while (used.has(name)) name = `${base}-${i++}`;
    used.add(name);
    out[id] = name;
    el.children.forEach(walk);
  };
  walk(project.rootId);
  return out;
}

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

function assetFileName(a: Asset, used: Set<string>): string {
  const dot = a.name.lastIndexOf(".");
  const stem = slugify(dot > 0 ? a.name.slice(0, dot) : a.name).replace(/^m-/, "") || "asset";
  const ext = EXT[a.mime] ?? (dot > 0 ? a.name.slice(dot + 1).toLowerCase() : "bin");
  let name = `${stem}.${ext}`;
  let i = 2;
  while (used.has(name)) name = `${stem}-${i++}.${ext}`;
  used.add(name);
  return name;
}

export function generateSite(project: Project, graph: GraphResult, mode: SiteMode): SiteBundle {
  const { settings, elements } = project;
  const cls = classNames(project);
  const usedAssets = new Map<string, string>();
  const assetNames = new Set<string>();

  const assetUrl = (ref: string): string => {
    if (!ref.startsWith("asset:")) return ref;
    const asset = project.assets[ref.slice(6)];
    if (!asset) return "";
    if (mode === "inline") return asset.data;
    let path = usedAssets.get(asset.id);
    if (!path) {
      path = `assets/${assetFileName(asset, assetNames)}`;
      usedAssets.set(asset.id, path);
    }
    return path;
  };
  // CSS lives in css/, so asset URLs inside it need a parent hop.
  const cssAssetUrl = (ref: string) => {
    const u = assetUrl(ref);
    return mode === "export" && u.startsWith("assets/") ? `../${u}` : u;
  };

  const ov = (id: string) => graph.overrides[id] ?? EMPTY_OVERRIDE;
  const gStyle = (id: string): StyleLayers | undefined => ov(id).style;

  // ── HTML
  const body: string[] = [];
  const customCss: string[] = [];

  const render = (id: string, depth: number) => {
    const el = elements[id];
    if (!el) return;
    const pad = "  ".repeat(depth);
    const o = ov(id);
    const c = cls[id];
    const p = el.props;
    const text = o.text ?? p.text ?? "";
    const src = o.src ?? p.src ?? "";
    const href = o.href ?? p.href ?? "";
    const children = () => el.children.forEach((ch) => render(ch, depth + 1));
    const blank = p.newTab ? ' target="_blank" rel="noopener noreferrer"' : "";

    switch (el.type) {
      case "page":
      case "section":
      case "container":
      case "flex":
      case "grid":
      case "stack": {
        const tag = el.type === "page" ? "main" : p.tag || (el.type === "section" ? "section" : "div");
        if (!el.children.length) {
          body.push(`${pad}<${tag} class="${c}"></${tag}>`);
          break;
        }
        body.push(`${pad}<${tag} class="${c}">`);
        children();
        body.push(`${pad}</${tag}>`);
        break;
      }
      case "text":
        body.push(`${pad}<p class="${c}">${textHtml(text)}</p>`);
        break;
      case "heading": {
        const h = `h${p.level ?? 2}`;
        body.push(`${pad}<${h} class="${c}">${textHtml(text)}</${h}>`);
        break;
      }
      case "button":
        if (href) body.push(`${pad}<a class="m-btn ${c}" href="${escapeHtml(href)}" role="button"${blank}>${textHtml(text)}</a>`);
        else body.push(`${pad}<button class="${c}" type="button">${textHtml(text)}</button>`);
        break;
      case "link":
        body.push(`${pad}<a class="${c}" href="${escapeHtml(href || "#")}"${blank}>${textHtml(text)}</a>`);
        break;
      case "image":
        body.push(`${pad}<img class="${c}" src="${escapeHtml(assetUrl(src))}" alt="${escapeHtml(p.alt ?? "")}" loading="lazy">`);
        break;
      case "divider":
        body.push(`${pad}<hr class="${c}">`);
        break;
      case "spacer":
        body.push(`${pad}<div class="${c}" aria-hidden="true"></div>`);
        break;
      case "video": {
        const attrs = [p.controls && "controls", p.autoplay && "autoplay", p.muted && "muted", p.loop && "loop", "playsinline"]
          .filter(Boolean)
          .join(" ");
        body.push(`${pad}<video class="${c}"${src ? ` src="${escapeHtml(assetUrl(src))}"` : ""} ${attrs}></video>`);
        break;
      }
      case "audio": {
        const attrs = [p.controls !== false && "controls", p.autoplay && "autoplay", p.loop && "loop"].filter(Boolean).join(" ");
        body.push(`${pad}<audio class="${c}"${src ? ` src="${escapeHtml(assetUrl(src))}"` : ""} ${attrs}></audio>`);
        break;
      }
      case "embed":
        body.push(
          `${pad}<iframe class="${c}" src="${escapeHtml(src)}" title="${escapeHtml(el.name)}" loading="lazy" allowfullscreen></iframe>`,
        );
        break;
      case "html":
        body.push(`${pad}<div class="${c}">`);
        body.push((p.html ?? "").split("\n").map((l) => `${pad}  ${l}`).join("\n"));
        body.push(`${pad}</div>`);
        break;
      case "css":
        if (p.css?.trim()) customCss.push(`/* ${el.name} */\n${p.css.trim()}`);
        break;
    }
  };
  render(project.rootId, 1);

  // ── CSS
  const bps: Breakpoint[] = ["desktop", "tablet", "mobile"];
  const perBp: Record<Breakpoint, string[]> = { desktop: [], tablet: [], mobile: [] };
  const hoverRules: string[] = [];
  const dynamicRules: string[] = [];
  const baseDecls: Record<string, Decls> = {};

  const declsFor = (el: ElementNode, bp: Breakpoint, extra?: StyleLayers["base"]) => {
    const parent = el.parentId ? elements[el.parentId] : undefined;
    const s = extra ? mergeStyles(styleAt(el, bp, gStyle(el.id)), extra) : styleAt(el, bp, gStyle(el.id));
    return computeDecls(s, {
      type: el.type,
      parentDisplay: parent ? displayOf(parent, bp, gStyle(parent.id)) : null,
      positionedChildren: hasPositionedChildren(el, elements, bp, gStyle),
      assetUrl: cssAssetUrl,
    });
  };

  const walkCss = (id: string) => {
    const el = elements[id];
    if (!el) return;
    if (el.type !== "css") {
      let prev: Decls = {};
      for (const bp of bps) {
        const d = declsFor(el, bp);
        if (bp === "desktop") baseDecls[id] = d;
        const delta = bp === "desktop" ? d : diffDecls(prev, d, el.type);
        if (Object.keys(delta).length) perBp[bp].push(`.${cls[id]} {\n${declsToCss(delta, bp === "desktop" ? "  " : "    ")}\n${bp === "desktop" ? "" : "  "}}`);
        prev = d;
      }
      const hover = mergeStyles(el.hover, gStyle(id)?.hover);
      if (Object.keys(hover).length) {
        const delta = diffDecls(baseDecls[id], declsFor(el, "desktop", hover), el.type);
        if (Object.keys(delta).length) hoverRules.push(`.${cls[id]}:hover {\n${declsToCss(delta)}\n}`);
      }
    }
    el.children.forEach(walkCss);
  };
  walkCss(project.rootId);

  for (const cs of graph.classStyles) {
    const el = elements[cs.el];
    if (!el || !cls[cs.el]) continue;
    const delta = diffDecls(baseDecls[cs.el] ?? {}, declsFor(el, "desktop", cs.style.base ?? {}), el.type);
    if (Object.keys(delta).length) dynamicRules.push(`.${cls[cs.el]}.${cs.cls} {\n${declsToCss(delta)}\n}`);
  }
  for (const id of graph.dynamicVisibility) {
    const el = elements[id];
    if (!el || !cls[id]) continue;
    const d = declsFor(el, "desktop", { hidden: false });
    const display = d.display ?? naturalDisplay(el.type);
    dynamicRules.push(`.${cls[id]}.m-shown { display: ${display} !important; }`);
  }

  const fontsUsed = new Set<string>([settings.fontFamily]);
  for (const el of Object.values(elements)) {
    for (const s of [el.style, el.responsive.tablet, el.responsive.mobile, el.hover]) if (s?.fontFamily) fontsUsed.add(s.fontFamily);
  }
  for (const o of Object.values(graph.overrides))
    for (const s of Object.values(o.style ?? {})) if (s?.fontFamily) fontsUsed.add(s.fontFamily);
  const google = FONTS.filter((f) => f.google && fontsUsed.has(f.key)).map((f) => f.google!);

  const css = [
    `/* Generated by Modulo — ${project.name} */`,
    "",
    baseCss(),
    "",
    `body {\n  font-family: ${fontStack(settings.fontFamily)};\n  background-color: ${settings.backgroundColor};\n  color: ${settings.textColor};\n  -webkit-font-smoothing: antialiased;\n}`,
    "",
    perBp.desktop.join("\n\n"),
    hoverRules.length ? `\n${hoverRules.join("\n\n")}` : "",
    perBp.tablet.length ? `\n@media (max-width: ${settings.tabletMax}px) {\n  ${perBp.tablet.join("\n\n  ")}\n}` : "",
    perBp.mobile.length ? `\n@media (max-width: ${settings.mobileMax}px) {\n  ${perBp.mobile.join("\n\n  ")}\n}` : "",
    dynamicRules.length ? `\n/* Interaction states */\n${dynamicRules.join("\n")}` : "",
    customCss.length ? `\n/* Custom CSS */\n${customCss.join("\n\n")}` : "",
  ]
    .filter((s) => s !== "")
    .join("\n")
    .concat("\n");

  // ── JS
  let js: string | null = null;
  if (graph.hasRuntime) {
    const targets: Record<string, string> = {};
    const note = (id?: string) => {
      if (id && cls[id]) targets[id] = `.${cls[id]}`;
    };
    graph.program.events.forEach((e) => note(e.el));
    graph.program.bindings.forEach((b) => note(b.el));
    Object.values(graph.program.actions).forEach((a) => "el" in a && note(a.el));
    const collect = (x: unknown) => {
      if (x && typeof x === "object") {
        const o = x as Record<string, unknown>;
        if (o.op === "visible") note(o.el as string);
        Object.values(o).forEach(collect);
      }
    };
    collect(graph.program);
    const program = { ...graph.program, targets };
    js = `/* Generated by Modulo */\nwindow.__MODULO__ = ${JSON.stringify(program, null, 2)};\n\n${RUNTIME_JS}`;
  }

  // ── Document
  const head = [
    `  <meta charset="utf-8">`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1">`,
    `  <title>${escapeHtml(settings.title || project.name)}</title>`,
    settings.description ? `  <meta name="description" content="${escapeHtml(settings.description)}">` : "",
    `  <meta name="generator" content="Modulo">`,
    google.length ? `  <link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?${google.map((g) => `family=${g}`).join("&")}&display=swap">` : "",
    mode === "export" ? `  <link rel="stylesheet" href="css/styles.css">` : `  <style>\n${css}  </style>`,
  ].filter(Boolean);
  const scripts = js ? (mode === "export" ? [`  <script src="js/main.js" defer></script>`] : [`  <script>\n${js}\n  </script>`]) : [];

  const html = [
    "<!DOCTYPE html>",
    `<html lang="${escapeHtml(settings.lang || "en")}">`,
    "<head>",
    ...head,
    "</head>",
    "<body>",
    ...body,
    ...scripts,
    "</body>",
    "</html>",
    "",
  ].join("\n");

  const files: ExportFile[] = [
    { path: "index.html", text: html },
    { path: "css/styles.css", text: css },
  ];
  if (js) files.push({ path: "js/main.js", text: js });
  for (const [id, path] of usedAssets) files.push({ path, base64: project.assets[id].data });

  return { html, css, js, files };
}
