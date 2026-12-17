/**
 * Style → CSS declarations. Used by both the editor canvas and the exporter so
 * that what you see on the canvas is exactly what ships.
 */
import { isAnchored, type Breakpoint, type DisplayMode, type ElementNode, type ElementType, type StyleLayer, type StyleProps } from "../model/types";

export type StyleLayers = Partial<Record<StyleLayer, StyleProps>>;
export type Decls = Record<string, string>;

export interface FontOption {
  key: string;
  label: string;
  stack: string;
  google?: string;
}

export const FONTS: FontOption[] = [
  { key: "inter", label: "Inter", stack: "'Inter', 'Inter Variable', system-ui, sans-serif", google: "Inter:wght@300..800" },
  { key: "system", label: "System UI", stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { key: "dm-sans", label: "DM Sans", stack: "'DM Sans', system-ui, sans-serif", google: "DM+Sans:wght@300..800" },
  { key: "space-grotesk", label: "Space Grotesk", stack: "'Space Grotesk', system-ui, sans-serif", google: "Space+Grotesk:wght@300..700" },
  { key: "poppins", label: "Poppins", stack: "'Poppins', system-ui, sans-serif", google: "Poppins:wght@300;400;500;600;700" },
  { key: "playfair", label: "Playfair Display", stack: "'Playfair Display', Georgia, serif", google: "Playfair+Display:wght@400..800" },
  { key: "serif", label: "Georgia", stack: "Georgia, 'Times New Roman', serif" },
  { key: "mono", label: "JetBrains Mono", stack: "'JetBrains Mono', ui-monospace, monospace", google: "JetBrains+Mono:wght@400..700" },
];

export function fontStack(key: string | undefined): string | undefined {
  if (!key) return undefined;
  return FONTS.find((f) => f.key === key)?.stack ?? key;
}

/** Merges style objects, ignoring undefined values. */
export function mergeStyles(...layers: (StyleProps | undefined)[]): StyleProps {
  const out: Record<string, unknown> = {};
  for (const l of layers) {
    if (!l) continue;
    for (const [k, v] of Object.entries(l)) if (v !== undefined) out[k] = v;
  }
  return out as StyleProps;
}

export function mergeLayers(...all: (StyleLayers | undefined)[]): StyleLayers {
  const out: StyleLayers = {};
  for (const l of all) {
    if (!l) continue;
    for (const key of Object.keys(l) as StyleLayer[]) out[key] = mergeStyles(out[key], l[key]);
  }
  return out;
}

/** Cascaded style of an element at a breakpoint (desktop-first). */
export function styleAt(el: ElementNode, bp: Breakpoint, graph?: StyleLayers): StyleProps {
  const layers: (StyleProps | undefined)[] = [el.style, graph?.base];
  if (bp !== "desktop") layers.push(el.responsive.tablet, graph?.tablet);
  if (bp === "mobile") layers.push(el.responsive.mobile, graph?.mobile);
  return mergeStyles(...layers);
}

/** Layer for an edit target. */
export function layerFor(bp: Breakpoint, hover: boolean): StyleLayer {
  if (hover) return "hover";
  return bp === "desktop" ? "base" : bp;
}

export function readLayer(el: ElementNode, layer: StyleLayer): StyleProps | undefined {
  if (layer === "base") return el.style;
  if (layer === "hover") return el.hover;
  return el.responsive[layer];
}

export interface DeclContext {
  type: ElementType;
  parentDisplay: DisplayMode | null;
  assetUrl: (ref: string) => string;
  /** Some child is pinned/anchored: this container must be their positioning context. */
  positionedChildren?: boolean;
  /** When rendering in the editor, viewport units are resolved against the artboard. */
  viewport?: { width: number; height: number };
}

const CONTAINER_DISPLAY: Record<DisplayMode, string> = { free: "block", block: "block", flex: "flex", grid: "grid" };

const isContainer = (t: ElementType) =>
  t === "page" || t === "section" || t === "container" || t === "flex" || t === "grid" || t === "stack";

function px(n: number | undefined): string | undefined {
  return n === undefined ? undefined : `${round(n)}px`;
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function box(t?: number | "auto", r?: number | "auto", b?: number | "auto", l?: number | "auto"): string | undefined {
  if (t === undefined && r === undefined && b === undefined && l === undefined) return undefined;
  const f = (v?: number | "auto") => (v === "auto" ? "auto" : v ? `${round(v)}px` : "0");
  const [a, bb, c, d] = [f(t), f(r), f(b), f(l)];
  if (a === bb && bb === c && c === d) return a;
  if (a === c && bb === d) return `${a} ${bb}`;
  return `${a} ${bb} ${c} ${d}`;
}

export function computeDecls(s: StyleProps, ctx: DeclContext): Decls {
  const d: Decls = {};
  const set = (k: string, v: string | number | undefined) => {
    if (v !== undefined && v !== "") d[k] = String(v);
  };
  const len = (v: string | undefined) => {
    if (v === undefined || !ctx.viewport) return v;
    const m = /^(-?[\d.]+)(vw|vh)$/.exec(v.trim());
    if (!m) return v;
    const base = m[2] === "vw" ? ctx.viewport.width : ctx.viewport.height;
    return `${round((parseFloat(m[1]) * base) / 100)}px`;
  };
  const container = isContainer(ctx.type);
  // Positioned = taken out of flow: children of a free parent, pinned or anchored elements.
  const anchor = isAnchored(s.anchor) ? s.anchor : null;
  const inFree = ctx.parentDisplay !== null && (ctx.parentDisplay === "free" || !!s.pinned || !!anchor);

  if (inFree) {
    set("position", "absolute");
    if (anchor) {
      const row = anchor[0];
      const col = anchor[1];
      if (col === "l") set("left", "0");
      else if (col === "c") set("left", "50%");
      else set("right", "0");
      if (row === "t") set("top", "0");
      else if (row === "m") set("top", "50%");
      else set("bottom", "0");
      if (col === "c" || row === "m") set("translate", `${col === "c" ? "-50%" : "0"} ${row === "m" ? "-50%" : "0"}`);
    } else {
      set("left", px(s.x ?? 0));
      set("top", px(s.y ?? 0));
    }
  } else if (container && (s.display === "free" || ctx.positionedChildren)) {
    set("position", "relative");
  }

  if (s.hidden) set("display", "none");
  else if (container && s.display) set("display", CONTAINER_DISPLAY[s.display]);

  // Layout properties are kept even when hidden so the element lays out
  // correctly when an interaction shows it again.
  if (container) {
    if (s.display === "flex") {
      set("flex-direction", s.flexDirection);
      set("flex-wrap", s.flexWrap);
      set("justify-content", s.justifyContent);
      set("align-items", s.alignItems);
      set("gap", px(s.gap));
    } else if (s.display === "grid") {
      set("grid-template-columns", s.gridColumns);
      set("grid-template-rows", s.gridRows);
      set("justify-items", s.justifyContent);
      set("align-items", s.alignItems);
      set("gap", px(s.gap));
    }
  }

  set("z-index", s.zIndex);
  set("width", len(s.width));
  set("height", len(s.height));
  set("min-width", len(s.minWidth));
  set("min-height", len(s.minHeight));
  set("max-width", len(s.maxWidth));
  set("max-height", len(s.maxHeight));
  if (!inFree) {
    set("flex-grow", s.flexGrow);
    set("align-self", s.alignSelf);
  }

  set("padding", box(s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft));
  if (!inFree) set("margin", box(s.marginTop, s.marginRight, s.marginBottom, s.marginLeft));

  set("background-color", s.backgroundColor);
  if (s.backgroundImage) {
    set("background-image", `url("${ctx.assetUrl(s.backgroundImage)}")`);
    set("background-size", s.backgroundSize ?? "cover");
    set("background-position", s.backgroundPosition ?? "center");
    set("background-repeat", "no-repeat");
  }

  if (s.borderStyle === "none") set("border", "none");
  else if (s.borderStyle || s.borderWidth !== undefined || s.borderColor) {
    set("border", `${round(s.borderWidth ?? 1)}px ${s.borderStyle ?? "solid"} ${s.borderColor ?? "currentColor"}`);
  }
  set("border-radius", px(s.borderRadius));

  set("font-family", fontStack(s.fontFamily));
  set("font-size", px(s.fontSize));
  set("font-weight", s.fontWeight);
  set("line-height", s.lineHeight);
  set("letter-spacing", s.letterSpacing !== undefined ? `${round(s.letterSpacing)}px` : undefined);
  set("color", s.color);
  set("text-align", s.textAlign);
  set("text-transform", s.textTransform);
  set("font-style", s.fontStyle);
  set("text-decoration", s.textDecoration);

  set("opacity", s.opacity);
  set("box-shadow", s.boxShadow);
  set("overflow", s.overflow);
  set("cursor", s.cursor);
  if (ctx.type === "image" || ctx.type === "video") set("object-fit", s.objectFit);
  set("transition", s.transition);
  return d;
}

/** The display an element has when no display declaration applies (base stylesheet + UA). */
export function naturalDisplay(type: ElementType): string {
  if (type === "button") return "inline-flex";
  if (type === "link") return "inline";
  if (type === "audio") return "inline-block";
  return "block";
}

const NATURAL: Record<string, string> = { position: "static", left: "auto", top: "auto", right: "auto", bottom: "auto", translate: "none", "z-index": "auto" };

/**
 * Declarations to go from `prev` to `next`. Removed properties are reset to
 * their natural value (`unset` would skip the base stylesheet, e.g. turning a
 * button inline).
 */
export function diffDecls(prev: Decls, next: Decls, type?: ElementType): Decls {
  const out: Decls = {};
  for (const [k, v] of Object.entries(next)) if (prev[k] !== v) out[k] = v;
  for (const k of Object.keys(prev)) {
    if (k in next) continue;
    out[k] = k === "display" && type ? naturalDisplay(type) : NATURAL[k] ?? "unset";
  }
  return out;
}

/** kebab-case declarations → React style object. */
export function declsToReact(d: Decls): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) {
    out[k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  }
  return out;
}

export function declsToCss(d: Decls, indent = "  "): string {
  return Object.entries(d)
    .map(([k, v]) => `${indent}${k}: ${v};`)
    .join("\n");
}

/** Whether any child of an element is taken out of flow (pinned or anchored) at a breakpoint. */
export function hasPositionedChildren(
  el: ElementNode,
  elements: Record<string, ElementNode>,
  bp: Breakpoint,
  graphStyle: (id: string) => StyleLayers | undefined,
): boolean {
  return el.children.some((c) => {
    const ch = elements[c];
    if (!ch) return false;
    const st = styleAt(ch, bp, graphStyle(c));
    return !!st.pinned || isAnchored(st.anchor);
  });
}

/** Resolved display mode of a container at a breakpoint (null for non-containers). */
export function displayOf(el: ElementNode | undefined, bp: Breakpoint, graph?: StyleLayers): DisplayMode | null {
  if (!el || !isContainer(el.type)) return null;
  return styleAt(el, bp, graph).display ?? "block";
}
