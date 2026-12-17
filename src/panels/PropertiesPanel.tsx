/**
 * Contextual inspector. Edits target the active breakpoint (desktop = base,
 * tablet/mobile = overrides) or the hover state. Values driven by the node
 * graph are marked and read-only here.
 */
import { useMemo } from "react";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowRight,
  Italic,
  MousePointer2,
  Network,
  Strikethrough,
  Underline,
} from "lucide-react";
import { FONTS, layerFor, mergeStyles, readLayer, styleAt, displayOf } from "@/core/codegen/style";
import { ELEMENT_LABELS } from "@/core/model/factory";
import { pinnedWidth, relativeRects } from "@/canvas/geometry";
import { ANCHOR_LABELS, isAnchored, isContainerType, TEXT_TYPES, type AnchorPoint, type ElementNode, type Project, type StyleKey, type StyleLayer, type StyleProps } from "@/core/model/types";
import { nodeDef } from "@/core/graph/registry";
import * as A from "@/store/actions";
import { graphResultOf } from "@/store/derived";
import { begin, commit, get, set, useEditor } from "@/store/editor";
import { ColorField, Field, LengthField, NumberField, Section, Segmented, SelectField, TextArea, TextField, Toggle } from "@/ui/fields";
import { Button } from "@/ui/primitives";
import { cn } from "@/ui/cn";
import { AssetPicker } from "./AssetPicker";
import { ELEMENT_ICONS } from "./icons";
import { PageInspector } from "./PageInspector";

const gesture = { onGestureStart: begin, onGestureEnd: commit };

interface Ctx {
  project: Project;
  ids: string[];
  el: ElementNode;
  layer: StyleLayer;
  /** Effective (cascaded) style at the active breakpoint / state, excluding graph overrides. */
  value: StyleProps;
  /** Keys driven by the graph on the active layer. */
  driven: Set<string>;
  parentFree: boolean;
  parentFlex: boolean;
}

function useCtx(): Ctx | null {
  const project = useEditor((s) => s.project);
  const ids = useEditor((s) => s.selection);
  const bp = useEditor((s) => s.breakpoint);
  const hover = useEditor((s) => s.hoverState);
  return useMemo(() => {
    if (!project || !ids.length) return null;
    const el = project.elements[ids[0]];
    if (!el) return null;
    const layer = layerFor(bp, hover);
    let value = styleAt(el, bp);
    if (hover) value = mergeStyles(value, el.hover);
    const g = graphResultOf(project).overrides[el.id]?.style;
    const gl = hover ? g?.hover : bp === "desktop" ? g?.base : mergeStyles(g?.base, g?.tablet, bp === "mobile" ? g?.mobile : undefined);
    const driven = new Set(Object.keys(gl ?? {}));
    const parent = el.parentId ? project.elements[el.parentId] : undefined;
    const pd = parent ? displayOf(parent, bp, graphResultOf(project).overrides[parent.id]?.style) : null;
    return { project, ids, el, layer, value, driven, parentFree: pd === "free", parentFlex: pd === "flex" };
  }, [project, ids, bp, hover]);
}

/** Field wiring for one style key. */
function useStyle<K extends StyleKey>(c: Ctx, key: K) {
  const own = readLayer(c.el, c.layer);
  const overridden = c.layer !== "base" && own !== undefined && own[key] !== undefined;
  return {
    value: c.value[key] as StyleProps[K],
    driven: c.driven.has(key),
    indicator: overridden,
    reset: () => A.resetStyle(c.ids, [key], c.layer),
    set: (v: StyleProps[K] | undefined, transient?: boolean) => A.setStyle(c.ids, { [key]: v } as Partial<StyleProps>, { transient }),
  };
}

function SF<K extends StyleKey>({
  c,
  k,
  label,
  render,
}: {
  c: Ctx;
  k: K;
  label: string;
  render: (f: ReturnType<typeof useStyle<K>>) => React.ReactNode;
}) {
  const f = useStyle(c, k);
  return (
    <Field label={label} indicator={f.indicator} onReset={f.reset} driven={f.driven}>
      <div className={cn(f.driven && "pointer-events-none opacity-60")}>{render(f)}</div>
    </Field>
  );
}

// ───────────────────────────── Sections

function ContentSection({ c }: { c: Ctx }) {
  const { el } = c;
  const p = el.props;
  const set = (patch: Partial<typeof p>) => A.setProps(el.id, patch);
  const ov = graphResultOf(c.project).overrides[el.id];
  const rows: React.ReactNode[] = [];
  if (TEXT_TYPES.has(el.type)) {
    rows.push(
      <Field key="text" label="Text" driven={ov?.text !== undefined}>
        {ov?.text !== undefined ? (
          <div className="truncate py-1 text-[11px] text-fg-muted">{ov.text}</div>
        ) : (
          <TextArea value={p.text} rows={el.type === "text" ? 4 : 2} onChange={(v) => set({ text: v })} />
        )}
      </Field>,
    );
  }
  if (el.type === "heading")
    rows.push(
      <Field key="lvl" label="Level">
        <Segmented
          value={String(p.level ?? 2)}
          options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `H${n}` }))}
          onChange={(v) => set({ level: Number(v) as 1 })}
        />
      </Field>,
    );
  if (el.type === "link" || el.type === "button") {
    rows.push(
      <Field key="href" label="Link" driven={ov?.href !== undefined}>
        <TextField value={p.href} placeholder={el.type === "button" ? "None (plain button)" : "https:// or #section"} onChange={(v) => set({ href: v })} />
      </Field>,
      <Field key="tab" label="New tab">
        <Toggle value={!!p.newTab} onChange={(v) => set({ newTab: v })} />
      </Field>,
    );
  }
  if (el.type === "image" || el.type === "video" || el.type === "audio") {
    rows.push(
      <Field key="src" label="Source" driven={ov?.src !== undefined}>
        <AssetPicker value={p.src} accept={el.type} onChange={(v) => set({ src: v ?? "" })} />
      </Field>,
    );
  }
  if (el.type === "image")
    rows.push(
      <Field key="alt" label="Alt text">
        <TextField value={p.alt} placeholder="Describe the image" onChange={(v) => set({ alt: v })} />
      </Field>,
    );
  if (el.type === "video" || el.type === "audio") {
    const flags = (el.type === "video" ? ["controls", "autoplay", "muted", "loop"] : ["controls", "autoplay", "loop"]) as ("controls" | "autoplay" | "muted" | "loop")[];
    rows.push(
      <div key="flags" className="grid grid-cols-2 gap-x-3 gap-y-1.5 pl-[80px]">
        {flags.map((f) => (
          <label key={f} className="flex items-center gap-2 text-[11px] capitalize text-fg-muted">
            <Toggle value={!!p[f]} onChange={(v) => set({ [f]: v })} />
            {f}
          </label>
        ))}
      </div>,
    );
  }
  if (el.type === "embed")
    rows.push(
      <Field key="embed" label="URL">
        <TextField value={p.src} placeholder="https://www.youtube.com/embed/…" onChange={(v) => set({ src: v.trim() })} />
      </Field>,
    );
  if (el.type === "html")
    rows.push(
      <div key="html" className="flex flex-col gap-1">
        <span className="label">HTML</span>
        <TextArea mono rows={8} value={p.html} onChange={(v) => set({ html: v })} />
      </div>,
    );
  if (el.type === "css")
    rows.push(
      <div key="css" className="flex flex-col gap-1">
        <span className="label">CSS — applies to the whole page</span>
        <TextArea mono rows={10} value={p.css} onChange={(v) => set({ css: v })} />
      </div>,
    );
  if (isContainerType(el.type) && el.type !== "page")
    rows.push(
      <Field key="tag" label="HTML tag">
        <SelectField
          value={p.tag ?? (el.type === "section" ? "section" : "div")}
          options={["div", "section", "header", "footer", "nav", "aside", "article"].map((t) => ({ value: t, label: `<${t}>` }))}
          onChange={(v) => set({ tag: v })}
        />
      </Field>,
    );
  if (!rows.length) return null;
  return <Section title="Content">{rows}</Section>;
}

function LayoutSection({ c }: { c: Ctx }) {
  if (!isContainerType(c.el.type)) return null;
  const d = c.value.display ?? "block";
  const dir = c.value.flexDirection ?? "row";
  const cols = /^repeat\((\d+)/.exec(c.value.gridColumns ?? "")?.[1];
  return (
    <Section title="Layout">
      <SF c={c} k="display" label="Children" render={(f) => (
        <Segmented
          value={f.value ?? "block"}
          options={[
            { value: "free", label: "Free", tip: "Free: drag children anywhere (absolute)" },
            { value: "block", label: "Block", tip: "Normal document flow" },
            { value: "flex", label: "Flex", tip: "Row or column" },
            { value: "grid", label: "Grid", tip: "Columns" },
          ]}
          onChange={(v) => f.set(v as never)}
        />
      )} />
      {d === "flex" && (
        <>
          <SF c={c} k="flexDirection" label="Direction" render={(f) => (
            <Segmented
              value={f.value ?? "row"}
              options={[
                { value: "row", icon: ArrowRight, tip: "Row" },
                { value: "column", icon: ArrowDown, tip: "Column" },
                { value: "row-reverse", label: "Row ←", tip: "Row reversed" },
                { value: "column-reverse", label: "Col ↑", tip: "Column reversed" },
              ]}
              onChange={(v) => f.set(v as never)}
            />
          )} />
          <SF c={c} k="justifyContent" label={dir.startsWith("row") ? "Horizontal" : "Vertical"} render={(f) => (
            <SelectField value={f.value} placeholder="Start" options={[
              { value: "flex-start", label: "Start" }, { value: "center", label: "Center" }, { value: "flex-end", label: "End" },
              { value: "space-between", label: "Space between" }, { value: "space-around", label: "Space around" }, { value: "space-evenly", label: "Space evenly" },
            ]} onChange={(v) => f.set(v)} />
          )} />
          <SF c={c} k="alignItems" label={dir.startsWith("row") ? "Vertical" : "Horizontal"} render={(f) => (
            <SelectField value={f.value} placeholder="Stretch" options={[
              { value: "stretch", label: "Stretch" }, { value: "flex-start", label: "Start" }, { value: "center", label: "Center" },
              { value: "flex-end", label: "End" }, { value: "baseline", label: "Baseline" },
            ]} onChange={(v) => f.set(v)} />
          )} />
          <SF c={c} k="flexWrap" label="Wrap" render={(f) => <Toggle value={f.value === "wrap"} onChange={(v) => f.set(v ? "wrap" : "nowrap")} />} />
        </>
      )}
      {d === "grid" && (
        <>
          <SF c={c} k="gridColumns" label="Columns" render={(f) => (
            <div className="grid grid-cols-[64px_1fr] gap-1">
              <NumberField value={cols ? Number(cols) : undefined} min={1} max={12} placeholder="—" onChange={(v) => f.set(v ? `repeat(${Math.round(v)}, minmax(0, 1fr))` : undefined)} />
              <TextField mono value={f.value} placeholder="1fr 1fr" onChange={(v) => f.set(v || undefined)} />
            </div>
          )} />
          <SF c={c} k="gridRows" label="Rows" render={(f) => <TextField mono value={f.value} placeholder="auto" onChange={(v) => f.set(v || undefined)} />} />
          <SF c={c} k="alignItems" label="Align" render={(f) => (
            <SelectField value={f.value} placeholder="Stretch" options={[
              { value: "stretch", label: "Stretch" }, { value: "start", label: "Start" }, { value: "center", label: "Center" }, { value: "end", label: "End" },
            ]} onChange={(v) => f.set(v)} />
          )} />
        </>
      )}
      {(d === "flex" || d === "grid") && (
        <SF c={c} k="gap" label="Gap" render={(f) => <NumberField value={f.value} min={0} unit="px" placeholder="0" onChange={f.set} {...gesture} />} />
      )}
    </Section>
  );
}

/** 3×3 lock picker: keeps the element at a spot of its parent however the parent resizes. */
function AnchorField({ c }: { c: Ctx }) {
  const f = useStyle(c, "anchor");
  const cur = isAnchored(f.value) ? f.value : null;
  const points: AnchorPoint[] = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];
  return (
    <Field label="Lock to" indicator={f.indicator} onReset={f.reset} driven={f.driven}>
      <div className="flex items-center gap-2">
        <div className="grid h-[42px] w-[42px] grid-cols-3 grid-rows-3 rounded-[4px] border border-line bg-white/[0.03] p-[3px]">
          {points.map((a) => (
            <button
              key={a}
              type="button"
              title={ANCHOR_LABELS[a]}
              onClick={() => f.set(cur === a ? (c.layer === "base" ? undefined : "none") : a)}
              className="flex items-center justify-center"
            >
              <span className={cn("block rounded-full transition-all", cur === a ? "h-[7px] w-[7px] bg-accent" : "h-[3px] w-[3px] bg-fg-faint hover:bg-fg")} />
            </button>
          ))}
        </div>
        <span className="text-[11px] text-fg-muted">{cur ? ANCHOR_LABELS[cur] : "None · hold J while dragging"}</span>
      </div>
    </Field>
  );
}

function SizeSection({ c }: { c: Ctx }) {
  if (c.el.type === "css") return null;
  const isRoot = c.el.id === c.project.rootId;
  const anchored = isAnchored(c.value.anchor);
  const positioned = c.parentFree || !!c.value.pinned;
  return (
    <Section title="Position & size">
      {!isRoot && !c.parentFree && (
        <Field label="Free position">
          <Toggle
            value={positioned || anchored}
            onChange={(on) => {
              if (on) {
                // Pin where it currently sits so it doesn't jump.
                const rel = relativeRects(c.ids);
                const widths = Object.fromEntries(c.ids.map((id) => [id, pinnedWidth(id, styleAt(c.project.elements[id], get().breakpoint).width)]));
                begin();
                for (const id of c.ids) {
                  const r = rel[id];
                  A.setStyle([id], {
                    pinned: true,
                    ...(r ? { x: Math.round(r.x), y: Math.round(r.y) } : {}),
                    ...(widths[id] ? { width: widths[id] } : {}),
                  });
                }
                commit();
              } else A.unpin(c.ids);
            }}
          />
        </Field>
      )}
      {!isRoot && <AnchorField c={c} />}
      {positioned && !anchored && (
        <div className="grid grid-cols-2 gap-1.5">
          <SFInline c={c} k="x" render={(f) => <NumberField label="X" value={f.value ?? 0} onChange={f.set} {...gesture} />} />
          <SFInline c={c} k="y" render={(f) => <NumberField label="Y" value={f.value ?? 0} onChange={f.set} {...gesture} />} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        <SFInline c={c} k="width" render={(f) => <LengthField label="W" value={f.value} onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="height" render={(f) => <LengthField label="H" value={f.value} onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="minWidth" render={(f) => <LengthField label="W" tip="Min width" placeholder="Min" value={f.value} onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="minHeight" render={(f) => <LengthField label="H" tip="Min height" placeholder="Min" value={f.value} onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="maxWidth" render={(f) => <LengthField label="W" tip="Max width" placeholder="Max" value={f.value} onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="maxHeight" render={(f) => <LengthField label="H" tip="Max height" placeholder="Max" value={f.value} onChange={f.set} {...gesture} />} />
      </div>
      {!isRoot && (
        <SF c={c} k="zIndex" label="Stack order" render={(f) => <NumberField value={f.value} step={1} placeholder="auto" onChange={f.set} {...gesture} />} />
      )}
      {c.parentFlex && (
        <>
          <SF c={c} k="flexGrow" label="Fill space" render={(f) => <Toggle value={(f.value ?? 0) > 0} onChange={(v) => f.set(v ? 1 : undefined)} />} />
          <SF c={c} k="alignSelf" label="Align self" render={(f) => (
            <SelectField value={f.value} placeholder="Auto" options={[
              { value: "flex-start", label: "Start" }, { value: "center", label: "Center" }, { value: "flex-end", label: "End" }, { value: "stretch", label: "Stretch" },
            ]} onChange={(v) => f.set(v)} />
          )} />
        </>
      )}
    </Section>
  );
}

/** Style field without a label column (for compact grids). */
function SFInline<K extends StyleKey>({ c, k, render }: { c: Ctx; k: K; render: (f: ReturnType<typeof useStyle<K>>) => React.ReactNode }) {
  const f = useStyle(c, k);
  return (
    <div className={cn("relative min-w-0", f.driven && "pointer-events-none opacity-60")} data-tip={f.driven ? "Driven by the node graph" : undefined}>
      {render(f)}
      {f.indicator && (
        <button
          type="button"
          onClick={f.reset}
          data-tip="Overridden here — click to reset"
          className="pointer-events-auto absolute -left-[5px] top-1/2 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-accent"
        />
      )}
    </div>
  );
}

function SpacingSection({ c }: { c: Ctx }) {
  if (c.el.type === "css") return null;
  const sides = ["Top", "Right", "Bottom", "Left"] as const;
  const centered = c.value.marginLeft === "auto" && c.value.marginRight === "auto";
  return (
    <Section title="Spacing">
      <div className="flex flex-col gap-1">
        <span className="label">Padding</span>
        <div className="grid grid-cols-4 gap-1">
          {sides.map((s) => (
            <SFInline key={s} c={c} k={`padding${s}` as StyleKey} render={(f) => (
              <NumberField label={s[0]} tip={`Padding ${s.toLowerCase()} (scrub the letter)`} value={f.value as number | undefined} min={0} placeholder="0" onChange={(v, t) => f.set(v as never, t)} {...gesture} />
            )} />
          ))}
        </div>
      </div>
      {!c.parentFree && c.el.id !== c.project.rootId && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="label">Margin</span>
            <button
              type="button"
              data-tip="Center horizontally (auto side margins)"
              className={cn("flex items-center gap-1 rounded px-1 text-[10.5px]", centered ? "text-accent" : "text-fg-faint hover:text-fg")}
              onClick={() => A.setStyle(c.ids, { marginLeft: centered ? undefined : "auto", marginRight: centered ? undefined : "auto" })}
            >
              <AlignHorizontalJustifyCenter size={11} /> Center
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {sides.map((s) => (
              <SFInline key={s} c={c} k={`margin${s}` as StyleKey} render={(f) =>
                f.value === "auto" ? (
                  <button type="button" className="field w-full text-center text-[10.5px] text-fg-muted" onClick={() => f.set(undefined as never)}>auto</button>
                ) : (
                  <NumberField label={s[0]} tip={`Margin ${s.toLowerCase()}`} value={f.value as number | undefined} placeholder="0" onChange={(v, t) => f.set(v as never, t)} {...gesture} />
                )
              } />
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

function FillSection({ c }: { c: Ctx }) {
  if (c.el.type === "css" || c.el.type === "audio") return null;
  return (
    <Section title="Fill">
      <SF c={c} k="backgroundColor" label="Color" render={(f) => <ColorField value={f.value} onChange={f.set} {...gesture} />} />
      <SF c={c} k="backgroundImage" label="Image" render={(f) => <AssetPicker value={f.value} onChange={(v) => f.set(v)} />} />
      {c.value.backgroundImage && (
        <SF c={c} k="backgroundSize" label="Image fit" render={(f) => (
          <Segmented value={f.value ?? "cover"} options={[{ value: "cover", label: "Cover" }, { value: "contain", label: "Contain" }, { value: "auto", label: "Original" }]} onChange={(v) => f.set(v)} />
        )} />
      )}
    </Section>
  );
}

function BorderSection({ c }: { c: Ctx }) {
  if (c.el.type === "css") return null;
  return (
    <Section title="Border" defaultOpen={false}>
      <SF c={c} k="borderStyle" label="Style" render={(f) => (
        <SelectField value={f.value} placeholder="Default" options={[
          { value: "none", label: "None" }, { value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" },
        ]} onChange={(v) => f.set(v)} />
      )} />
      <div className="grid grid-cols-2 gap-1.5 pl-[80px]">
        <SFInline c={c} k="borderWidth" render={(f) => <NumberField label="W" tip="Border width" value={f.value} min={0} unit="px" placeholder="0" onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="borderRadius" render={(f) => <NumberField label="R" tip="Corner radius" value={f.value} min={0} unit="px" placeholder="0" onChange={f.set} {...gesture} />} />
      </div>
      <SF c={c} k="borderColor" label="Color" render={(f) => <ColorField value={f.value} placeholder="Current" onChange={f.set} {...gesture} />} />
    </Section>
  );
}

function TypographySection({ c }: { c: Ctx }) {
  const t = c.el.type;
  if (!(TEXT_TYPES.has(t) || isContainerType(t))) return null;
  return (
    <Section title="Typography" defaultOpen={TEXT_TYPES.has(t)}>
      <SF c={c} k="fontFamily" label="Font" render={(f) => (
        <SelectField value={f.value} placeholder="Inherit" options={FONTS.map((x) => ({ value: x.key, label: x.label }))} onChange={(v) => f.set(v)} />
      )} />
      <div className="grid grid-cols-2 gap-1.5 pl-[80px]">
        <SFInline c={c} k="fontSize" render={(f) => <NumberField label="Sz" tip="Font size" value={f.value} min={1} unit="px" placeholder="—" onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="fontWeight" render={(f) => (
          <SelectField value={f.value ? String(f.value) : ""} placeholder="Weight" options={[
            { value: "300", label: "Light" }, { value: "400", label: "Regular" }, { value: "500", label: "Medium" },
            { value: "600", label: "Semibold" }, { value: "700", label: "Bold" }, { value: "800", label: "Extra bold" },
          ]} onChange={(v) => f.set(v ? Number(v) : undefined)} />
        )} />
        <SFInline c={c} k="lineHeight" render={(f) => <NumberField label="LH" tip="Line height" value={f.value} min={0} step={0.05} placeholder="—" onChange={f.set} {...gesture} />} />
        <SFInline c={c} k="letterSpacing" render={(f) => <NumberField label="LS" tip="Letter spacing" value={f.value} step={0.1} unit="px" placeholder="—" onChange={f.set} {...gesture} />} />
      </div>
      <SF c={c} k="color" label="Color" render={(f) => <ColorField value={f.value} placeholder="Inherit" onChange={f.set} {...gesture} />} />
      <SF c={c} k="textAlign" label="Align" render={(f) => (
        <Segmented value={f.value} options={[
          { value: "left", icon: AlignLeft, tip: "Left" }, { value: "center", icon: AlignCenter, tip: "Center" },
          { value: "right", icon: AlignRight, tip: "Right" }, { value: "justify", icon: AlignJustify, tip: "Justify" },
        ]} onChange={(v) => f.set(f.value === v ? undefined : v)} />
      )} />
      <Field label="Style">
        <div className="flex items-center gap-1">
          <StyleToggle c={c} k="fontStyle" on="italic" icon={Italic} tip="Italic" />
          <StyleToggle c={c} k="textDecoration" on="underline" icon={Underline} tip="Underline" />
          <StyleToggle c={c} k="textDecoration" on="line-through" icon={Strikethrough} tip="Strikethrough" />
          <SFInline c={c} k="textTransform" render={(f) => (
            <SelectField className="w-[86px]" value={f.value} placeholder="Case" options={[
              { value: "none", label: "None" }, { value: "uppercase", label: "UPPER" }, { value: "lowercase", label: "lower" }, { value: "capitalize", label: "Title" },
            ]} onChange={(v) => f.set(v)} />
          )} />
        </div>
      </Field>
    </Section>
  );
}

function StyleToggle({ c, k, on, icon: Icon, tip }: { c: Ctx; k: "fontStyle" | "textDecoration"; on: string; icon: typeof Italic; tip: string }) {
  const f = useStyle(c, k);
  const active = f.value === on;
  return (
    <button
      type="button"
      data-tip={tip}
      className={cn("flex h-6 w-6 items-center justify-center rounded-sm", active ? "bg-white/[0.11] text-fg" : "bg-field text-fg-muted hover:text-fg")}
      onClick={() => f.set((active ? (k === "fontStyle" ? "normal" : "none") : on) as never)}
    >
      <Icon size={12} />
    </button>
  );
}

const SHADOWS = [
  { value: "none", label: "None" },
  { value: "0 1px 2px rgba(0,0,0,0.08)", label: "Small" },
  { value: "0 4px 12px rgba(0,0,0,0.10)", label: "Medium" },
  { value: "0 12px 32px rgba(0,0,0,0.14)", label: "Large" },
  { value: "0 24px 64px rgba(0,0,0,0.20)", label: "Extra large" },
];

function EffectsSection({ c }: { c: Ctx }) {
  if (c.el.type === "css") return null;
  return (
    <Section title="Effects" defaultOpen={false}>
      <SF c={c} k="opacity" label="Opacity" render={(f) => <NumberField value={f.value} min={0} max={1} step={0.05} placeholder="1" onChange={f.set} {...gesture} />} />
      <SF c={c} k="boxShadow" label="Shadow" render={(f) => (
        <div className="flex flex-col gap-1">
          <SelectField value={SHADOWS.some((s) => s.value === f.value) ? f.value : f.value ? "" : ""} placeholder={f.value && !SHADOWS.some((s) => s.value === f.value) ? "Custom" : "Default"} options={SHADOWS} onChange={(v) => f.set(v)} />
          {f.value && !SHADOWS.some((s) => s.value === f.value) && <TextField mono value={f.value} onChange={(v) => f.set(v || undefined)} />}
        </div>
      )} />
      <SF c={c} k="overflow" label="Overflow" render={(f) => (
        <Segmented value={f.value ?? "visible"} options={[{ value: "visible", label: "Visible" }, { value: "hidden", label: "Clip" }, { value: "auto", label: "Scroll" }]} onChange={(v) => f.set(v === "visible" ? undefined : v)} />
      )} />
      <SF c={c} k="cursor" label="Cursor" render={(f) => (
        <SelectField value={f.value} placeholder="Auto" options={[{ value: "pointer", label: "Pointer" }, { value: "default", label: "Arrow" }, { value: "text", label: "Text" }, { value: "not-allowed", label: "Not allowed" }]} onChange={(v) => f.set(v)} />
      )} />
      <SF c={c} k="transition" label="Transition" render={(f) => (
        <SelectField value={f.value} placeholder="None" options={[
          { value: "all 0.15s ease", label: "Fast" }, { value: "all 0.2s ease", label: "Normal" }, { value: "all 0.3s ease", label: "Smooth" }, { value: "all 0.6s cubic-bezier(.2,.8,.2,1)", label: "Slow" },
        ]} onChange={(v) => f.set(v)} />
      )} />
      {(c.el.type === "image" || c.el.type === "video") && (
        <SF c={c} k="objectFit" label="Fit" render={(f) => (
          <Segmented value={f.value ?? "fill"} options={[{ value: "cover", label: "Cover" }, { value: "contain", label: "Contain" }, { value: "fill", label: "Stretch" }]} onChange={(v) => f.set(v)} />
        )} />
      )}
    </Section>
  );
}

function VisibilitySection({ c }: { c: Ctx }) {
  if (c.el.id === c.project.rootId) return null;
  const el = c.el;
  const base = !!el.style.hidden;
  const tab = el.responsive.tablet?.hidden ?? base;
  const mob = el.responsive.mobile?.hidden ?? tab;
  const setAt = (layer: "base" | "tablet" | "mobile", visible: boolean) => {
    const inherited = layer === "base" ? false : layer === "tablet" ? base : tab;
    const hidden = !visible;
    A.setStyle(c.ids, { hidden: hidden === inherited ? undefined : hidden }, { layer, key: `vis:${layer}:${Date.now()}` });
  };
  const items: [string, "base" | "tablet" | "mobile", boolean][] = [
    ["Desktop", "base", !base],
    ["Tablet", "tablet", !tab],
    ["Mobile", "mobile", !mob],
  ];
  return (
    <Section title="Visibility" defaultOpen={false}>
      {items.map(([label, layer, visible]) => (
        <Field key={layer} label={label}>
          <Toggle value={visible} onChange={(v) => setAt(layer, v)} />
        </Field>
      ))}
    </Section>
  );
}

function NodesSection({ c }: { c: Ctx }) {
  const nodes = c.project.graph.nodes.filter((n) => n.elementId === c.el.id);
  const result = graphResultOf(c.project);
  const events = result.program.events.filter((e) => e.el === c.el.id);
  return (
    <Section title="Node graph" defaultOpen={nodes.length > 0}>
      {nodes.length ? (
        <div className="text-[11px] leading-relaxed text-fg-muted">
          Referenced by {nodes.length} node{nodes.length > 1 ? "s" : ""}
          {events.length ? ` · ${events.length} interaction${events.length > 1 ? "s" : ""} (${[...new Set(events.map((e) => e.on))].join(", ")})` : ""}.
        </div>
      ) : (
        <div className="text-[11px] leading-relaxed text-fg-faint">Connect styles, text and interactions to this element in the node editor.</div>
      )}
      <Button
        icon={Network}
        className="self-start"
        onClick={() => {
          if (nodes.length) set({ workspace: "nodes", nodeSelection: [nodes[0].id] });
          else {
            const max = c.project.graph.nodes.reduce((m, n) => Math.max(m, n.position.y), -200);
            const id = A.addNode(isContainerType(c.el.type) ? "container" : "element", { x: 0, y: max + 200 }, c.el.id);
            set({ workspace: "nodes", nodeSelection: id ? [id] : [] });
          }
        }}
      >
        {nodes.length ? "Show in node editor" : "Add to node graph"}
      </Button>
      {nodes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {result.classStyles.filter((s) => s.el === c.el.id).map((s) => (
            <span key={s.cls} className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-fg-muted">toggle style · {nodeDef("action.style")?.label}</span>
          ))}
        </div>
      )}
    </Section>
  );
}

function Header({ c }: { c: Ctx }) {
  const bp = useEditor((s) => s.breakpoint);
  const hover = useEditor((s) => s.hoverState);
  const Icon = ELEMENT_ICONS[c.el.type];
  const multi = c.ids.length > 1;
  return (
    <div className="border-b border-line px-3 pb-2.5 pt-1">
      <div className="flex items-center gap-2">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.05]">
          <Icon size={13} strokeWidth={1.6} className="text-fg-muted" />
        </div>
        {multi ? (
          <span className="text-[12px] font-medium">{c.ids.length} elements</span>
        ) : (
          <input
            key={c.el.id}
            defaultValue={c.el.name}
            className="field h-[24px] min-w-0 flex-1 bg-transparent px-1 text-[12px] font-medium hover:bg-field"
            onBlur={(e) => A.renameElement(c.el.id, e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
          />
        )}
        <span className="shrink-0 text-[10.5px] text-fg-faint">{ELEMENT_LABELS[c.el.type]}</span>
      </div>
      {c.el.id !== c.project.rootId && c.el.type !== "css" && (
        <div className="mt-2 flex items-center gap-1.5">
          <span
            className={cn("flex h-[22px] flex-1 items-center gap-1.5 rounded-sm px-2 text-[10.5px]", bp === "desktop" && !hover ? "bg-field text-fg-muted" : "bg-accent-soft text-accent")}
            data-tip={bp === "desktop" ? "Editing the base style (all screens)" : `Editing ${bp} overrides — base values show through until changed`}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", bp === "desktop" && !hover ? "bg-fg-faint" : "bg-accent")} />
            {hover ? "Hover state" : bp === "desktop" ? "Base · all screens" : `${bp[0].toUpperCase()}${bp.slice(1)} override`}
          </span>
          <button
            type="button"
            data-tip="Edit the hover state"
            onClick={() => set({ hoverState: !hover })}
            className={cn("flex h-[22px] items-center gap-1 rounded-sm px-2 text-[10.5px]", hover ? "bg-accent-soft text-accent" : "bg-field text-fg-muted hover:text-fg")}
          >
            <MousePointer2 size={11} /> Hover
          </button>
        </div>
      )}
    </div>
  );
}

export function ElementInspector() {
  const c = useCtx();
  if (!c) return null;
  return (
    <>
      <Header c={c} />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {c.layer !== "hover" && <ContentSection c={c} />}
        {c.layer !== "hover" && <LayoutSection c={c} />}
        <SizeSection c={c} />
        <SpacingSection c={c} />
        <FillSection c={c} />
        <TypographySection c={c} />
        <BorderSection c={c} />
        <EffectsSection c={c} />
        {c.layer !== "hover" && <VisibilitySection c={c} />}
        {c.ids.length === 1 && <NodesSection c={c} />}
      </div>
    </>
  );
}

export function PropertiesPanel() {
  const hasSelection = useEditor((s) => s.selection.length > 0);
  return <div className="flex min-h-0 flex-1 flex-col">{hasSelection ? <ElementInspector /> : <PageInspector />}</div>;
}
