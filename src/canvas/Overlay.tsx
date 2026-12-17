/**
 * Screen-space overlay: hover and selection outlines, resize handles,
 * alignment guides, drop indicators and the marquee. Rects are measured from
 * the rendered artboard after every relevant change.
 */
import { useLayoutEffect, useState, type RefObject } from "react";
import { useEditor } from "@/store/editor";
import { domOf } from "./geometry";
import type { Line } from "./dnd";
import type { AnchorPoint } from "@/core/model/types";

export interface Guide {
  axis: "x" | "y";
  /** World coordinate of the line. */
  pos: number;
  from: number;
  to: number;
}

export interface OverlayState {
  guides: Guide[];
  dropTarget: string | null;
  dropLine: Line | null;
  marquee: { x: number; y: number; w: number; h: number } | null;
  ghost: { x: number; y: number; w: number; h: number } | null;
  readout: { cx: number; cy: number; text: string } | null;
  /** J-lock while dragging: container padding box and snapped element (world units). */
  lock: { box: Box; anchor: AnchorPoint; el: Box; label: string } | null;
  active: boolean;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
const CURSOR: Record<string, string> = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
};

const ACCENT = "#7d95ff";
const GUIDE = "#f0567f";

export function Overlay({ ov, viewportRef }: { ov: OverlayState; viewportRef: RefObject<HTMLDivElement | null> }) {
  const selection = useEditor((s) => s.selection);
  const hovered = useEditor((s) => s.hovered);
  const project = useEditor((s) => s.project);
  const viewport = useEditor((s) => s.viewport);
  const bp = useEditor((s) => s.breakpoint);
  const editing = useEditor((s) => s.editingText);
  const [boxes, setBoxes] = useState<{ sel: Record<string, Box>; hover: Box | null; drop: Box | null }>({ sel: {}, hover: null, drop: null });

  useLayoutEffect(() => {
    const vp = viewportRef.current?.getBoundingClientRect();
    if (!vp) return;
    const measure = (id: string | null): Box | null => {
      if (!id) return null;
      const el = domOf(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left - vp.left, y: r.top - vp.top, w: r.width, h: r.height };
    };
    const run = () => {
      const sel: Record<string, Box> = {};
      for (const id of selection) {
        const b = measure(id);
        if (b) sel[id] = b;
      }
      setBoxes({ sel, hover: hovered && !selection.includes(hovered) ? measure(hovered) : null, drop: measure(ov.dropTarget) });
    };
    run();
    // Images and fonts can change layout after the first paint.
    const raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [selection, hovered, project, viewport, bp, ov, editing, viewportRef]);

  const vp = viewportRef.current?.getBoundingClientRect();
  const offX = vp?.left ?? 0;
  const offY = vp?.top ?? 0;
  const ids = Object.keys(boxes.sel);
  const single = ids.length === 1 ? ids[0] : null;
  const singleEl = single && project ? project.elements[single] : null;
  const showHandles = !!single && !ov.active && !editing && singleEl && single !== project?.rootId && !singleEl.locked;

  const union: Box | null = ids.length > 1
    ? (() => {
        const bs = ids.map((i) => boxes.sel[i]);
        const x = Math.min(...bs.map((b) => b.x));
        const y = Math.min(...bs.map((b) => b.y));
        return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
      })()
    : null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {boxes.hover && !ov.active && (
        <div className="absolute" style={{ left: boxes.hover.x, top: boxes.hover.y, width: boxes.hover.w, height: boxes.hover.h, boxShadow: `inset 0 0 0 1px ${ACCENT}99` }} />
      )}

      {boxes.drop && (
        <div
          className="absolute rounded-[1px]"
          style={{ left: boxes.drop.x, top: boxes.drop.y, width: boxes.drop.w, height: boxes.drop.h, boxShadow: `inset 0 0 0 2px ${ACCENT}`, background: "rgba(125,149,255,0.06)" }}
        />
      )}

      {ids.map((id) => {
        const b = boxes.sel[id];
        return (
          <div
            key={id}
            className="absolute"
            style={{ left: b.x, top: b.y, width: b.w, height: b.h, boxShadow: `inset 0 0 0 ${editing === id ? 1 : 1.5}px ${ACCENT}` }}
          />
        );
      })}

      {union && (
        <div className="absolute" style={{ left: union.x - 1, top: union.y - 1, width: union.w + 2, height: union.h + 2, outline: `1px dashed ${ACCENT}aa` }} />
      )}

      {single && singleEl && !ov.active && (
        <div
          className="absolute flex items-center gap-1 whitespace-nowrap rounded-[3px] px-1.5 text-[10px] font-medium leading-[16px] text-white"
          style={{ left: boxes.sel[single].x, top: Math.max(2, boxes.sel[single].y - 19), background: ACCENT }}
        >
          {singleEl.name}
          {singleEl.locked && <span className="opacity-70">· locked</span>}
        </div>
      )}

      {single && !ov.active && singleEl && single !== project?.rootId && (
        <div
          className="absolute whitespace-nowrap rounded-[3px] bg-[#1c1c1c]/90 px-1.5 text-[10px] leading-[16px] text-fg-muted tabular-nums"
          style={{ left: boxes.sel[single].x + boxes.sel[single].w / 2, top: boxes.sel[single].y + boxes.sel[single].h + 6, transform: "translateX(-50%)" }}
        >
          {Math.round(boxes.sel[single].w / viewport.zoom)} × {Math.round(boxes.sel[single].h / viewport.zoom)}
        </div>
      )}

      {showHandles &&
        HANDLES.map((h) => {
          const b = boxes.sel[single!];
          const hx = h.includes("w") ? b.x : h.includes("e") ? b.x + b.w : b.x + b.w / 2;
          const hy = h.includes("n") ? b.y : h.includes("s") ? b.y + b.h : b.y + b.h / 2;
          if ((h === "n" || h === "s") && b.w < 28) return null;
          if ((h === "e" || h === "w") && b.h < 28) return null;
          return (
            <div
              key={h}
              data-handle={h}
              className="pointer-events-auto absolute h-[8px] w-[8px] rounded-[1.5px] bg-white"
              style={{ left: hx - 4, top: hy - 4, boxShadow: `0 0 0 1px ${ACCENT}, 0 1px 3px rgba(0,0,0,0.4)`, cursor: CURSOR[h] }}
            />
          );
        })}

      {ov.guides.map((g, i) =>
        g.axis === "x" ? (
          <div
            key={i}
            className="absolute w-px"
            style={{ left: viewport.x + g.pos * viewport.zoom, top: viewport.y + g.from * viewport.zoom, height: (g.to - g.from) * viewport.zoom, background: GUIDE }}
          />
        ) : (
          <div
            key={i}
            className="absolute h-px"
            style={{ top: viewport.y + g.pos * viewport.zoom, left: viewport.x + g.from * viewport.zoom, width: (g.to - g.from) * viewport.zoom, background: GUIDE }}
          />
        ),
      )}

      {ov.dropLine && (
        <div
          className="absolute rounded-full"
          style={
            ov.dropLine.x1 === ov.dropLine.x2
              ? { left: ov.dropLine.x1 - offX - 1, top: ov.dropLine.y1 - offY, width: 2, height: Math.max(8, ov.dropLine.y2 - ov.dropLine.y1), background: ACCENT }
              : { left: ov.dropLine.x1 - offX, top: ov.dropLine.y1 - offY - 1, height: 2, width: Math.max(8, ov.dropLine.x2 - ov.dropLine.x1), background: ACCENT }
          }
        />
      )}

      {ov.ghost && (
        <div
          className="absolute rounded-[2px]"
          style={{ left: ov.ghost.x - offX, top: ov.ghost.y - offY, width: ov.ghost.w, height: ov.ghost.h, border: `1px dashed ${ACCENT}`, background: "rgba(125,149,255,0.08)" }}
        />
      )}

      {ov.marquee && (
        <div
          className="absolute"
          style={{ left: ov.marquee.x - offX, top: ov.marquee.y - offY, width: ov.marquee.w, height: ov.marquee.h, border: `1px solid ${ACCENT}`, background: "rgba(125,149,255,0.08)" }}
        />
      )}

      {ov.lock && <LockGuide lock={ov.lock} vx={viewport.x} vy={viewport.y} z={viewport.zoom} />}

      {ov.readout && (
        <div
          className="absolute whitespace-nowrap rounded-[3px] px-1.5 text-[10px] font-medium leading-[16px] text-white tabular-nums"
          style={{ left: ov.readout.cx - offX + 14, top: ov.readout.cy - offY + 16, background: ACCENT }}
        >
          {ov.readout.text}
        </div>
      )}
    </div>
  );
}

const ROWS = ["t", "m", "b"] as const;
const COLS = ["l", "c", "r"] as const;
const FRAC = { l: 0, c: 0.5, r: 1, t: 0, m: 0.5, b: 1 } as const;

/** The J-lock interface: container zones, the 9 lock points and the snapped element. */
function LockGuide({ lock, vx, vy, z }: { lock: NonNullable<OverlayState["lock"]>; vx: number; vy: number; z: number }) {
  const b = { x: vx + lock.box.x * z, y: vy + lock.box.y * z, w: lock.box.w * z, h: lock.box.h * z };
  const e = { x: vx + lock.el.x * z, y: vy + lock.el.y * z, w: lock.el.w * z, h: lock.el.h * z };
  const row = lock.anchor[0] as (typeof ROWS)[number];
  const col = lock.anchor[1] as (typeof COLS)[number];
  const ax = b.x + b.w * FRAC[col];
  const ay = b.y + b.h * FRAC[row];
  const zone = { x: b.x + (b.w / 3) * COLS.indexOf(col), y: b.y + (b.h / 3) * ROWS.indexOf(row), w: b.w / 3, h: b.h / 3 };
  return (
    <>
      {/* Container frame + thirds */}
      <div className="absolute" style={{ left: b.x, top: b.y, width: b.w, height: b.h, outline: `1px dashed ${ACCENT}`, background: "rgba(125,149,255,0.04)" }} />
      {[1, 2].map((i) => (
        <div key={`v${i}`} className="absolute w-px" style={{ left: b.x + (b.w / 3) * i, top: b.y, height: b.h, background: `${ACCENT}33` }} />
      ))}
      {[1, 2].map((i) => (
        <div key={`h${i}`} className="absolute h-px" style={{ top: b.y + (b.h / 3) * i, left: b.x, width: b.w, background: `${ACCENT}33` }} />
      ))}
      <div className="absolute" style={{ left: zone.x, top: zone.y, width: zone.w, height: zone.h, background: "rgba(125,149,255,0.10)" }} />
      {/* Alignment lines through the active lock point */}
      {col === "c" && <div className="absolute w-px" style={{ left: ax, top: b.y, height: b.h, background: GUIDE }} />}
      {row === "m" && <div className="absolute h-px" style={{ top: ay, left: b.x, width: b.w, background: GUIDE }} />}
      {/* Snapped element */}
      <div className="absolute rounded-[1px]" style={{ left: e.x, top: e.y, width: e.w, height: e.h, boxShadow: `0 0 0 1.5px ${ACCENT}`, background: "rgba(125,149,255,0.10)" }} />
      {/* Lock points */}
      {ROWS.flatMap((r) =>
        COLS.map((c) => {
          const active = r === row && c === col;
          const size = active ? 12 : 7;
          return (
            <div
              key={r + c}
              className="absolute rounded-full"
              style={{
                left: b.x + b.w * FRAC[c] - size / 2,
                top: b.y + b.h * FRAC[r] - size / 2,
                width: size,
                height: size,
                background: active ? ACCENT : "#fff",
                boxShadow: active ? `0 0 0 3px rgba(125,149,255,0.35), 0 0 10px ${ACCENT}` : `0 0 0 1px ${ACCENT}`,
                transition: "width 80ms, height 80ms, left 80ms, top 80ms",
              }}
            />
          );
        }),
      )}
      <div
        className="absolute flex items-center gap-1 whitespace-nowrap rounded-[3px] px-1.5 text-[10px] font-medium leading-[16px] text-white tabular-nums"
        style={{
          left: Math.min(Math.max(ax, b.x + 4), b.x + b.w - 4),
          top: row === "b" ? ay - 26 : ay + 10,
          transform: col === "c" ? "translateX(-50%)" : col === "r" ? "translateX(-100%)" : undefined,
          background: ACCENT,
        }}
      >
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
        {lock.label}
      </div>
    </>
  );
}
