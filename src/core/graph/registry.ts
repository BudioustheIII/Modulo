/**
 * Node definitions. Each node is a small pure function: inputs → outputs.
 * Static nodes are evaluated in the editor (styles, text, images); runtime
 * nodes (events, actions, logic) compile into a program executed by the
 * exported site's runtime.
 */
import { FONTS, mergeLayers, mergeStyles, type StyleLayers } from "../codegen/style";
import { isContainerType, TEXT_TYPES, type StyleProps } from "../model/types";
import type { Control, NodeDef, SelectOption, SocketDef } from "./types";

const opts = (...pairs: [string, string][]): SelectOption[] => pairs.map(([value, label]) => ({ value, label }));
const UNSET = { value: "", label: "—" };
const num = (extra: Partial<Extract<Control, { kind: "number" }>> = {}): Control => ({ kind: "number", ...extra });
const sel = (options: SelectOption[]): Control => ({ kind: "select", options });

/** Removes undefined / empty / NaN values. */
function clean(o: Record<string, unknown>): StyleProps {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === "") continue;
    if (typeof v === "number" && Number.isNaN(v)) continue;
    out[k] = v;
  }
  return out as StyleProps;
}

const style = (s: Record<string, unknown>) => ({ style: { base: clean(s) } });

function toLength(v: unknown): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const s = String(v).trim();
  return /^-?[\d.]+$/.test(s) ? `${s}px` : s;
}

function n(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const x = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(x) ? x : undefined;
}

const SHADOWS: Record<string, string> = {
  sm: "0 1px 2px rgba(0,0,0,0.08)",
  md: "0 4px 12px rgba(0,0,0,0.10)",
  lg: "0 12px 32px rgba(0,0,0,0.14)",
  xl: "0 24px 64px rgba(0,0,0,0.20)",
};

function hexToRgba(color: string, alpha: number): string {
  const m = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const int = parseInt(h, 16);
  return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${Math.max(0, Math.min(1, alpha))})`;
}

const trigIn: SocketDef = { id: "trigger", label: "Trigger", type: "trigger", multi: true };
const thenOut: SocketDef = { id: "then", label: "Then", type: "trigger" };
const targetIn: SocketDef = { id: "target", label: "Target", type: "element" };

const elementInputs = (type: string | undefined): SocketDef[] => {
  const list: SocketDef[] = [{ id: "style", label: "Style", type: "style", multi: true }];
  if (type && TEXT_TYPES.has(type as never)) list.push({ id: "text", label: "Text", type: "text" });
  if (type === "image" || type === "video" || type === "audio" || type === "embed")
    list.push({ id: "image", label: "Source", type: "image" });
  if (type === "link" || type === "button") list.push({ id: "link", label: "Link URL", type: "text" });
  list.push({ id: "visible", label: "Visible", type: "boolean" });
  return list;
};

export const NODE_DEFS: NodeDef[] = [
  // ───────────────────────────── Elements
  {
    type: "element",
    label: "Element",
    category: "elements",
    description: "References an element on the canvas. Connect styles, text and sources to drive it.",
    reference: true,
    inputs: elementInputs("text"),
    dynamicInputs: (node, project) => elementInputs(node.elementId ? project.elements[node.elementId]?.type : undefined),
    outputs: [
      { id: "element", label: "Element", type: "element" },
      { id: "text", label: "Text", type: "text" },
    ],
    compute: (ctx) => {
      const el = ctx.node.elementId ? ctx.project.elements[ctx.node.elementId] : undefined;
      return { element: el?.id, text: el?.props.text ?? "" };
    },
    width: 200,
  },
  // ───────────────────────────── Containers
  {
    type: "container",
    label: "Container",
    category: "containers",
    description: "References a container. Elements connected to Children are moved inside it, in order.",
    reference: true,
    inputs: [
      { id: "children", label: "Children", type: "element", multi: true, structural: true },
      { id: "style", label: "Style", type: "style", multi: true },
      { id: "visible", label: "Visible", type: "boolean" },
    ],
    outputs: [{ id: "element", label: "Element", type: "element" }],
    compute: (ctx) => ({ element: ctx.node.elementId }),
    width: 200,
  },
  // ───────────────────────────── Layout
  {
    type: "layout.flex",
    label: "Flex Layout",
    category: "layout",
    description: "Lays children out in a row or column.",
    inputs: [
      { id: "gap", label: "Gap", type: "number", control: num({ min: 0, unit: "px" }) },
    ],
    params: [
      { id: "direction", label: "Direction", control: sel(opts(["row", "Row"], ["column", "Column"], ["row-reverse", "Row reverse"], ["column-reverse", "Column reverse"])), default: "row" },
      { id: "justify", label: "Justify", control: sel([UNSET, ...opts(["flex-start", "Start"], ["center", "Center"], ["flex-end", "End"], ["space-between", "Space between"], ["space-around", "Space around"])]), default: "" },
      { id: "align", label: "Align", control: sel([UNSET, ...opts(["stretch", "Stretch"], ["flex-start", "Start"], ["center", "Center"], ["flex-end", "End"])]), default: "" },
      { id: "wrap", label: "Wrap", control: sel(opts(["nowrap", "No wrap"], ["wrap", "Wrap"])), default: "nowrap" },
    ],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) =>
      style({
        display: "flex",
        flexDirection: c.param("direction"),
        justifyContent: c.param("justify"),
        alignItems: c.param("align"),
        flexWrap: c.param("wrap"),
        gap: n(c.input("gap")),
      }),
  },
  {
    type: "layout.grid",
    label: "Grid Layout",
    category: "layout",
    description: "Arranges children in equal columns.",
    inputs: [
      { id: "columns", label: "Columns", type: "number", control: num({ min: 1, max: 12, step: 1 }), default: 3 },
      { id: "gap", label: "Gap", type: "number", control: num({ min: 0, unit: "px" }), default: 16 },
    ],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => {
      const cols = Math.max(1, Math.round(n(c.input("columns")) ?? 3));
      return style({ display: "grid", gridColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: n(c.input("gap")) });
    },
  },
  {
    type: "layout.size",
    label: "Size",
    category: "layout",
    description: "Width and height. Numbers are pixels; also accepts %, vw, auto.",
    inputs: [
      { id: "width", label: "Width", type: "text", control: { kind: "text", placeholder: "auto" } },
      { id: "height", label: "Height", type: "text", control: { kind: "text", placeholder: "auto" } },
      { id: "maxWidth", label: "Max width", type: "text", control: { kind: "text", placeholder: "none" } },
    ],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) =>
      style({ width: toLength(c.input("width")), height: toLength(c.input("height")), maxWidth: toLength(c.input("maxWidth")) }),
  },
  {
    type: "layout.spacing",
    label: "Spacing",
    category: "layout",
    description: "Padding and margin in pixels. Axis values override the overall value.",
    inputs: [
      { id: "padding", label: "Padding", type: "number", control: num({ min: 0, unit: "px" }) },
      { id: "paddingX", label: "Padding X", type: "number", control: num({ min: 0, unit: "px" }) },
      { id: "paddingY", label: "Padding Y", type: "number", control: num({ min: 0, unit: "px" }) },
      { id: "margin", label: "Margin", type: "number", control: num({ unit: "px" }) },
    ],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => {
      const p = n(c.input("padding"));
      const px = n(c.input("paddingX")) ?? p;
      const py = n(c.input("paddingY")) ?? p;
      const m = n(c.input("margin"));
      return style({
        paddingTop: py,
        paddingBottom: py,
        paddingLeft: px,
        paddingRight: px,
        marginTop: m,
        marginBottom: m,
        marginLeft: m,
        marginRight: m,
      });
    },
  },
  {
    type: "layout.position",
    label: "Position",
    category: "layout",
    description: "Position inside a free-layout parent, and stacking order.",
    inputs: [
      { id: "x", label: "X", type: "number", control: num({ unit: "px" }) },
      { id: "y", label: "Y", type: "number", control: num({ unit: "px" }) },
      { id: "z", label: "Z index", type: "number", control: num({ step: 1 }) },
    ],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => style({ x: n(c.input("x")), y: n(c.input("y")), zIndex: n(c.input("z")) }),
  },
  // ───────────────────────────── Styling
  {
    type: "style.background",
    label: "Background",
    category: "styling",
    description: "Background color and image.",
    inputs: [
      { id: "color", label: "Color", type: "color", control: { kind: "color" } },
      { id: "image", label: "Image", type: "image" },
    ],
    params: [{ id: "size", label: "Fit", control: sel(opts(["cover", "Cover"], ["contain", "Contain"], ["auto", "Original"])), default: "cover" }],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) =>
      style({ backgroundColor: c.input("color"), backgroundImage: c.input("image"), backgroundSize: c.input("image") ? c.param("size") : undefined }),
  },
  {
    type: "style.border",
    label: "Border",
    category: "styling",
    description: "Border and corner radius.",
    inputs: [
      { id: "width", label: "Width", type: "number", control: num({ min: 0, unit: "px" }) },
      { id: "color", label: "Color", type: "color", control: { kind: "color" } },
      { id: "radius", label: "Radius", type: "number", control: num({ min: 0, unit: "px" }) },
    ],
    params: [{ id: "style", label: "Style", control: sel([UNSET, ...opts(["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["none", "None"])]), default: "" }],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => {
      const w = n(c.input("width"));
      const color = c.input<string>("color");
      return style({
        borderWidth: w,
        borderColor: color,
        borderStyle: c.param("style") || (w !== undefined || color ? "solid" : undefined),
        borderRadius: n(c.input("radius")),
      });
    },
  },
  {
    type: "style.typography",
    label: "Typography",
    category: "styling",
    description: "Font, size, weight and color of text.",
    inputs: [
      { id: "size", label: "Size", type: "number", control: num({ min: 1, unit: "px" }) },
      { id: "color", label: "Color", type: "color", control: { kind: "color" } },
      { id: "lineHeight", label: "Line height", type: "number", control: num({ min: 0, step: 0.05 }) },
      { id: "letterSpacing", label: "Tracking", type: "number", control: num({ step: 0.1, unit: "px" }) },
    ],
    params: [
      { id: "font", label: "Font", control: sel([UNSET, ...FONTS.map((f) => ({ value: f.key, label: f.label }))]), default: "" },
      { id: "weight", label: "Weight", control: sel([UNSET, ...opts(["300", "Light"], ["400", "Regular"], ["500", "Medium"], ["600", "Semibold"], ["700", "Bold"], ["800", "Extra bold"])]), default: "" },
      { id: "align", label: "Align", control: sel([UNSET, ...opts(["left", "Left"], ["center", "Center"], ["right", "Right"], ["justify", "Justify"])]), default: "" },
      { id: "transform", label: "Case", control: sel([UNSET, ...opts(["none", "None"], ["uppercase", "Upper"], ["lowercase", "Lower"], ["capitalize", "Title"])]), default: "" },
    ],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) =>
      style({
        fontFamily: c.param("font"),
        fontSize: n(c.input("size")),
        fontWeight: n(c.param("weight")),
        color: c.input("color"),
        lineHeight: n(c.input("lineHeight")),
        letterSpacing: n(c.input("letterSpacing")),
        textAlign: c.param("align"),
        textTransform: c.param("transform"),
      }),
  },
  {
    type: "style.effects",
    label: "Effects",
    category: "styling",
    description: "Opacity, shadow, cursor and transitions.",
    inputs: [{ id: "opacity", label: "Opacity", type: "number", control: num({ min: 0, max: 1, step: 0.05 }) }],
    params: [
      { id: "shadow", label: "Shadow", control: sel([UNSET, ...opts(["none", "None"], ["sm", "Small"], ["md", "Medium"], ["lg", "Large"], ["xl", "Extra large"])]), default: "" },
      { id: "cursor", label: "Cursor", control: sel([UNSET, ...opts(["pointer", "Pointer"], ["default", "Default"], ["text", "Text"])]), default: "" },
      { id: "transition", label: "Transition", control: sel([UNSET, ...opts(["all 0.15s ease", "Fast"], ["all 0.3s ease", "Smooth"], ["all 0.6s cubic-bezier(.2,.8,.2,1)", "Slow"])]), default: "" },
    ],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => {
      const sh = c.param<string>("shadow");
      return style({
        opacity: n(c.input("opacity")),
        boxShadow: sh ? (sh === "none" ? "none" : SHADOWS[sh]) : undefined,
        cursor: c.param("cursor"),
        transition: c.param("transition"),
      });
    },
  },
  {
    type: "style.merge",
    label: "Merge Styles",
    category: "styling",
    description: "Combines several styles. Later connections win.",
    inputs: [{ id: "styles", label: "Styles", type: "style", multi: true }],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => ({ style: mergeLayers(...c.inputs<StyleLayers>("styles")) }),
  },
  {
    type: "style.hover",
    label: "Hover State",
    category: "styling",
    description: "Applies the incoming style only while the pointer is over the element.",
    inputs: [{ id: "style", label: "Style", type: "style" }],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => {
      const s = c.input<StyleLayers>("style") ?? {};
      return { style: { hover: mergeStyles(s.base, s.hover) } };
    },
  },
  {
    type: "style.responsive",
    label: "Responsive",
    category: "styling",
    description: "Applies the incoming style only at a breakpoint (and smaller).",
    inputs: [{ id: "style", label: "Style", type: "style" }],
    params: [{ id: "breakpoint", label: "At", control: sel(opts(["tablet", "Tablet"], ["mobile", "Mobile"])), default: "mobile" }],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => {
      const s = c.input<StyleLayers>("style") ?? {};
      const bp = c.param<string>("breakpoint") === "tablet" ? "tablet" : "mobile";
      return { style: { [bp]: mergeStyles(s.base, s[bp]) } };
    },
  },
  {
    type: "value.color",
    label: "Color",
    category: "styling",
    description: "A color value.",
    inputs: [],
    params: [{ id: "color", label: "Color", control: { kind: "color" }, default: "#5b6cff" }],
    outputs: [{ id: "color", label: "Color", type: "color" }],
    compute: (c) => ({ color: c.param("color") }),
  },
  {
    type: "value.alpha",
    label: "Color Opacity",
    category: "styling",
    description: "Sets the transparency of a hex color.",
    inputs: [
      { id: "color", label: "Color", type: "color", control: { kind: "color" }, default: "#000000" },
      { id: "alpha", label: "Alpha", type: "number", control: num({ min: 0, max: 1, step: 0.05 }), default: 0.5 },
    ],
    outputs: [{ id: "color", label: "Color", type: "color" }],
    compute: (c) => ({ color: hexToRgba(c.input<string>("color") ?? "#000000", n(c.input("alpha")) ?? 1) }),
  },
  // ───────────────────────────── Text
  {
    type: "text.value",
    label: "Text",
    category: "text",
    description: "Provides text content.",
    inputs: [],
    params: [{ id: "text", label: "Text", control: { kind: "textarea", placeholder: "Type text…" }, default: "Hello world" }],
    outputs: [{ id: "text", label: "Text", type: "text" }],
    compute: (c) => ({ text: c.param("text") ?? "" }),
  },
  {
    type: "text.join",
    label: "Join Text",
    category: "text",
    description: "Joins two pieces of text with a separator.",
    inputs: [
      { id: "a", label: "A", type: "text", control: { kind: "text" } },
      { id: "b", label: "B", type: "text", control: { kind: "text" } },
      { id: "sep", label: "Separator", type: "text", control: { kind: "text", placeholder: "none" }, default: " " },
    ],
    outputs: [{ id: "text", label: "Text", type: "text" }],
    compute: (c) => ({ text: [c.input("a") ?? "", c.input("b") ?? ""].filter((x) => x !== "").join(String(c.input("sep") ?? "")) }),
  },
  {
    type: "text.case",
    label: "Text Case",
    category: "text",
    description: "Changes letter case.",
    inputs: [{ id: "text", label: "Text", type: "text", control: { kind: "text" } }],
    params: [{ id: "mode", label: "Case", control: sel(opts(["upper", "UPPER"], ["lower", "lower"], ["title", "Title Case"])), default: "upper" }],
    outputs: [{ id: "text", label: "Text", type: "text" }],
    compute: (c) => {
      const t = String(c.input("text") ?? "");
      const mode = c.param<string>("mode");
      const out =
        mode === "upper" ? t.toUpperCase() : mode === "lower" ? t.toLowerCase() : t.replace(/\b\w/g, (ch) => ch.toUpperCase());
      return { text: out };
    },
  },
  {
    type: "text.number",
    label: "Format Number",
    category: "text",
    description: "Turns a number into text with a prefix and suffix.",
    inputs: [
      { id: "value", label: "Value", type: "number", control: num(), default: 0 },
      { id: "prefix", label: "Prefix", type: "text", control: { kind: "text" } },
      { id: "suffix", label: "Suffix", type: "text", control: { kind: "text" } },
    ],
    params: [{ id: "decimals", label: "Decimals", control: num({ min: 0, max: 6, step: 1 }), default: 0 }],
    outputs: [{ id: "text", label: "Text", type: "text" }],
    compute: (c) => {
      const v = n(c.input("value")) ?? 0;
      const d = Math.max(0, Math.min(6, Math.round(n(c.param("decimals")) ?? 0)));
      return { text: `${c.input("prefix") ?? ""}${v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}${c.input("suffix") ?? ""}` };
    },
  },
  // ───────────────────────────── Images
  {
    type: "image.source",
    label: "Image",
    category: "images",
    description: "An image from the project assets or a URL.",
    inputs: [],
    params: [{ id: "src", label: "Source", control: { kind: "image" }, default: "" }],
    outputs: [{ id: "image", label: "Image", type: "image" }],
    compute: (c) => ({ image: c.param("src") || undefined }),
  },
  {
    type: "image.fit",
    label: "Image Fit",
    category: "images",
    description: "How an image or video fills its box, and its corner radius.",
    inputs: [{ id: "radius", label: "Radius", type: "number", control: num({ min: 0, unit: "px" }) }],
    params: [{ id: "fit", label: "Fit", control: sel(opts(["cover", "Cover"], ["contain", "Contain"], ["fill", "Stretch"])), default: "cover" }],
    outputs: [{ id: "style", label: "Style", type: "style" }],
    compute: (c) => style({ objectFit: c.param("fit"), borderRadius: n(c.input("radius")), overflow: "hidden" }),
  },
  // ───────────────────────────── Interactions
  {
    type: "event.click",
    label: "On Click",
    category: "interactions",
    description: "Fires when the element is clicked.",
    inputs: [{ id: "element", label: "Element", type: "element" }],
    outputs: [{ id: "trigger", label: "Trigger", type: "trigger" }],
    events: (c) => [{ on: "click", el: c.input<string>("element"), output: "trigger" }],
  },
  {
    type: "event.hover",
    label: "On Hover",
    category: "interactions",
    description: "Fires when the pointer enters and leaves the element.",
    inputs: [{ id: "element", label: "Element", type: "element" }],
    outputs: [
      { id: "enter", label: "Enter", type: "trigger" },
      { id: "leave", label: "Leave", type: "trigger" },
    ],
    events: (c) => [
      { on: "mouseenter", el: c.input<string>("element"), output: "enter" },
      { on: "mouseleave", el: c.input<string>("element"), output: "leave" },
    ],
  },
  {
    type: "event.load",
    label: "On Page Load",
    category: "interactions",
    description: "Fires once when the page has loaded.",
    inputs: [],
    outputs: [{ id: "trigger", label: "Trigger", type: "trigger" }],
    events: () => [{ on: "load", output: "trigger" }],
  },
  {
    type: "event.inview",
    label: "On Scroll Into View",
    category: "interactions",
    description: "Fires when the element scrolls into the viewport.",
    inputs: [{ id: "element", label: "Element", type: "element" }],
    params: [{ id: "once", label: "Only once", control: { kind: "toggle" }, default: true }],
    outputs: [{ id: "trigger", label: "Trigger", type: "trigger" }],
    events: (c) => [{ on: "inview", el: c.input<string>("element"), once: c.param<boolean>("once") !== false, output: "trigger" }],
  },
  {
    type: "action.visibility",
    label: "Set Visibility",
    category: "interactions",
    description: "Shows, hides or toggles an element.",
    inputs: [trigIn, targetIn],
    params: [{ id: "mode", label: "Mode", control: sel(opts(["toggle", "Toggle"], ["show", "Show"], ["hide", "Hide"])), default: "toggle" }],
    outputs: [thenOut],
    action: (c) => {
      const el = c.input<string>("target");
      return el ? { type: "visibility", el, mode: (c.param<string>("mode") ?? "toggle") as "toggle" } : null;
    },
  },
  {
    type: "action.style",
    label: "Toggle Style",
    category: "interactions",
    description: "Adds, removes or toggles a style on an element.",
    inputs: [trigIn, targetIn, { id: "style", label: "Style", type: "style", multi: true }],
    params: [{ id: "mode", label: "Mode", control: sel(opts(["toggle", "Toggle"], ["add", "Add"], ["remove", "Remove"])), default: "toggle" }],
    outputs: [thenOut],
    action: (c) => {
      const el = c.input<string>("target");
      return el ? { type: "class", el, cls: `mx-${c.node.id}`, mode: (c.param<string>("mode") ?? "toggle") as "toggle" } : null;
    },
  },
  {
    type: "action.setText",
    label: "Set Text",
    category: "interactions",
    description: "Replaces the text of an element.",
    inputs: [trigIn, targetIn, { id: "text", label: "Text", type: "text", control: { kind: "text" }, default: "" }],
    outputs: [thenOut],
    action: (c) => {
      const el = c.input<string>("target");
      return el ? { type: "setText", el, text: String(c.input("text") ?? "") } : null;
    },
  },
  {
    type: "action.openUrl",
    label: "Open URL",
    category: "interactions",
    description: "Navigates to a URL.",
    inputs: [trigIn, { id: "url", label: "URL", type: "text", control: { kind: "text", placeholder: "https://" }, default: "" }],
    params: [{ id: "newTab", label: "New tab", control: { kind: "toggle" }, default: false }],
    outputs: [thenOut],
    action: (c) => {
      const url = String(c.input("url") ?? "").trim();
      return url ? { type: "openUrl", url, newTab: !!c.param("newTab") } : null;
    },
  },
  {
    type: "action.scrollTo",
    label: "Scroll To",
    category: "interactions",
    description: "Smoothly scrolls an element into view.",
    inputs: [trigIn, targetIn],
    outputs: [thenOut],
    action: (c) => {
      const el = c.input<string>("target");
      return el ? { type: "scrollTo", el } : null;
    },
  },
  // ───────────────────────────── Logic
  {
    type: "logic.variable",
    label: "Variable",
    category: "logic",
    description: "A named on/off state, changed by Set Variable.",
    inputs: [],
    params: [
      { id: "name", label: "Name", control: { kind: "text" }, default: "open" },
      { id: "initial", label: "Initially on", control: { kind: "toggle" }, default: false },
    ],
    outputs: [{ id: "value", label: "Value", type: "boolean" }],
    expr: (c) => ({ op: "var", name: String(c.param("name") || "state") }),
  },
  {
    type: "logic.setVariable",
    label: "Set Variable",
    category: "logic",
    description: "Turns a variable on, off, or flips it.",
    inputs: [trigIn],
    params: [
      { id: "name", label: "Name", control: { kind: "text" }, default: "open" },
      { id: "mode", label: "Set to", control: sel(opts(["toggle", "Toggle"], ["true", "On"], ["false", "Off"])), default: "toggle" },
    ],
    outputs: [thenOut],
    action: (c) => ({ type: "setVar", name: String(c.param("name") || "state"), mode: (c.param<string>("mode") ?? "toggle") as "toggle" }),
  },
  {
    type: "logic.branch",
    label: "Branch",
    category: "logic",
    description: "Continues through True or False depending on a condition.",
    inputs: [trigIn, { id: "condition", label: "Condition", type: "boolean", control: { kind: "toggle" }, default: true }],
    outputs: [
      { id: "true", label: "True", type: "trigger" },
      { id: "false", label: "False", type: "trigger" },
    ],
    action: (c) => ({ type: "branch", cond: c.expr("condition") }),
  },
  {
    type: "logic.boolean",
    label: "Boolean Math",
    category: "logic",
    description: "Combines two conditions.",
    inputs: [
      { id: "a", label: "A", type: "boolean", control: { kind: "toggle" }, default: false },
      { id: "b", label: "B", type: "boolean", control: { kind: "toggle" }, default: false },
    ],
    params: [{ id: "op", label: "Operation", control: sel(opts(["and", "And"], ["or", "Or"], ["xor", "Exclusive or"])), default: "and" }],
    outputs: [{ id: "value", label: "Value", type: "boolean" }],
    expr: (c) => ({ op: (c.param<string>("op") ?? "and") as "and", a: c.expr("a"), b: c.expr("b") }),
  },
  {
    type: "logic.not",
    label: "Not",
    category: "logic",
    description: "Inverts a condition.",
    inputs: [{ id: "a", label: "Value", type: "boolean", control: { kind: "toggle" }, default: false }],
    outputs: [{ id: "value", label: "Value", type: "boolean" }],
    expr: (c) => ({ op: "not", a: c.expr("a") }),
  },
  {
    type: "logic.viewport",
    label: "Viewport Width",
    category: "logic",
    description: "True when the browser window is narrower or wider than a width.",
    inputs: [{ id: "width", label: "Width", type: "number", control: num({ min: 0, unit: "px" }), default: 768 }],
    params: [{ id: "cmp", label: "When", control: sel(opts(["below", "Below"], ["above", "Above"])), default: "below" }],
    outputs: [{ id: "value", label: "Value", type: "boolean" }],
    expr: (c) => ({ op: "viewport", cmp: (c.param<string>("cmp") ?? "below") as "below", w: n(c.input("width")) ?? 768 }),
  },
  {
    type: "logic.visible",
    label: "Is Visible",
    category: "logic",
    description: "True when an element is currently displayed.",
    inputs: [{ id: "element", label: "Element", type: "element" }],
    outputs: [{ id: "value", label: "Value", type: "boolean" }],
    expr: (c) => {
      const el = c.input<string>("element");
      return el ? { op: "visible", el } : { op: "const", v: false };
    },
  },
  {
    type: "logic.delay",
    label: "Delay",
    category: "logic",
    description: "Waits before continuing.",
    inputs: [trigIn, { id: "ms", label: "Milliseconds", type: "number", control: num({ min: 0, step: 50 }), default: 300 }],
    outputs: [thenOut],
    action: (c) => ({ type: "delay", ms: Math.max(0, n(c.input("ms")) ?? 0) }),
  },
  {
    type: "value.number",
    label: "Number",
    category: "logic",
    description: "A number value.",
    inputs: [],
    params: [{ id: "value", label: "Value", control: num(), default: 16 }],
    outputs: [{ id: "value", label: "Value", type: "number" }],
    compute: (c) => ({ value: n(c.param("value")) ?? 0 }),
  },
  {
    type: "value.math",
    label: "Math",
    category: "logic",
    description: "Arithmetic on two numbers.",
    inputs: [
      { id: "a", label: "A", type: "number", control: num(), default: 0 },
      { id: "b", label: "B", type: "number", control: num(), default: 0 },
    ],
    params: [{ id: "op", label: "Operation", control: sel(opts(["add", "Add"], ["sub", "Subtract"], ["mul", "Multiply"], ["div", "Divide"], ["min", "Minimum"], ["max", "Maximum"])), default: "add" }],
    outputs: [{ id: "value", label: "Value", type: "number" }],
    compute: (c) => {
      const a = n(c.input("a")) ?? 0;
      const b = n(c.input("b")) ?? 0;
      const op = c.param<string>("op");
      const v = op === "sub" ? a - b : op === "mul" ? a * b : op === "div" ? (b === 0 ? 0 : a / b) : op === "min" ? Math.min(a, b) : op === "max" ? Math.max(a, b) : a + b;
      return { value: v };
    },
  },
];

export const NODE_MAP: Record<string, NodeDef> = Object.fromEntries(NODE_DEFS.map((d) => [d.type, d]));

export function nodeDef(type: string): NodeDef | undefined {
  return NODE_MAP[type];
}

/** Picks the reference node type for an element. */
export function referenceTypeFor(elementType: string): "element" | "container" {
  return isContainerType(elementType as never) ? "container" : "element";
}
