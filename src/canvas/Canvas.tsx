/**
 * The visual canvas: an infinite, zoomable workspace holding the artboard.
 * Handles selection, moving (free and flow), reparenting, resizing with
 * alignment guides and grid snapping, marquee selection and drops.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { layerFor, styleAt } from "@/core/codegen/style";
import { pathTo, type Rect } from "@/core/model/tree";
import { ANCHOR_LABELS, isAnchored, TEXT_TYPES, type AnchorPoint, type ElementType, type Project, type StyleLayer, type StyleProps } from "@/core/model/types";
import * as A from "@/store/actions";
import { graphResultOf } from "@/store/derived";
import { begin, cancel, commit, get, set, useEditor } from "@/store/editor";
import { openMenu } from "@/ui/primitives";
import { elementMenu, selectAllSiblings } from "@/shell/commands";
import { Artboard } from "./SiteRenderer";
import { Overlay, type Guide, type OverlayState } from "./Overlay";
import { contentOrigin, domOf, pinnedWidth, relativeRects, worldRect } from "./geometry";
import { containerAt, flowInsertion, isFreeAt } from "./dnd";
import { clientToWorld, fitArtboard, panBy, requestFit, zoomBy } from "./viewport";
import { ClipboardPaste, Maximize, SquareDashedMousePointer } from "lucide-react";

const DRAG_THRESHOLD = 3;
const SNAP_PX = 6;

type Session =
  | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
  | { kind: "pending"; sx: number; sy: number; ids: string[]; additive: boolean }
  | {
      kind: "move";
      ids: string[];
      parentId: string;
      free: boolean;
      layer: StyleLayer;
      /** "free": place anywhere (default). "flow": Ctrl-drag, reorder / insert into layouts. */
      mode: "free" | "flow";
      start: { x: number; y: number };
      origins: Record<string, { x: number; y: number }>;
      /** Each element's offset from the union's top-left (world units). */
      offsets: Record<string, { x: number; y: number }>;
      union: Rect;
      /** Active J-lock: container, anchor and the union's top-left inside the container's padding box. */
      lock: { container: string; anchor: AnchorPoint; pos: { x: number; y: number } } | null;
      lines: { xs: number[]; ys: number[]; span: Rect };
      parentOrigin: { x: number; y: number };
      target: string | null;
      beforeId: string | null;
      moved: boolean;
    }
  | {
      kind: "resize";
      id: string;
      handle: string;
      free: boolean;
      layer: StyleLayer;
      start: { x: number; y: number };
      rect: Rect;
      origin: { x: number; y: number };
      lines: { xs: number[]; ys: number[]; span: Rect };
    }
  | { kind: "marquee"; sx: number; sy: number; containerId: string; additive: boolean; base: string[]; active: boolean };

const EMPTY_OV: OverlayState = { guides: [], dropTarget: null, dropLine: null, marquee: null, ghost: null, readout: null, lock: null, active: false };

/** The parts of a pointer event the move logic reads (so key presses can replay the last move). */
type Ptr = Pick<React.PointerEvent, "clientX" | "clientY" | "altKey" | "shiftKey" | "ctrlKey" | "metaKey" | "target">;

/** Container padding box in world units: where absolute children's 0,0 is and how much room they have. */
function paddingBox(id: string): Rect | null {
  const el = domOf(id);
  const o = contentOrigin(id);
  if (!el || !o) return null;
  return { x: o.x, y: o.y, w: el.clientWidth, h: el.clientHeight };
}

/** Anchor for a point inside a box: the 3×3 zone it falls in. */
function anchorAt(box: Rect, px: number, py: number): AnchorPoint {
  const fx = (px - box.x) / Math.max(1, box.w);
  const fy = (py - box.y) / Math.max(1, box.h);
  const col = fx < 1 / 3 ? "l" : fx < 2 / 3 ? "c" : "r";
  const row = fy < 1 / 3 ? "t" : fy < 2 / 3 ? "m" : "b";
  return (row + col) as AnchorPoint;
}

/** Top-left (relative to the box) that puts a w×h rect at the anchor. */
function anchoredPos(box: Rect, a: AnchorPoint, w: number, h: number) {
  const col = a[1];
  const row = a[0];
  return {
    x: col === "l" ? 0 : col === "c" ? (box.w - w) / 2 : box.w - w,
    y: row === "t" ? 0 : row === "m" ? (box.h - h) / 2 : box.h - h,
  };
}

function midOf(target: EventTarget | null): string | null {
  const el = (target as Element | null)?.closest?.("[data-mid]");
  if (!el || !el.closest("[data-artboard]")) return null;
  return el.getAttribute("data-mid");
}

/** Figma-style picking: clicks select within the current selection's context. */
function pickTarget(p: Project, deepest: string, deep: boolean, selection: string[]): string | null {
  const path = pathTo(p, deepest);
  // Skip locked elements (and anything inside them).
  const lockedAt = path.findIndex((id) => p.elements[id]?.locked);
  const usable = lockedAt >= 0 ? path.slice(0, lockedAt) : path;
  if (usable.length <= 1) return null;
  if (deep) return usable[usable.length - 1];
  const scope = new Set<string>([p.rootId]);
  const anchor = selection[0];
  if (anchor && p.elements[anchor]) for (const id of pathTo(p, anchor)) scope.add(id);
  for (let i = usable.length - 1; i >= 1; i--) {
    const parent = p.elements[usable[i]].parentId;
    if (parent && scope.has(parent)) return usable[i];
  }
  return usable[1];
}

function snapLines(p: Project, parentId: string, exclude: string[]): { xs: number[]; ys: number[]; span: Rect } {
  const xs: number[] = [];
  const ys: number[] = [];
  const pr = worldRect(parentId) ?? { x: 0, y: 0, w: 0, h: 0 };
  xs.push(pr.x, pr.x + pr.w / 2, pr.x + pr.w);
  ys.push(pr.y, pr.y + pr.h / 2, pr.y + pr.h);
  for (const c of p.elements[parentId]?.children ?? []) {
    if (exclude.includes(c)) continue;
    const r = worldRect(c);
    if (!r || (!r.w && !r.h)) continue;
    xs.push(r.x, r.x + r.w / 2, r.x + r.w);
    ys.push(r.y, r.y + r.h / 2, r.y + r.h);
  }
  return { xs, ys, span: pr };
}

function nearest(values: number[], lines: number[], threshold: number): { delta: number; line: number } | null {
  let best: { delta: number; line: number } | null = null;
  for (const v of values)
    for (const l of lines) {
      const d = l - v;
      if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.delta))) best = { delta: d, line: l };
    }
  return best;
}

const HANDLE_CURSORS: Record<string, string> = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
};

export function Canvas() {
  const viewport = useEditor((s) => s.viewport);
  const fitRequest = useEditor((s) => s.fitRequest);
  const bp = useEditor((s) => s.breakpoint);
  const showGrid = useEditor((s) => s.prefs.showGrid);
  const vpRef = useRef<HTMLDivElement>(null);
  const session = useRef<Session | null>(null);
  const [ov, setOv] = useState<OverlayState>(EMPTY_OV);
  const [spaceDown, setSpaceDown] = useState(false);
  const [panning, setPanning] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>();
  /** J held: snap the dragged element to a lock point of the container. */
  const jDown = useRef(false);
  const lastPtr = useRef<Ptr | null>(null);
  const moveRef = useRef<(e: Ptr) => void>(() => {});

  // Fit on open, on request and when switching breakpoints.
  useEffect(() => {
    const id = requestAnimationFrame(() => fitArtboard());
    return () => cancelAnimationFrame(id);
  }, [fitRequest, bp]);

  // Wheel: pan, Ctrl/pinch: zoom. Needs a non-passive listener.
  useEffect(() => {
    const el = vpRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (get().editingText) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022)), { x: e.clientX - r.left, y: e.clientY - r.top });
      } else if (e.shiftKey) panBy(-e.deltaY, -e.deltaX);
      else panBy(-e.deltaX, -e.deltaY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  useEffect(() => {
    const isTyping = () => {
      const a = document.activeElement as HTMLElement | null;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
    };
    // Re-run the current drag with the last pointer position so J toggles instantly.
    const replay = () => {
      if (session.current?.kind === "move" && lastPtr.current) moveRef.current(lastPtr.current);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping() && !e.repeat) {
        setSpaceDown(true);
        e.preventDefault();
      }
      if (e.code === "KeyJ" && !isTyping()) {
        if (session.current?.kind === "move") e.preventDefault();
        if (!jDown.current) {
          jDown.current = true;
          replay();
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
      if (e.code === "KeyJ" && jDown.current) {
        jDown.current = false;
        replay();
      }
    };
    const blur = () => {
      setSpaceDown(false);
      jDown.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const endSession = useCallback(() => {
    session.current = null;
    setOv(EMPTY_OV);
    setPanning(false);
    setCursor(undefined);
  }, []);

  // ───────────────────────────── Pointer down

  const onPointerDown = (e: React.PointerEvent) => {
    const s = get();
    const p = s.project;
    if (!p) return;
    if (s.editingText && (e.target as Element).closest('[data-editing="true"]')) return;
    if (s.editingText) set({ editingText: null });
    (document.activeElement as HTMLElement | null)?.blur?.();

    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      e.preventDefault();
      vpRef.current?.setPointerCapture(e.pointerId);
      session.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: s.viewport.x, vy: s.viewport.y };
      setPanning(true);
      return;
    }
    if (e.button !== 0) return;
    vpRef.current?.setPointerCapture(e.pointerId);

    const handle = (e.target as Element).closest("[data-handle]")?.getAttribute("data-handle");
    if (handle && s.selection.length === 1) {
      const id = s.selection[0];
      const el = p.elements[id];
      const rect = worldRect(id);
      if (!el || !rect) return;
      const parentId = el.parentId!;
      const free = isFreeAt(parentId);
      const layer = layerFor(s.breakpoint, false);
      const st = styleAt(el, s.breakpoint, graphResultOf(p).overrides[id]?.style);
      begin();
      session.current = {
        kind: "resize",
        id,
        handle,
        free,
        layer,
        start: clientToWorld(e.clientX, e.clientY),
        rect,
        origin: { x: st.x ?? 0, y: st.y ?? 0 },
        lines: snapLines(p, parentId, [id]),
      };
      setCursor(HANDLE_CURSORS[handle]);
      setOv({ ...EMPTY_OV, active: true });
      return;
    }

    const deepest = midOf(e.target);
    const picked = deepest ? pickTarget(p, deepest, e.ctrlKey || e.metaKey, s.selection) : null;
    if (picked) {
      let sel = s.selection;
      if (e.shiftKey) {
        A.select([picked], true);
        sel = get().selection;
        if (!sel.includes(picked)) return;
      } else if (!sel.includes(picked)) {
        A.select([picked]);
        sel = [picked];
      }
      session.current = { kind: "pending", sx: e.clientX, sy: e.clientY, ids: sel, additive: e.shiftKey };
      return;
    }
    // Empty canvas or page background: marquee.
    const start = containerAt(e.clientX, e.clientY) ?? p.rootId;
    session.current = {
      kind: "marquee",
      sx: e.clientX,
      sy: e.clientY,
      containerId: start,
      additive: e.shiftKey,
      base: e.shiftKey ? s.selection : [],
      active: false,
    };
  };

  // ───────────────────────────── Pointer move

  const startMove = (ids: string[], cx: number, cy: number, flowMode: boolean) => {
    const s = get();
    const p = s.project!;
    const movable = ids.filter((id) => id !== p.rootId && p.elements[id] && !p.elements[id].locked);
    const top = movable.filter((id) => !movable.some((o) => o !== id && pathTo(p, id).includes(o)));
    if (!top.length) return null;
    const parentId = p.elements[top[0]].parentId!;
    const sameParent = top.every((id) => p.elements[id].parentId === parentId);
    const parentFree = isFreeAt(parentId);
    // Default: everything moves freely. Ctrl-drag keeps the classic reorder/insert behaviour.
    const mode = flowMode || !sameParent ? "flow" : "free";
    const free = mode === "free" || (sameParent && parentFree);
    const rects = top.map((id) => worldRect(id)).filter(Boolean) as Rect[];
    if (!rects.length) return null;
    const x1 = Math.min(...rects.map((r) => r.x));
    const y1 = Math.min(...rects.map((r) => r.y));
    const x2 = Math.max(...rects.map((r) => r.x + r.w));
    const y2 = Math.max(...rects.map((r) => r.y + r.h));
    const gr = graphResultOf(p);
    const layer = layerFor(s.breakpoint, false);
    // Measure everything before changing anything: pinning one element reflows its siblings.
    const rel = relativeRects(top);
    const origins: Record<string, { x: number; y: number }> = {};
    const offsets: Record<string, { x: number; y: number }> = {};
    const pins: Record<string, Partial<StyleProps>> = {};
    for (const id of top) {
      const st = styleAt(p.elements[id], s.breakpoint, gr.overrides[id]?.style);
      const r = rel[id];
      const wr = worldRect(id);
      offsets[id] = wr ? { x: wr.x - x1, y: wr.y - y1 } : { x: 0, y: 0 };
      const anchored = isAnchored(st.anchor);
      origins[id] = (anchored || (!parentFree && !st.pinned)) && r ? { x: Math.round(r.x), y: Math.round(r.y) } : { x: st.x ?? 0, y: st.y ?? 0 };
      const patch: Partial<StyleProps> = {};
      // Dragging (in either mode) breaks an anchor lock: keep the element where it is, as plain x/y.
      if (anchored) {
        patch.anchor = layer === "base" ? undefined : "none";
        patch.x = origins[id].x;
        patch.y = origins[id].y;
      }
      // Free mode lifts elements out of a flow layout at their current spot.
      if (mode === "free" && !parentFree && !st.pinned) {
        patch.pinned = true;
        patch.x = origins[id].x;
        patch.y = origins[id].y;
        const keep = pinnedWidth(id, st.width);
        if (keep) patch.width = keep;
      }
      if (Object.keys(patch).length) pins[id] = patch;
    }
    // Lifting children out of a flow layout would collapse a parent sized by its content:
    // keep its current height as a minimum.
    const parentStyle = styleAt(p.elements[parentId], s.breakpoint, gr.overrides[parentId]?.style);
    const parentRect = worldRect(parentId);
    const lifting = Object.values(pins).some((pt) => pt.pinned);
    const holdParent = lifting && parentId !== p.rootId && parentRect && (!parentStyle.height || parentStyle.height === "auto") && !parentStyle.minHeight;
    begin();
    if (holdParent) A.setStyle([parentId], { minHeight: `${Math.round(parentRect.h)}px` }, { layer, transient: true });
    for (const [id, patch] of Object.entries(pins)) A.setStyle([id], patch, { layer, transient: true });
    const sess: Session = {
      kind: "move",
      ids: top,
      parentId,
      free,
      mode,
      layer,
      start: clientToWorld(cx, cy),
      origins,
      offsets,
      union: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
      lock: null,
      lines: snapLines(p, parentId, top),
      parentOrigin: contentOrigin(parentId) ?? { x: 0, y: 0 },
      target: null,
      beforeId: null,
      moved: false,
    };
    // Siblings reflow once pinned elements leave the flow: re-measure snap lines after that render.
    if (Object.keys(pins).length)
      requestAnimationFrame(() => {
        if (session.current === sess) sess.lines = snapLines(get().project!, parentId, top);
      });
    return sess;
  };

  const onPointerMove = (e: Ptr) => {
    lastPtr.current = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, target: e.target };
    const sess = session.current;
    const s = get();
    const p = s.project;
    if (!p) return;
    if (!sess) {
      if (spaceDown) return;
      const deepest = midOf(e.target);
      A.setHovered(deepest ? pickTarget(p, deepest, e.ctrlKey || e.metaKey, s.selection) : null);
      return;
    }
    const z = s.viewport.zoom;
    switch (sess.kind) {
      case "pan":
        set({ viewport: { ...s.viewport, x: sess.vx + e.clientX - sess.sx, y: sess.vy + e.clientY - sess.sy } });
        return;
      case "pending": {
        if (Math.hypot(e.clientX - sess.sx, e.clientY - sess.sy) < DRAG_THRESHOLD) return;
        const m = startMove(sess.ids, sess.sx, sess.sy, e.ctrlKey || e.metaKey);
        session.current = m;
        A.setHovered(null);
        if (m) onPointerMove(e);
        return;
      }
      case "move": {
        const w = clientToWorld(e.clientX, e.clientY);
        let dx = w.x - sess.start.x;
        let dy = w.y - sess.start.y;
        sess.moved = true;
        const guides: Guide[] = [];
        const target = containerAt(e.clientX, e.clientY, sess.ids);
        const reparent = target && target !== sess.parentId ? target : null;

        // J held: lock to the 3×3 anchor zone under the pointer, sized to the container.
        if (sess.mode === "free" && jDown.current) {
          const container = target ?? sess.parentId;
          const box = paddingBox(container);
          if (box) {
            const anchor = anchorAt(box, w.x, w.y);
            const pos = anchoredPos(box, anchor, sess.union.w, sess.union.h);
            for (const id of sess.ids) {
              const o = sess.offsets[id];
              A.setStyle(
                [id],
                { x: Math.round(box.x + pos.x + o.x - sess.parentOrigin.x), y: Math.round(box.y + pos.y + o.y - sess.parentOrigin.y) },
                { layer: sess.layer, transient: true },
              );
            }
            sess.lock = { container, anchor, pos };
            sess.target = container;
            sess.beforeId = null;
            setOv({
              ...EMPTY_OV,
              active: true,
              lock: {
                box,
                anchor,
                el: { x: box.x + pos.x, y: box.y + pos.y, w: sess.union.w, h: sess.union.h },
                label: `${ANCHOR_LABELS[anchor]} · ${Math.round(box.w)} × ${Math.round(box.h)}`,
              },
            });
            return;
          }
        }
        sess.lock = null;

        if (sess.free && !reparent) {
          const u = sess.union;
          if (s.prefs.guides && !e.altKey) {
            const sx = nearest([u.x + dx, u.x + dx + u.w / 2, u.x + dx + u.w], sess.lines.xs, SNAP_PX / z);
            const sy = nearest([u.y + dy, u.y + dy + u.h / 2, u.y + dy + u.h], sess.lines.ys, SNAP_PX / z);
            if (sx) {
              dx += sx.delta;
              guides.push({ axis: "x", pos: sx.line, from: Math.min(sess.lines.span.y, u.y + dy), to: Math.max(sess.lines.span.y + sess.lines.span.h, u.y + dy + u.h) });
            }
            if (sy) {
              dy += sy.delta;
              guides.push({ axis: "y", pos: sy.line, from: Math.min(sess.lines.span.x, u.x + dx), to: Math.max(sess.lines.span.x + sess.lines.span.w, u.x + dx + u.w) });
            }
          }
          const g = p.settings.gridSize;
          if (s.prefs.snapToGrid && g > 0 && !e.altKey) {
            const ax = sess.ids.length === 1 ? sess.origins[sess.ids[0]].x : u.x - sess.parentOrigin.x;
            const ay = sess.ids.length === 1 ? sess.origins[sess.ids[0]].y : u.y - sess.parentOrigin.y;
            if (!guides.some((gd) => gd.axis === "x")) dx = Math.round((ax + dx) / g) * g - ax;
            if (!guides.some((gd) => gd.axis === "y")) dy = Math.round((ay + dy) / g) * g - ay;
          }
          if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
          for (const id of sess.ids) {
            A.setStyle([id], { x: Math.round(sess.origins[id].x + dx), y: Math.round(sess.origins[id].y + dy) }, { layer: sess.layer, transient: true });
          }
          sess.target = null;
          sess.beforeId = null;
          setOv({
            ...EMPTY_OV,
            active: true,
            guides,
            readout: {
              cx: e.clientX,
              cy: e.clientY,
              text: `${Math.round(sess.origins[sess.ids[0]].x + dx)}, ${Math.round(sess.origins[sess.ids[0]].y + dy)}${sess.mode === "free" ? "  ·  hold J to lock" : ""}`,
            },
          });
          return;
        }

        // Flow move or reparent: ghost + drop indicator.
        const vr = vpRef.current!.getBoundingClientRect();
        const ghost = {
          x: vr.left + s.viewport.x + (sess.union.x + dx) * z,
          y: vr.top + s.viewport.y + (sess.union.y + dy) * z,
          w: sess.union.w * z,
          h: sess.union.h * z,
        };
        sess.target = target;
        let dropLine = null;
        if (target && sess.mode === "flow" && !isFreeAt(target)) {
          const ins = flowInsertion(target, e.clientX, e.clientY, sess.ids);
          sess.beforeId = ins.beforeId;
          dropLine = ins.line;
        } else sess.beforeId = null;
        if (sess.free) {
          // Element keeps following the pointer while hovering a new parent.
          for (const id of sess.ids)
            A.setStyle([id], { x: Math.round(sess.origins[id].x + dx), y: Math.round(sess.origins[id].y + dy) }, { layer: sess.layer, transient: true });
        }
        setOv({ ...EMPTY_OV, active: true, dropTarget: target, dropLine, ghost: sess.free ? null : ghost });
        return;
      }
      case "resize": {
        const w = clientToWorld(e.clientX, e.clientY);
        const dx = w.x - sess.start.x;
        const dy = w.y - sess.start.y;
        const h = sess.handle;
        let { x, y, w: rw, h: rh } = sess.rect;
        if (h.includes("e")) rw += dx;
        if (h.includes("w")) {
          x += dx;
          rw -= dx;
        }
        if (h.includes("s")) rh += dy;
        if (h.includes("n")) {
          y += dy;
          rh -= dy;
        }
        const guides: Guide[] = [];
        if (s.prefs.guides && !e.altKey) {
          const th = SNAP_PX / z;
          if (h.includes("e")) {
            const n = nearest([x + rw], sess.lines.xs, th);
            if (n) {
              rw += n.delta;
              guides.push({ axis: "x", pos: n.line, from: sess.lines.span.y, to: sess.lines.span.y + sess.lines.span.h });
            }
          }
          if (h.includes("w")) {
            const n = nearest([x], sess.lines.xs, th);
            if (n) {
              x += n.delta;
              rw -= n.delta;
              guides.push({ axis: "x", pos: n.line, from: sess.lines.span.y, to: sess.lines.span.y + sess.lines.span.h });
            }
          }
          if (h.includes("s")) {
            const n = nearest([y + rh], sess.lines.ys, th);
            if (n) {
              rh += n.delta;
              guides.push({ axis: "y", pos: n.line, from: sess.lines.span.x, to: sess.lines.span.x + sess.lines.span.w });
            }
          }
          if (h.includes("n")) {
            const n = nearest([y], sess.lines.ys, th);
            if (n) {
              y += n.delta;
              rh -= n.delta;
              guides.push({ axis: "y", pos: n.line, from: sess.lines.span.x, to: sess.lines.span.x + sess.lines.span.w });
            }
          }
        }
        const g = p.settings.gridSize;
        if (s.prefs.snapToGrid && g > 0 && !e.altKey && !guides.length) {
          rw = Math.round(rw / g) * g;
          rh = Math.round(rh / g) * g;
        }
        if (e.shiftKey && h.length === 2) {
          const ratio = sess.rect.w / Math.max(1, sess.rect.h);
          if (rw / ratio > rh) rh = rw / ratio;
          else rw = rh * ratio;
          if (h.includes("w")) x = sess.rect.x + sess.rect.w - rw;
          if (h.includes("n")) y = sess.rect.y + sess.rect.h - rh;
        }
        rw = Math.max(1, rw);
        rh = Math.max(1, rh);
        const patch: Record<string, unknown> = {};
        if (h.includes("e") || h.includes("w") || e.shiftKey) patch.width = `${Math.round(rw)}px`;
        if (h.includes("n") || h.includes("s") || e.shiftKey) patch.height = `${Math.round(rh)}px`;
        if (sess.free) {
          if (h.includes("w")) patch.x = Math.round(sess.origin.x + (x - sess.rect.x));
          if (h.includes("n")) patch.y = Math.round(sess.origin.y + (y - sess.rect.y));
        }
        A.setStyle([sess.id], patch, { layer: sess.layer, transient: true });
        setOv({ ...EMPTY_OV, active: true, guides, readout: { cx: e.clientX, cy: e.clientY, text: `${Math.round(rw)} × ${Math.round(rh)}` } });
        return;
      }
      case "marquee": {
        if (!sess.active && Math.hypot(e.clientX - sess.sx, e.clientY - sess.sy) < DRAG_THRESHOLD) return;
        sess.active = true;
        const a = clientToWorld(sess.sx, sess.sy);
        const b = clientToWorld(e.clientX, e.clientY);
        const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
        const hits = (p.elements[sess.containerId]?.children ?? []).filter((id) => {
          if (p.elements[id]?.locked) return false;
          const r = worldRect(id);
          return r && r.x < box.x + box.w && r.x + r.w > box.x && r.y < box.y + box.h && r.y + r.h > box.y;
        });
        A.select([...new Set([...sess.base, ...hits])]);
        setOv({
          ...EMPTY_OV,
          active: true,
          marquee: { x: Math.min(sess.sx, e.clientX), y: Math.min(sess.sy, e.clientY), w: Math.abs(e.clientX - sess.sx), h: Math.abs(e.clientY - sess.sy) },
        });
        return;
      }
    }
  };

  moveRef.current = onPointerMove;

  // ───────────────────────────── Pointer up

  const onPointerUp = (e: React.PointerEvent) => {
    const sess = session.current;
    const s = get();
    const p = s.project;
    if (!sess || !p) return endSession();
    switch (sess.kind) {
      case "pending":
        if (!sess.additive && sess.ids.length > 1) {
          const deepest = midOf(e.target);
          const picked = deepest ? pickTarget(p, deepest, e.ctrlKey || e.metaKey, []) : null;
          if (picked && sess.ids.includes(picked)) A.select([picked]);
        }
        break;
      case "move": {
        const target = sess.target;
        // J-lock drop: anchor into the locked container.
        if (sess.lock) {
          const { container, anchor, pos } = sess.lock;
          const containerFree = isFreeAt(container);
          if (container !== sess.parentId) {
            const positions: Record<string, { x: number; y: number }> = {};
            for (const id of sess.ids) positions[id] = { x: pos.x + sess.offsets[id].x, y: pos.y + sess.offsets[id].y };
            A.placeElements(sess.ids, container, null, positions, sess.layer);
          }
          const patch: Partial<StyleProps> = {};
          if (!containerFree) patch.pinned = true;
          // One element keeps its lock when the container resizes; a group is placed as a block.
          if (sess.ids.length === 1) patch.anchor = anchor;
          if (Object.keys(patch).length) A.setStyle(sess.ids, patch, { layer: sess.layer, transient: true });
          commit();
          break;
        }
        if (sess.mode === "free") {
          // Free drop: stays exactly where it was released, in whatever container is under the pointer.
          if (target && target !== sess.parentId) {
            const origin = contentOrigin(target) ?? { x: 0, y: 0 };
            const positions: Record<string, { x: number; y: number }> = {};
            for (const id of sess.ids) {
              const r = worldRect(id);
              if (r) positions[id] = { x: r.x - origin.x, y: r.y - origin.y };
            }
            A.placeElements(sess.ids, target, null, positions, sess.layer);
            if (!isFreeAt(target)) A.setStyle(sess.ids, { pinned: true }, { layer: sess.layer, transient: true });
          }
          commit();
          break;
        }
        // Ctrl-drag (flow mode): reorder / insert, and return elements to the layout flow.
        if (target && target !== sess.parentId) {
          if (isFreeAt(target)) {
            const origin = contentOrigin(target) ?? { x: 0, y: 0 };
            const positions: Record<string, { x: number; y: number }> = {};
            for (const id of sess.ids) {
              const r = worldRect(id);
              if (r) positions[id] = { x: r.x - origin.x, y: r.y - origin.y };
            }
            if (!sess.free) {
              const w = clientToWorld(e.clientX, e.clientY);
              const off = { x: w.x - sess.start.x + sess.union.x - origin.x, y: w.y - sess.start.y + sess.union.y - origin.y };
              for (const id of sess.ids) {
                const r = worldRect(id);
                if (r) positions[id] = { x: off.x + (r.x - sess.union.x), y: off.y + (r.y - sess.union.y) };
              }
            }
            A.placeElements(sess.ids, target, null, positions, "base");
          } else {
            A.placeElements(sess.ids, target, sess.beforeId);
          }
          A.unpin(sess.ids);
          commit();
        } else if (target === sess.parentId && !sess.free) {
          A.placeElements(sess.ids, target, sess.beforeId);
          A.unpin(sess.ids);
          commit();
        } else if (!target && !sess.free) {
          cancel();
        } else commit();
        break;
      }
      case "resize":
        commit();
        break;
      case "marquee":
        if (!sess.active && !sess.additive) A.select([]);
        break;
    }
    endSession();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const s = get();
    const p = s.project;
    const deepest = midOf(e.target);
    if (!p || !deepest) return;
    const sel = s.selection[0];
    const el = p.elements[deepest];
    if (sel === deepest && TEXT_TYPES.has(el.type) && !el.locked) {
      set({ editingText: deepest });
      return;
    }
    if (sel && sel !== deepest) {
      const path = pathTo(p, deepest);
      const i = path.indexOf(sel);
      if (i >= 0 && path[i + 1]) {
        const next = path[i + 1];
        A.select([next]);
        if (next === deepest && TEXT_TYPES.has(el.type) && !el.locked) set({ editingText: deepest });
        return;
      }
    }
    const picked = pickTarget(p, deepest, false, s.selection);
    if (picked) A.select([picked]);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const s = get();
    const p = s.project;
    if (!p) return;
    const deepest = midOf(e.target);
    const picked = deepest ? pickTarget(p, deepest, e.ctrlKey, s.selection) : null;
    const id = picked && s.selection.includes(deepest!) ? deepest! : picked;
    if (id) {
      openMenu(e.clientX, e.clientY, elementMenu(id));
      return;
    }
    openMenu(e.clientX, e.clientY, [
      { label: "Paste", icon: ClipboardPaste, shortcut: "Ctrl V", onSelect: A.pasteElements, disabled: !s.clipboard },
      { label: "Select all", icon: SquareDashedMousePointer, shortcut: "Ctrl A", onSelect: selectAllSiblings },
      { separator: true },
      { label: "Zoom to fit", icon: Maximize, shortcut: "Shift 1", onSelect: requestFit },
    ]);
  };

  // ───────────────────────────── Drops from the Elements / Assets panels and the OS

  const dropInfo = (e: React.DragEvent) => {
    const target = containerAt(e.clientX, e.clientY);
    if (!target) return null;
    if (isFreeAt(target)) return { target, beforeId: null, line: null, free: true };
    const ins = flowInsertion(target, e.clientX, e.clientY);
    return { target, beforeId: ins.beforeId, line: ins.line, free: false };
  };

  const acceptsDrag = (e: React.DragEvent) =>
    e.dataTransfer.types.includes("application/x-modulo-element") ||
    e.dataTransfer.types.includes("application/x-modulo-asset") ||
    e.dataTransfer.types.includes("Files");

  const onDragOver = (e: React.DragEvent) => {
    if (!acceptsDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const info = dropInfo(e);
    setOv({ ...EMPTY_OV, active: true, dropTarget: info?.target ?? null, dropLine: info?.line ?? null });
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setOv(EMPTY_OV);
    const p = get().project;
    const info = dropInfo(e);
    if (!p || !info) return;
    const insert = (type: ElementType, extra: Partial<A.AddOptions> = {}) => {
      const opts: A.AddOptions = { parentId: info.target, ...extra };
      if (info.free) {
        const w = clientToWorld(e.clientX, e.clientY);
        const o = contentOrigin(info.target) ?? { x: 0, y: 0 };
        const g = get().prefs.snapToGrid ? p.settings.gridSize : 1;
        opts.x = Math.round((w.x - o.x) / g) * g;
        opts.y = Math.round((w.y - o.y) / g) * g;
      } else {
        const parent = p.elements[info.target];
        opts.index = info.beforeId ? parent.children.indexOf(info.beforeId) : undefined;
      }
      return A.addElement(type, opts);
    };
    const type = e.dataTransfer.getData("application/x-modulo-element") as ElementType;
    if (type) {
      insert(type);
      return;
    }
    const assetId = e.dataTransfer.getData("application/x-modulo-asset");
    let assetIds = assetId ? [assetId] : [];
    if (!assetIds.length && e.dataTransfer.files.length) assetIds = await A.importAssets(e.dataTransfer.files);
    const proj = get().project!;
    for (const id of assetIds) {
      const a = proj.assets[id];
      if (!a) continue;
      const kind: ElementType = a.mime.startsWith("video/") ? "video" : a.mime.startsWith("audio/") ? "audio" : "image";
      insert(kind, { props: { src: `asset:${id}`, alt: kind === "image" ? a.name.replace(/\.[^.]+$/, "") : undefined } });
    }
  };

  // Grid dots follow pan & zoom; spacing doubles when zoomed out.
  let gap = 24 * viewport.zoom;
  while (gap < 12) gap *= 2;
  const gridStyle = showGrid
    ? { backgroundSize: `${gap}px ${gap}px`, backgroundPosition: `${viewport.x}px ${viewport.y}px` }
    : undefined;

  return (
    <div
      ref={vpRef}
      data-canvas-viewport
      className={showGrid ? "dot-grid absolute inset-0 overflow-hidden" : "absolute inset-0 overflow-hidden"}
      style={{ ...gridStyle, cursor: panning ? "grabbing" : spaceDown ? "grab" : cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        if (session.current?.kind === "move" || session.current?.kind === "resize") cancel();
        endSession();
      }}
      onPointerLeave={() => !session.current && A.setHovered(null)}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onDragOver={onDragOver}
      onDragLeave={() => setOv(EMPTY_OV)}
      onDrop={onDrop}
    >
      <div
        className="absolute left-0 top-0"
        style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`, transformOrigin: "0 0" }}
      >
        <ArtboardLabel />
        <Artboard />
      </div>
      <Overlay ov={ov} viewportRef={vpRef} />
    </div>
  );
}

function ArtboardLabel() {
  const bp = useEditor((s) => s.breakpoint);
  const zoom = useEditor((s) => s.viewport.zoom);
  const settings = useEditor((s) => s.project?.settings);
  if (!settings) return null;
  const width = bp === "desktop" ? settings.desktopWidth : bp === "tablet" ? settings.tabletWidth : settings.mobileWidth;
  const label = bp[0].toUpperCase() + bp.slice(1);
  return (
    <div
      className="pointer-events-none absolute left-0 flex items-center gap-2 whitespace-nowrap text-fg-muted"
      style={{ top: -22 / zoom, fontSize: 11 / zoom, transformOrigin: "0 100%" }}
    >
      <span className="text-fg">{label}</span>
      <span className="text-fg-faint">{width}px</span>
    </div>
  );
}
