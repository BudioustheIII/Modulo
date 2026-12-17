/**
 * Renders the document as real DOM on the canvas using the same style → CSS
 * mapping as the exporter. Each node subscribes only to its own element.
 */
import { memo, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { computeDecls, declsToReact, displayOf, fontStack, hasPositionedChildren, styleAt } from "@/core/codegen/style";
import { EMPTY_OVERRIDE } from "@/core/graph/evaluate";
import type { Breakpoint, DisplayMode, ElementNode } from "@/core/model/types";
import { baseCss } from "@/core/codegen/site";
import { assetSrc, setProps } from "@/store/actions";
import { graphResultOf } from "@/store/derived";
import { get, set, useEditor } from "@/store/editor";

const SCOPED_BASE_CSS = baseCss(".m-canvas-site");

export const VIEWPORT_HEIGHT: Record<Breakpoint, number> = { desktop: 820, tablet: 1024, mobile: 844 };

/** Rewrites document-level selectors (html, body, :root) so they target the shadow host. */
function hostifyRules(rules: CSSRuleList) {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule) {
      const next = rule.selectorText
        .split(",")
        .map((s) => s.trim().replace(/^(?:(?:html|:root)(?:\s*>?\s*body)?|body)(?![\w-])/i, ":host"))
        .join(", ");
      if (next !== rule.selectorText) rule.selectorText = next;
    }
    if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) hostifyRules((rule as CSSGroupingRule).cssRules);
  }
}

/**
 * Custom HTML is rendered inside a shadow root so any <style> it carries
 * (body/global rules, resets, …) can't leak out and restyle the editor UI.
 */
function HtmlBlock({ id, style, html }: { id: string; style: CSSProperties; html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    root.innerHTML = html;
    for (const s of Array.from(root.querySelectorAll("style"))) {
      try {
        if (s.sheet) hostifyRules(s.sheet.cssRules);
      } catch {
        /* unreadable sheet — leave as is */
      }
    }
  }, [html]);
  // `contain: layout` keeps position:fixed content inside the block instead of over the app.
  return <div ref={ref} data-mid={id} style={{ contain: "layout", ...style }} />;
}

/** Naive scoping of custom CSS so it only affects the artboard. */
function scopeCss(css: string, scope: string): string {
  const out: string[] = [];
  let depth = 0;
  let buf = "";
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (ch === "{") {
      const sel = buf.trim();
      if (sel.startsWith("@")) out.push(`${sel} {`);
      else
        out.push(
          `${sel
            .split(",")
            .map((s) => {
              const t = s.trim();
              if (!t) return t;
              if (/^(html|body|:root)$/i.test(t)) return scope;
              return `${scope} ${t.replace(/^(html|body)\s+/i, "")}`;
            })
            .join(", ")} {`,
        );
      buf = "";
      depth++;
    } else if (ch === "}") {
      out.push(`${buf}}`);
      buf = "";
      depth = Math.max(0, depth - 1);
    } else if (ch === ";" && depth > 0) {
      out.push(`${buf};`);
      buf = "";
    } else buf += ch;
  }
  return out.join("\n");
}

function Editable({
  id,
  tag: Tag,
  text,
  style,
  className,
  editing,
  multiline,
}: {
  id: string;
  tag: "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "button" | "a";
  text: string;
  style: CSSProperties;
  className?: string;
  editing: boolean;
  multiline: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !editing) return;
    el.innerText = text;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const finish = (save: boolean) => {
    const el = ref.current;
    if (!el || get().editingText !== id) return;
    const value = el.innerText.replace(/\n$/, "");
    set({ editingText: null });
    if (save && value !== text) setProps(id, { text: value }, `text:${id}:${Date.now()}`);
  };

  const lines = text.split("\n");
  return (
    <Tag
      ref={ref as never}
      data-mid={id}
      data-editing={editing || undefined}
      className={className}
      style={style}
      contentEditable={editing ? "plaintext-only" : undefined}
      suppressContentEditableWarning
      spellCheck={false}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (!editing) return;
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        } else if (e.key === "Enter" && (!multiline || e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          finish(true);
        }
      }}
    >
      {editing ? null : lines.map((l, i) => (i ? [<br key={i} />, l] : l))}
    </Tag>
  );
}

const Placeholder = ({ id, style, label }: { id: string; style: CSSProperties; label: string }) => (
  <div
    data-mid={id}
    style={{
      ...style,
      display: style.display === "none" ? "none" : "flex",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: style.backgroundColor ?? "#ececef",
      color: "#8a8a93",
      font: "500 12px/1.3 Inter Variable, system-ui, sans-serif",
      textAlign: "center",
    }}
  >
    {label}
  </div>
);

interface NodeProps {
  id: string;
  parentDisplay: DisplayMode | null;
}

export const CanvasNode = memo(function CanvasNode({ id, parentDisplay }: NodeProps) {
  const el = useEditor((s) => s.project?.elements[id]) as ElementNode | undefined;
  const override = useEditor((s) => (s.project ? graphResultOf(s.project).overrides[id] ?? EMPTY_OVERRIDE : EMPTY_OVERRIDE));
  const bp = useEditor((s) => s.breakpoint);
  const editing = useEditor((s) => s.editingText === id);
  const assets = useEditor((s) => s.project?.assets);
  const width = useEditor((s) => (s.project ? (bp === "desktop" ? s.project.settings.desktopWidth : bp === "tablet" ? s.project.settings.tabletWidth : s.project.settings.mobileWidth) : 1280));
  const previewHover = useEditor((s) => s.hoverState && s.selection.includes(id));
  const positionedChildren = useEditor((s) => {
    const pr = s.project;
    const e = pr?.elements[id];
    if (!pr || !e?.children.length) return false;
    const ov = graphResultOf(pr).overrides;
    return hasPositionedChildren(e, pr.elements, bp, (c) => ov[c]?.style);
  });
  if (!el || !assets) return null;

  const p = { assets } as Parameters<typeof assetSrc>[0];
  let s = styleAt(el, bp, override.style);
  if (previewHover) s = { ...s, ...el.hover, ...override.style?.hover };
  const decls = computeDecls(s, {
    type: el.type,
    parentDisplay,
    positionedChildren,
    assetUrl: (ref) => assetSrc(p, ref),
    viewport: { width, height: VIEWPORT_HEIGHT[bp] },
  });
  const style = declsToReact(decls) as CSSProperties;
  const text = override.text ?? el.props.text ?? "";
  const src = assetSrc(p, override.src ?? el.props.src);
  const display = displayOf(el, bp, override.style);

  switch (el.type) {
    case "page":
    case "section":
    case "container":
    case "flex":
    case "grid":
    case "stack": {
      const empty = el.children.length === 0;
      return (
        <div
          data-mid={id}
          style={empty ? { ...style, outline: "1px dashed rgba(120,120,135,0.45)", outlineOffset: -1 } : style}
        >
          {el.children.map((c) => (
            <CanvasNode key={c} id={c} parentDisplay={display} />
          ))}
        </div>
      );
    }
    case "text":
      return <Editable id={id} tag="p" text={text} style={style} editing={editing} multiline />;
    case "heading":
      return <Editable id={id} tag={`h${el.props.level ?? 2}` as "h2"} text={text} style={style} editing={editing} multiline />;
    case "button":
      return (
        <Editable
          id={id}
          tag={el.props.href || override.href ? "a" : "button"}
          className={el.props.href || override.href ? "m-btn" : undefined}
          text={text}
          style={style}
          editing={editing}
          multiline={false}
        />
      );
    case "link":
      return <Editable id={id} tag="a" text={text} style={style} editing={editing} multiline={false} />;
    case "image":
      return src ? (
        <img data-mid={id} src={src} alt={el.props.alt ?? ""} style={style} draggable={false} />
      ) : (
        <Placeholder id={id} style={style} label="Image" />
      );
    case "divider":
      return <hr data-mid={id} style={style} />;
    case "spacer":
      return <div data-mid={id} style={{ ...style, backgroundImage: "repeating-linear-gradient(45deg, rgba(125,149,255,0.10) 0 4px, transparent 4px 9px)" }} />;
    case "video":
      return src ? (
        <video data-mid={id} src={src} style={style} muted controls={el.props.controls} />
      ) : (
        <Placeholder id={id} style={{ ...style, backgroundColor: style.backgroundColor ?? "#111", color: "#777" } as CSSProperties} label="Video — choose a source" />
      );
    case "audio":
      return src ? (
        <audio data-mid={id} src={src} style={style} controls />
      ) : (
        <Placeholder id={id} style={style} label="Audio — choose a source" />
      );
    case "embed":
      return src ? (
        <iframe data-mid={id} src={src} style={style} title={el.name} />
      ) : (
        <Placeholder id={id} style={style} label="Embed — set a URL" />
      );
    case "html":
      return <HtmlBlock id={id} style={style} html={el.props.html ?? ""} />;
    case "css":
      return <style data-mid={id}>{scopeCss(el.props.css ?? "", ".m-canvas-site")}</style>;
  }
});

/** The artboard: plays the role of <body> for the page. */
export function Artboard({ onHeight }: { onHeight?: (h: number) => void }) {
  const rootId = useEditor((s) => s.project?.rootId);
  const settings = useEditor((s) => s.project?.settings);
  const bp = useEditor((s) => s.breakpoint);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || !onHeight) return;
    const ro = new ResizeObserver(() => onHeight(ref.current?.offsetHeight ?? 0));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [onHeight]);
  if (!rootId || !settings) return null;
  const width = bp === "desktop" ? settings.desktopWidth : bp === "tablet" ? settings.tabletWidth : settings.mobileWidth;
  return (
    <div
      ref={ref}
      data-artboard
      className="m-canvas-site"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        minHeight: VIEWPORT_HEIGHT[bp],
        background: settings.backgroundColor,
        color: settings.textColor,
        fontFamily: fontStack(settings.fontFamily),
        fontSize: 16,
        lineHeight: "normal",
        fontWeight: 400,
        letterSpacing: "normal",
        textAlign: "left",
        fontFeatureSettings: "normal",
        overflow: "hidden",
        boxShadow: "0 0 0 1px rgba(255,255,255,0.06), 0 30px 80px rgba(0,0,0,0.45)",
        userSelect: "none",
      }}
    >
      <style>{SCOPED_BASE_CSS}</style>
      <CanvasNode id={rootId} parentDisplay={null} />
    </div>
  );
}
